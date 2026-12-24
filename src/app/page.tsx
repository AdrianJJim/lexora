import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/supabase/auth-cache";
import { LandingPage } from "@/components/landing/LandingPage";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let isAuthenticated = false;
  let userRole: UserRole = "lawyer";

  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabaseClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
      if (user) {
        userRole = await getUserRole(supabase, user.id);
      }
    } catch {
      isAuthenticated = false;
    }
  }

  return <LandingPage isAuthenticated={isAuthenticated} userRole={userRole} />;
}
