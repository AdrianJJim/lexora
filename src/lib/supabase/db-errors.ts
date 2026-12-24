interface PostgrestErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
}

export function formatDbError(
  fallback: string,
  error?: PostgrestErrorLike | null
): string {
  if (!error) return fallback;

  const code = error.code ?? "";
  const msg = error.message ?? "";
  const lower = msg.toLowerCase();

  if (
    lower.includes("portal_invite_code") ||
    lower.includes("portal_enabled") ||
    lower.includes("shared_with_client") ||
    lower.includes("visible_to_client") ||
    lower.includes("verify_portal_invite_code")
  ) {
    return "Falta ejecutar la migración supabase/migrations/004_client_portal.sql en el SQL Editor de Supabase.";
  }

  if (
    code === "42P01" ||
    code === "PGRST205" ||
    lower.includes("could not find the table") ||
    lower.includes("does not exist")
  ) {
    return `Faltan tablas en Supabase (${code || "schema"}). Ejecuta supabase/migrations/001_initial_schema.sql en el SQL Editor de Supabase.`;
  }

  if (code === "42501" || lower.includes("row-level security")) {
    return `Permiso denegado por Supabase (${code || "RLS"}: ${msg || "revisa políticas"}).`;
  }

  if (code === "23505") {
    return `Ya existe un registro con ese identificador único (${code}).`;
  }

  if (code === "23503") {
    return `El registro vinculado no existe o fue eliminado (${code}).`;
  }

  if (code || msg) {
    return `${fallback} [${code ? `${code}: ` : ""}${msg}]`;
  }

  return fallback;
}
