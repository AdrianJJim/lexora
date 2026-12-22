export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

export interface DemoCredentials {
  email: string;
  password: string;
}

export function getSupabaseConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (
    !url ||
    !anonKey ||
    url.includes("tu-proyecto.supabase.co") ||
    anonKey.includes("tu-supabase-anon-key")
  ) {
    return null;
  }

  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function getDemoCredentials(): DemoCredentials | null {
  const email = process.env.NEXT_PUBLIC_DEMO_EMAIL?.trim();
  const password = process.env.NEXT_PUBLIC_DEMO_PASSWORD?.trim();
  if (!email || !password) return null;
  return { email, password };
}
