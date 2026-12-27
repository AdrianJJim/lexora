import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  generateContentWithFallback,
  getGeminiClient,
  isAiConfigured,
  mapAiError,
} from "@/lib/ai/gemini";
import { createPiiSession, type KnownEntity } from "@/lib/ai/anonymizer";
import { getAiLanguageDirective, getRequestLocale } from "@/lib/i18n/locale";
import { JURISDICTION_LABELS, MATTER_STATUS_LABELS } from "@/lib/crm/constants";
import type {
  Client,
  Deadline,
  DocumentRecord,
  Matter,
  MatterActivity,
} from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export type DraftType =
  | "correo_cliente"
  | "escrito_tramite"
  | "requerimiento"
  | "resumen_llamada";

const DRAFT_PROMPTS: Record<DraftType, { label: string; guidance: string }> = {
  correo_cliente: {
    label: "Correo de actualización al cliente",
    guidance:
      "Redacta un correo electrónico profesional, cercano y comprensible (sin jerga procesal innecesaria) informando al cliente del estado actual del asunto, las últimas gestiones y el próximo paso. Incluye Asunto y cuerpo listo para enviar.",
  },
  escrito_tramite: {
    label: "Escrito de trámite para el juzgado",
    guidance:
      "Redacta un borrador formal de escrito procesal español (encabezamiento AL JUZGADO..., autos/NIG, comparecencia con procurador si consta, EXPONGO/DIGO numerados, SUPLICO y fecha/firma). Marca cualquier dato que no figure en el expediente como [COMPLETAR].",
  },
  requerimiento: {
    label: "Requerimiento extrajudicial / burofax",
    guidance:
      "Redacta un borrador formal de requerimiento extrajudicial fehaciente dirigido a la parte contraria exponiendo los hechos conocidos, la pretensión concreta y un plazo razonable de cumplimiento previo a acciones judiciales. Marca datos faltantes como [COMPLETAR].",
  },
  resumen_llamada: {
    label: "Guion ejecutivo para devolver llamada",
    guidance:
      "Redacta una nota ejecutiva ultra-breve (lectura en 30 segundos) para que el abogado devuelva la llamada al cliente: 1) Situación actual en 2 frases, 2) Última actuación, 3) Próximo plazo o hito, 4) Qué conviene preguntarle o pedirle al cliente.",
  },
};

