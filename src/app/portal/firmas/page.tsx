import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  PortalSignaturesView,
  type PortalSignatureItem,
} from "@/components/portal/PortalSignaturesView";
import type { Client, Matter, SignatureRequest } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Documentos para firmar · Portal",
};

export default async function PortalFirmasPage({
  searchParams,
}: {
  searchParams: Promise<{ abrir?: string }>;
}) {
  const resolved = await searchParams;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login?tipo=cliente");

  const [{ data: clientData }, { data: firmInfo }, { data: reqData }, { data: mattersData }] =
    await Promise.all([
      supabase
        .from("clients")
        .select("*")
        .eq("portal_user_id", user.id)
        .eq("portal_enabled", true)
        .maybeSingle(),
      supabase.rpc("get_client_portal_firm_info"),
      supabase
        .from("signature_requests")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase.from("matters").select("id, reference_number, title"),
    ]);

  if (!clientData) redirect("/portal");

  const client = clientData as Client;
  const info = (firmInfo ?? {}) as { firm_name?: string; lawyer_name?: string };
  const matterMap = new Map(
    ((mattersData ?? []) as Pick<Matter, "id" | "reference_number" | "title">[]).map(
      (m) => [m.id, m]
    )
  );

  const items: PortalSignatureItem[] = ((reqData ?? []) as SignatureRequest[]).map(
    (r) => {
      const m = r.matter_id ? matterMap.get(r.matter_id) : undefined;
      return {
        ...r,
        matter_ref: m?.reference_number,
        matter_title: m?.title,
      };
    }
  );

  return (
    <PortalSignaturesView
      requests={items}
      firmName={info.firm_name || "Tu despacho jurídico"}
      lawyerName={info.lawyer_name || "Tu abogado"}
      clientName={client.full_name}
      clientTaxId={client.tax_id}
      clientEmail={client.portal_email || client.email || user.email || ""}
      initialOpenId={resolved.abrir ?? null}
    />
  );
}
