import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import {
  formatCurrencyEur,
  formatMinutesAsHours,
  formatShortDate,
} from "@/lib/crm/constants";
import {
  buildPortalInvoicesAndProvisions,
  generateSimplePdfBuffer,
} from "@/lib/portal/portal-tools";
import type { Client, Matter, MatterFinanceEntry } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ ref: string }> }
) {
  const { ref } = await context.params;
  const decodedRef = decodeURIComponent(ref);

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }
  if ((await getUserRole(supabase, user.id)) !== "client") {
    return NextResponse.json({ ok: false, error: "Solo disponible en el portal." }, { status: 403 });
  }

  const [{ data: clientData }, { data: finData }, { data: mattersData }, { data: firmInfo }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("*")
        .eq("portal_user_id", user.id)
        .eq("portal_enabled", true)
        .maybeSingle(),
      supabase
        .from("matter_finance_entries")
        .select("*")
        .order("entry_date", { ascending: true }),
      supabase
        .from("matters")
        .select("id, reference_number, title, fee_type, fee_amount"),
      supabase.rpc("get_client_portal_firm_info"),
    ]);

  if (!clientData) {
    return NextResponse.json({ ok: false, error: "Portal no activo" }, { status: 403 });
  }

  const client = clientData as Client;
  const info = (firmInfo ?? {}) as { firm_name?: string; lawyer_name?: string };
  const firmName = info.firm_name || "Despacho Jurídico";
  const lawyerName = info.lawyer_name || "Tu abogado";

  const groups = buildPortalInvoicesAndProvisions(
    (finData ?? []) as MatterFinanceEntry[],
    (mattersData ?? []) as Matter[]
  );

  const invoice = groups.find(
    (g) => g.reference === decodedRef || g.key === decodedRef
  );

  if (!invoice) {
    return NextResponse.json(
      { ok: false, error: "Factura o provisión no encontrada." },
      { status: 404 }
    );
  }

  const isProvision = invoice.kind === "provision";
  const lines: string[] = [
    `Emisor: ${firmName} (Letrado responsable: ${lawyerName})`,
    `Cliente: ${client.full_name}${client.tax_id ? ` · NIF/CIF: ${client.tax_id}` : ""}`,
    ...(client.address || client.city
      ? [`Direccion: ${[client.address, client.city].filter(Boolean).join(", ")}`]
      : []),
    `Expediente: ${invoice.matterRef} - ${invoice.matterTitle}`,
    `Fecha: ${formatShortDate(invoice.date)}`,
    `Estado: ${invoice.status === "cobrada" ? "COBRADA / ABONADA" : "EMITIDA (PENDIENTE DE ABONO)"}`,
    "",
    "## DETALLE DE CONCEPTOS",
    ...invoice.items.map((item) => {
      const extra =
        item.entryType === "tiempo" && item.minutes > 0
          ? ` (${formatMinutesAsHours(item.minutes)})`
          : "";
      return `- ${formatShortDate(item.entryDate)} | ${item.concept}${extra}: ${formatCurrencyEur(item.amountEur)}`;
    }),
    "",
    "## RESUMEN ECONOMICO",
    ...(isProvision
      ? [
          `Importe provision de fondos: ${formatCurrencyEur(invoice.totalEur)}`,
          "(Las provisiones de fondos a cuenta de honorarios/suplidos se liquidan en factura definitiva).",
        ]
      : [
          `Base imponible: ${formatCurrencyEur(invoice.subtotalEur)}`,
          `IVA (21 %): ${formatCurrencyEur(invoice.ivaEur)}`,
          `TOTAL FACTURA: ${formatCurrencyEur(invoice.totalEur)}`,
        ]),
  ];

  const pdfBuffer = generateSimplePdfBuffer({
    title: `${isProvision ? "PROVISION DE FONDOS" : "FACTURA"} ${invoice.reference}`,
    subtitle: `${firmName} · Portal del Cliente`,
    lines,
    footer: `${firmName} · ${invoice.reference}`,
  });

  const safeRef = invoice.reference.replace(/[^A-Za-z0-9_-]+/g, "-");
  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${safeRef}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
