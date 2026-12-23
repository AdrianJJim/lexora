import type { Metadata } from "next";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isAiConfigured } from "@/lib/ai/gemini";
import {
  AiAssistantView,
  type AiConversationSummary,
} from "@/components/ai/AiAssistantView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Asistente IA",
};

export default async function AsistentePage() {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase
    .from("ai_conversations")
    .select("id, title, matter_id, updated_at")
    .order("updated_at", { ascending: false })
    .limit(30);

  return (
    <AiAssistantView
      initialConversations={(data ?? []) as AiConversationSummary[]}
      aiConfigured={isAiConfigured()}
    />
  );
}
