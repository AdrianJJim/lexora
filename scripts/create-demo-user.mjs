/**
 * Script idempotente para crear (o verificar) la cuenta de demostración en Supabase.
 * Uso: node --env-file=.env.local scripts/create-demo-user.mjs
 * Requiere NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en .env.local.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const demoEmail = process.env.NEXT_PUBLIC_DEMO_EMAIL?.trim() || "demo@lexora.es";
const demoPassword =
  process.env.NEXT_PUBLIC_DEMO_PASSWORD?.trim() || "LexoraDemo2027!";

if (!url || !serviceKey) {
  console.error(
    "Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local."
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function main() {
  const { data: listData, error: listError } =
    await supabase.auth.admin.listUsers({ perPage: 200 });

  if (listError) {
    throw listError;
  }

  const existing = listData.users.find(
    (u) => u.email?.toLowerCase() === demoEmail.toLowerCase()
  );

  if (existing) {
    const { error: updateError } = await supabase.auth.admin.updateUserById(
      existing.id,
      {
        password: demoPassword,
        email_confirm: true,
        user_metadata: {
          full_name: "Elena Morales",
          firm_name: "Morales & Vega Abogados (Demo)",
        },
      }
    );
    if (updateError) throw updateError;
    console.log(`[OK] Usuario demo actualizado: ${demoEmail} (${existing.id})`);
    return;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: demoEmail,
    password: demoPassword,
    email_confirm: true,
    user_metadata: {
      full_name: "Elena Morales",
      firm_name: "Morales & Vega Abogados (Demo)",
    },
  });

  if (error) throw error;
  console.log(`[OK] Usuario demo creado: ${demoEmail} (${data.user.id})`);
}

main().catch((err) => {
  console.error("[ERROR] No se pudo inicializar el usuario demo:", err.message);
  process.exit(1);
});
