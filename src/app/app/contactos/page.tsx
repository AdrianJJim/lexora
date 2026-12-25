import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ContactsManager } from "@/components/contacts/ContactsManager";
import type { Contact } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contactos",
};

export default async function ContactosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("contacts")
    .select("*")
    .order("full_name", { ascending: true });

  const tableMissing = Boolean(
    error &&
      (error.code === "42P01" ||
        error.code === "PGRST205" ||
        (error.message ?? "").toLowerCase().includes("contacts"))
  );

  return (
    <ContactsManager
      contacts={(data ?? []) as Contact[]}
      initialQuery={q ?? ""}
      tableMissing={tableMissing}
    />
  );
}