export async function POST(request: Request) {
  try {
    if (!isAiConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Falta configurar la variable secreta GEMINI_API_KEY en el servidor.",
        },
        { status: 503 }
      );
    }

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
        { ok: false, error: "Acción reservada al despacho." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as {
      matterId?: string;
      draftType?: DraftType;
      instructions?: string;
      anonymize?: boolean;
    };

    const matterId = body.matterId?.trim();
    const draftType: DraftType =
      body.draftType && body.draftType in DRAFT_PROMPTS
        ? body.draftType
        : "correo_cliente";
    const instructions = String(body.instructions ?? "").trim().slice(0, 1000);
    const useAnonymizer = body.anonymize !== false;

    if (!matterId) {
      return NextResponse.json(
        { ok: false, error: "Falta el identificador del expediente." },
        { status: 400 }
      );
    }

    const [
      matterRes,
      profileRes,
      activitiesRes,
      deadlinesRes,
      docsRes,
      partiesRes,
      instancesRes,
    ] = await Promise.all([
      supabase
        .from("matters")
        .select("*")
        .eq("id", matterId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("full_name, firm_name, bar_number")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("matter_activities")
        .select("activity_type, title, body, occurred_at")
        .eq("matter_id", matterId)
        .eq("user_id", user.id)
        .order("occurred_at", { ascending: false })
        .limit(10),
      supabase
        .from("deadlines")
        .select("title, item_type, due_date, grace_date, status")
        .eq("matter_id", matterId)
        .eq("user_id", user.id)
        .order("due_date", { ascending: true })
        .limit(10),
      supabase
        .from("documents")
        .select("name, category, ai_analysis")
        .eq("matter_id", matterId)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("matter_parties")
        .select("role, full_name, external_reference, notes")
        .eq("matter_id", matterId)
        .eq("user_id", user.id)
        .limit(20),
      supabase
        .from("matter_instances")
        .select(
          "stage_type, court, case_number, is_current, outcome, costs_ruling, is_final"
        )
        .eq("matter_id", matterId)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    const matter = matterRes.data as Matter | null;
    if (!matter) {
      return NextResponse.json(
        { ok: false, error: "Expediente no encontrado." },
        { status: 404 }
      );
    }

    const { data: clientData } = await supabase
      .from("clients")
      .select("full_name, client_type, tax_id, email, phone, city")
      .eq("id", matter.client_id)
      .maybeSingle();

    const client = clientData as Client | null;
    const activities = (activitiesRes.data ?? []) as MatterActivity[];
    const deadlines = (deadlinesRes.data ?? []) as Deadline[];
    const docs = (docsRes.data ?? []) as Pick<
      DocumentRecord,
      "name" | "category" | "ai_analysis"
    >[];

    const spec = DRAFT_PROMPTS[draftType];

    const contextBlock = JSON.stringify(
      {
        despacho: {
          abogado: profileRes.data?.full_name || "Letrado/a",
          despacho: profileRes.data?.firm_name || "Despacho Jurídico",
          colegiado: profileRes.data?.bar_number || "",
        },
        cliente: client,
        expediente: {
          referencia: matter.reference_number,
          titulo: matter.title,
          jurisdiccion:
            JURISDICTION_LABELS[matter.jurisdiction] ?? matter.jurisdiction,
          materia: matter.subject_area ?? "",
          tipo_procedimiento: matter.procedure_type ?? "",
          posicion_cliente: matter.client_position ?? "",
          cuantia_eur: matter.claim_amount ?? null,
          estado: MATTER_STATUS_LABELS[matter.status] ?? matter.status,
          organo_judicial: matter.court,
          autos: matter.case_number,
          nig: matter.nig,
          fase_procesal: matter.procedural_phase,
          parte_contraria: matter.opposing_party,
          letrado_contrario: matter.opposing_counsel,
          procurador: matter.procurator,
          responsable: matter.responsible_name ?? "",
          antecedentes: matter.description,
          memoria_hechos_relevantes: matter.ai_facts ?? "",
          memoria_estrategia: matter.ai_strategy ?? "",
          instrucciones_ia_asunto: matter.ai_instructions ?? "",
        },
        partes_intervinientes: partiesRes.error ? [] : partiesRes.data ?? [],
        instancias: instancesRes.error ? [] : instancesRes.data ?? [],
        ultimas_actuaciones: activities,
        plazos_y_tareas: deadlines,
        documentos: docs.map((d) => ({
          nombre: d.name,
          categoria: d.category,
          resumen_ia: d.ai_analysis?.summary ?? null,
        })),
      },
      null,
      2
    );

    const knownEntities: KnownEntity[] = [];
    if (useAnonymizer) {
      if (client?.full_name) {
        knownEntities.push({ role: "CLIENTE", value: client.full_name });
      }
      if (matter.opposing_party) {
        knownEntities.push({ role: "CONTRARIO", value: matter.opposing_party });
      }
      if (matter.opposing_counsel) {
        knownEntities.push({
          role: "LETRADO",
          value: matter.opposing_counsel,
        });
      }
      if (matter.procurator) {
        knownEntities.push({ role: "PROCURADOR", value: matter.procurator });
      }
      if (profileRes.data?.full_name) {
        knownEntities.push({
          role: "ABOGADO",
          value: profileRes.data.full_name,
        });
      }
    }

    const pii = createPiiSession(knownEntities);
    const safeContextBlock = useAnonymizer
      ? pii.anonymize(contextBlock)
      : contextBlock;
    const safeInstructions =
      useAnonymizer && instructions ? pii.anonymize(instructions) : instructions;

    const locale = getRequestLocale(request, (body as { locale?: string }).locale);
    const draftLangLabel = locale === "en-GB" ? "inglés británico (en-GB)" : "español";
    const prompt = `Redacta en ${draftLangLabel} el siguiente documento jurídico: **${spec.label}**.
${getAiLanguageDirective(locale)}
Instrucciones de estilo: ${spec.guidance}
${safeInstructions ? `Indicaciones adicionales del abogado: ${safeInstructions}` : ""}

REGLAS OBLIGATORIAS:
- Usa EXCLUSIVAMENTE los datos reales del expediente que aparecen abajo.
- Si aparecen marcadores de privacidad entre corchetes como [CLIENTE_1], [CONTRARIO_1], [ABOGADO_1], [NIF_1], [EMAIL_1], [TELEFONO_1] o [IBAN_1], utilízalos literalmente con sus corchetes donde corresponda para que el sistema los restaure automáticamente después.
- Nunca inventes fechas, importes, direcciones ni sentencias/jurisprudencia.
- Cuando falte un dato necesario, escribe exactamente [COMPLETAR: descripción breve].
- Devuelve directamente el texto del borrador listo para copiar o editar (sin saludos meta tipo "Aquí tienes tu borrador").

DATOS REALES DEL EXPEDIENTE:
${safeContextBlock}`;

    const ai = getGeminiClient();
    const { response } = await generateContentWithFallback(ai, {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });

    const rawDraft = response.text?.trim() || "";
    if (!rawDraft) {
      return NextResponse.json(
        { ok: false, error: "La IA no devolvió contenido para el borrador." },
        { status: 500 }
      );
    }

    const draft = useAnonymizer ? pii.rehydrate(rawDraft) : rawDraft;
    const privacyReport = useAnonymizer
      ? pii.report()
      : {
          enabled: false,
          mode: "unprotected" as const,
          protectedCount: 0,
          categories: { names: 0, taxIds: 0, emails: 0, phones: 0, ibans: 0 },
          summary: "Pseudonimización PII desactivada por el usuario.",
        };

    return NextResponse.json({
      ok: true,
      title: `${spec.label} (${matter.reference_number})`,
      draft,
      privacyReport,
    });
  } catch (err) {
    console.error(
      "[Lexora AI /draft]",
      err instanceof Error ? err.message : err
    );
    return NextResponse.json(
      { ok: false, error: mapAiError(err) },
      { status: 500 }
    );
  }
}
