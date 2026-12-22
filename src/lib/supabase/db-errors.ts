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

  if (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.toLowerCase().includes("could not find the table") ||
    msg.toLowerCase().includes("does not exist")
  ) {
    return `Faltan tablas en Supabase (${code || "schema"}). Ejecuta supabase/migrations/001_initial_schema.sql en el SQL Editor de Supabase.`;
  }

  if (
    code === "42501" ||
    msg.toLowerCase().includes("row-level security")
  ) {
    return `Permiso denegado por las políticas de seguridad de Supabase (${code || "RLS"}). Revisa las políticas de la migración SQL.`;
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
