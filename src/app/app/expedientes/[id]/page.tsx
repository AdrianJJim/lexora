import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/auth-cache";
import { MatterDetailView } from "@/components/matters/MatterDetailView";
import type {
  Client,
  ClientMessage,
  Contact,
  Deadline,
  DocumentFolder,
  DocumentRecord,
  DocumentTemplate,
  FirmHoliday,
  Matter,
  MatterAccessLogEntry,
  MatterActivity,
  MatterCustomFieldDefinition,
  MatterFinanceEntry,
  MatterInstance,
  MatterParty,
  MatterTeamNote,
  SignatureRequest,
} from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ficha de expediente",
};

export default async function ExpedienteDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; folder?: string }>;
}) {
  const [{ id }, resolvedSearch, supabase, user, profile] = await Promise.all([
    params,
    searchParams,
    createServerSupabaseClient(),
    getCurrentUser(),
    getCurrentProfile(),
  ]);

  const { data: matterData } = await supabase
    .from("matters")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!matterData) {
    notFound();
  }

  const matter = matterData as Matter;

  // Registrar apertura en access_log de forma silenciosa (cap 25 entradas)
  const actorName =
    profile?.full_name?.trim() || user?.email?.split("@")[0] || "Despacho";
  let currentAccessLog: MatterAccessLogEntry[] = Array.isArray(matter.access_log)
    ? matter.access_log
    : [];
  const lastLog = currentAccessLog[0];
  const shouldLogOpen =
    !lastLog ||
    lastLog.actor !== actorName ||
    Date.now() - new Date(lastLog.opened_at).getTime() > 10 * 60 * 1000;

  if (shouldLogOpen && user) {
    const nextLog: MatterAccessLogEntry[] = [
      { actor: actorName, opened_at: new Date().toISOString() },
      ...currentAccessLog,
    ].slice(0, 25);
    const { error: logErr } = await supabase
      .from("matters")
      .update({ access_log: nextLog })
      .eq("id", matter.id)
      .eq("user_id", user.id);
    if (!logErr) {
      currentAccessLog = nextLog;
    }
  }

  const [
    clientRes,
    clientsRes,
    contactsRes,
    activitiesRes,
    documentsRes,
    deadlinesRes,
    partiesRes,
    instancesRes,
    financeRes,
    teamNotesRes,
    messagesRes,
    customFieldsRes,
    foldersRes,
    templatesRes,
    holidaysRes,
    signaturesRes,
  ] = await Promise.all([
    supabase
      .from("clients")
      .select("*")
      .eq("id", matter.client_id)
      .maybeSingle(),
    supabase.from("clients").select("*").order("full_name"),
    supabase.from("contacts").select("*").order("full_name"),
    supabase
      .from("matter_activities")
      .select("*")
      .eq("matter_id", matter.id)
      .order("occurred_at", { ascending: false }),
    supabase
      .from("documents")
      .select("*")
      .eq("matter_id", matter.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("deadlines")
      .select("*")
      .eq("matter_id", matter.id)
      .order("due_date", { ascending: true }),
    supabase
      .from("matter_parties")
      .select("*")
      .eq("matter_id", matter.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("matter_instances")
      .select("*")
      .eq("matter_id", matter.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("matter_finance_entries")
      .select("*")
      .eq("matter_id", matter.id)
      .order("entry_date", { ascending: false }),
    supabase
      .from("matter_team_notes")
      .select("*")
      .eq("matter_id", matter.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("client_messages")
      .select("*")
      .eq("client_id", matter.client_id)
      .order("created_at", { ascending: true }),
    supabase
      .from("matter_custom_fields")
      .select("*")
      .order("position", { ascending: true }),
    supabase
      .from("document_folders")
      .select("*")
      .eq("matter_id", matter.id)
      .order("position", { ascending: true }),
    supabase
      .from("document_templates")
      .select("*")
      .is("archived_at", null)
      .order("updated_at", { ascending: false }),
    supabase
      .from("firm_holidays")
      .select("*")
      .order("holiday_date", { ascending: true }),
    supabase
      .from("signature_requests")
      .select("*")
      .eq("matter_id", matter.id)
      .order("created_at", { ascending: false }),
  ]);

  const selectableClients = (
    (clientsRes.data ?? []) as Array<{
      id: string;
      full_name: string;
      deleted_at?: string | null;
    }>
  )
    .filter((c) => !c.deleted_at)
    .map((c) => ({ id: c.id, full_name: c.full_name }));

  const contacts = contactsRes.error
    ? []
    : ((contactsRes.data ?? []) as Contact[]).filter((c) => !c.deleted_at);

  return (
    <MatterDetailView
      matter={{ ...matter, access_log: currentAccessLog }}
      client={(clientRes.data as Client | null) ?? null}
      clients={selectableClients}
      contacts={contacts}
      profile={
        profile
          ? {
              full_name: profile.full_name,
              firm_name: profile.firm_name,
              bar_number: profile.bar_number,
              bar_association: profile.bar_association,
              firm_city: profile.firm_city,
              letterhead_config: profile.letterhead_config,
            }
          : null
      }
      firmTemplates={
        templatesRes.error
          ? []
          : ((templatesRes.data ?? []) as DocumentTemplate[])
      }
      activities={(activitiesRes.data ?? []) as MatterActivity[]}
      documents={((documentsRes.data ?? []) as DocumentRecord[]).filter(
        (d) => !d.deleted_at
      )}
      documentFolders={
        foldersRes.error ? [] : ((foldersRes.data ?? []) as DocumentFolder[])
      }
      initialTab={resolvedSearch.tab}
      initialFolderId={resolvedSearch.folder ?? null}
      defaultDocSort={profile?.default_doc_sort ?? "date_desc"}
      autonomousCommunity={profile?.autonomous_community ?? ""}
      firmHolidays={
        holidaysRes.error ? [] : ((holidaysRes.data ?? []) as FirmHoliday[])
      }
      deadlines={((deadlinesRes.data ?? []) as Deadline[]).filter(
        (d) => !d.deleted_at
      )}
      signatureRequests={
        signaturesRes.error
          ? []
          : ((signaturesRes.data ?? []) as SignatureRequest[])
      }
      todayIso={new Date().toISOString().slice(0, 10)}
      parties={partiesRes.error ? [] : ((partiesRes.data ?? []) as MatterParty[])}
      instances={
        instancesRes.error ? [] : ((instancesRes.data ?? []) as MatterInstance[])
      }
      financeEntries={
        financeRes.error ? [] : ((financeRes.data ?? []) as MatterFinanceEntry[])
      }
      teamNotes={
        teamNotesRes.error ? [] : ((teamNotesRes.data ?? []) as MatterTeamNote[])
      }
      messages={
        messagesRes.error ? [] : ((messagesRes.data ?? []) as ClientMessage[])
      }
      customFieldDefs={
        customFieldsRes.error
          ? []
          : ((customFieldsRes.data ?? []) as MatterCustomFieldDefinition[])
      }
    />
  );
}
