import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  computeSha256Hex,
  extractDocumentText,
  MAX_DOCUMENT_BYTES,
  sanitizeStorageFileName,
} from "@/lib/documents/extract-text";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";
import { calculateProceduralDeadline } from "@/lib/legal/deadlines";
import { validateUploadedFileSignature } from "@/lib/security/magic-bytes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

const MAX_EXPENSE_SCAN_BYTES = 4 * 1024 * 1024; // 4 MB según guía Despachator

type ScanMode = "gasto" | "notificacion" | "documento";

interface ParsedExpense {
  provider: string;
  tax_id: string;
  invoice_date: string;
  base_amount: number;
  vat_amount: number;
  withholding_amount: number;
  total_amount: number;
  concept: string;
}

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { ok: false, error: "Sesión no válida." },
        { status: 401 }
      );
    }

    if ((await getUserRole(supabase, user.id)) !== "lawyer") {
      return NextResponse.json(
        { ok: false, error: "Escáner reservado al despacho." },
        { status: 403 }
      );
    }

    if (!user.email_confirmed_at) {
      return NextResponse.json(
        {
          ok: false,
          error: "Verifica tu correo electrónico antes de usar el escáner.",
        },
        { status: 403 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const mode = String(formData.get("mode") ?? "documento") as ScanMode;
    const matterId = String(formData.get("matterId") ?? "").trim() || null;
    let clientId = String(formData.get("clientId") ?? "").trim() || null;
    const folder =
      String(formData.get("folder") ?? "").trim() ||
      (mode === "notificacion"
        ? "Resoluciones y notificaciones"
        : mode === "gasto"
        ? "Hoja de encargo y facturación"
        : "General");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { ok: false, error: "Haz una foto o selecciona un archivo primero." },
        { status: 400 }
      );
    }

    if (mode === "gasto" && file.size > MAX_EXPENSE_SCAN_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Para gastos o facturas recibidas el archivo (PDF o foto) debe ser de hasta 4 MB.",
        },
        { status: 400 }
      );
    }

    if (file.size > MAX_DOCUMENT_BYTES) {
      return NextResponse.json(
        { ok: false, error: "El archivo supera el límite de 50 MB." },
        { status: 400 }
      );
    }

    const mimeType = file.name.toLowerCase().endsWith(".eml")
      ? "message/rfc822"
      : file.type || "application/octet-stream";

    if (!ALLOWED_DOCUMENT_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Formato no admitido. Usa PDF, imagen (JPG/PNG/WEBP), Word o TXT.",
        },
        { status: 400 }
      );
    }

    if ((mode === "notificacion" || mode === "gasto") && !matterId) {
      return NextResponse.json(
        {
          ok: false,
          error:
            mode === "notificacion"
              ? "Elige el expediente al que pertenece la notificación judicial."
              : "Elige el expediente donde imputar el gasto o factura recibida.",
        },
        { status: 400 }
      );
    }

    if (matterId && !clientId) {
      const { data: mRow } = await supabase
        .from("matters")
        .select("client_id")
        .eq("id", matterId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (mRow?.client_id) clientId = mRow.client_id;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const signatureCheck = validateUploadedFileSignature(
      buffer,
      mimeType,
      file.name
    );
    if (!signatureCheck.ok) {
      return NextResponse.json(
        {
          ok: false,
          error:
            signatureCheck.error ??
            "El contenido del archivo escaneado no coincide con el formato declarado.",
        },
        { status: 400 }
      );
    }

    const contentHash = computeSha256Hex(buffer);
    const safeName = sanitizeStorageFileName(file.name);
    const storagePath = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;

    const { error: uploadErr } = await supabase.storage
      .from("documents")
      .upload(storagePath, buffer, { contentType: mimeType, upsert: false });

    if (uploadErr) {
      return NextResponse.json(
        { ok: false, error: "No se pudo guardar el archivo escaneado en Storage." },
        { status: 500 }
      );
    }

    let extractedText = await extractDocumentText(buffer, mimeType, file.name);
    const category =
      mode === "notificacion"
        ? "notificacion_lexnet"
        : mode === "gasto"
        ? "otro"
        : "otro";

    // Análisis IA específico según el tipo elegido en el escáner
    let expenseParsed: ParsedExpense | null = null;

    let notificationParsed: {
      summary: string;
      resolution_type: string;
      activity_title: string;
      deadlines: Array<{
        title: string;
        due_date: string;
        grace_date: string;
        notes: string;
      }>;
    } | null = null;

    const locale = getRequestLocale(request, formData.get("locale"));
    const langInstruction = getAiLanguageDirective(locale);

    if (isAiConfigured()) {
      const ai = getGeminiClient();
      const canInline =
        (mimeType === "application/pdf" || mimeType.startsWith("image/")) &&
        buffer.length <= 10 * 1024 * 1024;

      if (mode === "gasto" && (extractedText.length > 15 || canInline)) {
        try {
          const parts: Array<
            { text: string } | { inlineData: { mimeType: string; data: string } }
          > = [
            {
              text: `Lee esta factura o justificante de gasto y extrae proveedor, NIF/CIF, fecha (AAAA-MM-DD), base imponible, IVA, retención IRPF (si hay, si no 0), importe total y concepto breve. No inventes importes. ${langInstruction}`,
            },
          ];
          if (extractedText.length > 15) {
            parts.push({ text: extractedText.slice(0, 20_000) });
          } else if (canInline) {
            parts.push({
              inlineData: { mimeType, data: buffer.toString("base64") },
            });
          }

          const { response } = await generateContentWithFallback(ai, {
            contents: [{ role: "user", parts }],
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  provider: { type: Type.STRING },
                  tax_id: { type: Type.STRING },
                  invoice_date: { type: Type.STRING },
                  base_amount: { type: Type.NUMBER },
                  vat_amount: { type: Type.NUMBER },
                  withholding_amount: { type: Type.NUMBER },
                  total_amount: { type: Type.NUMBER },
                  concept: { type: Type.STRING },
                },
                required: ["provider", "total_amount", "concept"],
              },
            },
          });

          const raw = JSON.parse(
            response.text?.trim() || "{}"
          ) as Partial<ParsedExpense>;
          expenseParsed = {
            provider: raw.provider || "Proveedor sin identificar",
            tax_id: raw.tax_id || "",
            invoice_date:
              raw.invoice_date && /^\d{4}-\d{2}-\d{2}$/.test(raw.invoice_date)
                ? raw.invoice_date
                : new Date().toISOString().slice(0, 10),
            base_amount: Number(raw.base_amount || 0),
            vat_amount: Number(raw.vat_amount || 0),
            withholding_amount: Number(raw.withholding_amount || 0),
            total_amount: Number(raw.total_amount || raw.base_amount || 0),
            concept: raw.concept || file.name,
          };
          if (!extractedText) {
            extractedText = `Factura / gasto: ${expenseParsed.provider} (${expenseParsed.tax_id}) · Fecha: ${expenseParsed.invoice_date} · Base: ${expenseParsed.base_amount} € · IVA: ${expenseParsed.vat_amount} € · Retención: ${expenseParsed.withholding_amount} € · Total: ${expenseParsed.total_amount} € · ${expenseParsed.concept}`;
          }
        } catch (err) {
          console.error("[Scanner gasto]", mapAiError(err));
        }
      } else if (
        mode === "notificacion" &&
        (extractedText.length > 15 || canInline)
      ) {
        try {
          const parts: Array<
            { text: string } | { inlineData: { mimeType: string; data: string } }
          > = [
            {
              text: `Lee esta notificación o resolución judicial. Extrae tipo de resolución, un resumen breve en 2-3 frases, un título corto para anotar en la bitácora del expediente y los plazos procesales que fija (con número de días y unidad habiles/naturales/meses o fecha exacta AAAA-MM-DD). ${langInstruction}`,
            },
          ];
          if (extractedText.length > 15) {
            parts.push({ text: extractedText.slice(0, 30_000) });
          } else if (canInline) {
            parts.push({
              inlineData: { mimeType, data: buffer.toString("base64") },
            });
          }

          const { response } = await generateContentWithFallback(ai, {
            contents: [{ role: "user", parts }],
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  resolution_type: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  activity_title: { type: Type.STRING },
                  deadlines: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        days: { type: Type.NUMBER },
                        unit: { type: Type.STRING },
                        due_date: { type: Type.STRING },
                        notes: { type: Type.STRING },
                      },
                      required: ["title"],
                    },
                  },
                },
                required: ["resolution_type", "summary", "activity_title", "deadlines"],
              },
            },
          });

          const raw = JSON.parse(response.text?.trim() || "{}") as {
            resolution_type?: string;
            summary?: string;
            activity_title?: string;
            deadlines?: Array<{
              title: string;
              days?: number;
              unit?: string;
              due_date?: string;
              notes?: string;
            }>;
          };

          const todayIso = new Date().toISOString().slice(0, 10);
          const calculatedDeadlines = (raw.deadlines ?? [])
            .slice(0, 5)
            .map((dl) => {
              if (dl.due_date && /^\d{4}-\d{2}-\d{2}$/.test(dl.due_date)) {
                return {
                  title: dl.title,
                  due_date: dl.due_date,
                  grace_date: "",
                  notes: dl.notes || "Fecha literal detectada en la notificación.",
                };
              }
              const days = Math.max(1, Math.floor(Number(dl.days ?? 10)));
              const unit =
                dl.unit === "naturales" || dl.unit === "meses"
                  ? dl.unit
                  : "habiles";
              const calc = calculateProceduralDeadline({
                notificationDate: todayIso,
                amount: days,
                unit,
              });
              return {
                title: dl.title,
                due_date: calc.dueDate,
                grace_date: calc.graceDate ?? "",
                notes: `${days} ${unit} desde ${todayIso}. ${calc.explanation}`,
              };
            });

          notificationParsed = {
            resolution_type: raw.resolution_type || "Notificación judicial",
            summary: raw.summary || "",
            activity_title:
              raw.activity_title || `Notificación recibida: ${file.name}`,
            deadlines: calculatedDeadlines,
          };
          if (!extractedText && raw.summary) {
            extractedText = `${notificationParsed.resolution_type}\n${raw.summary}`;
          }
        } catch (err) {
          console.error("[Scanner notificacion]", mapAiError(err));
        }
      } else if (
        mode === "documento" &&
        extractedText.length < 20 &&
        canInline
      ) {
        try {
          const { response } = await generateContentWithFallback(ai, {
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: "Transcribe todo el texto visible de este documento escaneado o fotografía sin añadir comentarios.",
                  },
                  { inlineData: { mimeType, data: buffer.toString("base64") } },
                ],
              },
            ],
          });
          extractedText = (response.text ?? "").trim().slice(0, 60_000);
        } catch {
          // silencioso
        }
      }
    }

    // 1. Guardar el documento en el destino correspondiente
    const baseInsert = {
      user_id: user.id,
      client_id: clientId,
      matter_id: matterId,
      name: file.name,
      category,
      storage_path: storagePath,
      mime_type: mimeType,
      size_bytes: file.size,
      extracted_text: extractedText,
    };

    let { data: docInserted, error: docErr } = await supabase
      .from("documents")
      .insert({
        ...baseInsert,
        folder: matterId ? folder : "General",
        content_hash: contentHash,
      })
      .select("*")
      .single();

    if (docErr) {
      const retry = await supabase
        .from("documents")
        .insert(baseInsert)
        .select("*")
        .single();
      docInserted = retry.data;
      docErr = retry.error;
    }

    if (docErr || !docInserted) {
      await supabase.storage.from("documents").remove([storagePath]);
      return NextResponse.json(
        { ok: false, error: "No se pudo guardar el documento escaneado." },
        { status: 500 }
      );
    }

    // 2. Efectos por tipo: Gasto en Economía o Actuación en Bitácora
    let expenseRecorded = false;
    let activityRecorded = false;

    if (mode === "gasto" && matterId && expenseParsed) {
      const conceptLine = `${expenseParsed.provider}${
        expenseParsed.tax_id ? ` (${expenseParsed.tax_id})` : ""
      } — ${expenseParsed.concept}`;
      const { error: finErr } = await supabase
        .from("matter_finance_entries")
        .insert({
          user_id: user.id,
          matter_id: matterId,
          entry_type: "gasto",
          concept: conceptLine.slice(0, 220),
          entry_date: expenseParsed.invoice_date,
          minutes: 0,
          hourly_rate: 0,
          amount: Math.max(0, expenseParsed.total_amount),
          billable: true,
          billed: false,
        });
      expenseRecorded = !finErr;
    }

    if (mode === "notificacion" && matterId) {
      const title =
        notificationParsed?.activity_title ||
        `Notificación judicial: ${file.name}`;
      const bodyText =
        notificationParsed?.summary ||
        `Documento incorporado mediante Escáner (${file.name}).`;
      const { error: actErr } = await supabase
        .from("matter_activities")
        .insert({
          user_id: user.id,
          matter_id: matterId,
          activity_type: "notificacion",
          title: title.slice(0, 180),
          body: bodyText.slice(0, 3900),
          created_by_ai: Boolean(notificationParsed),
        });
      activityRecorded = !actErr;
    }

    if (matterId) {
      await supabase
        .from("matters")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", matterId)
        .eq("user_id", user.id);
    }

    return NextResponse.json({
      ok: true,
      mode,
      document: docInserted,
      extractedCharacters: extractedText.length,
      expense: expenseParsed,
      expenseRecorded,
      notification: notificationParsed,
      activityRecorded,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error inesperado al procesar el documento escaneado." },
      { status: 500 }
    );
  }
}
