import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ScannerView } from "@/components/documents/ScannerView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Escáner",
};

export default async function EscanerPage() {
  const supabase = await createServerSupabaseClient();

  const [{ data: clientsData }, { data: mattersData }] = await Promise.all([
    supabase.from("clients").select("*").order("full_name"),
    supabase
      .from("matters")
      .select("*")
      .order("updated_at", { ascending: false }),
  ]);

  const clients = ((clientsData ?? []) as Array<{
    id: string;
    full_name: string;
    deleted_at?: string | null;
  }>)
    .filter((c) => !c.deleted_at)
    .map((c) => ({ id: c.id, full_name: c.full_name }));

  const matters = ((mattersData ?? []) as Array<{
    id: string;
    reference_number: string;
    title: string;
    client_id: string;
    deleted_at?: string | null;
  }>)
    .filter((m) => !m.deleted_at)
    .map((m) => ({
      id: m.id,
      reference_number: m.reference_number,
      title: m.title,
      client_id: m.client_id,
    }));

  return <ScannerView clients={clients} matters={matters} />;
}
