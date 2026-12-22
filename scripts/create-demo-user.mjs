/**
 * Script administrativo local e idempotente para crear la cuenta de prueba en Supabase.
 * Uso: node --env-file=.env.local scripts/create-demo-user.mjs
 * Requiere NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SEED_USER_EMAIL y SEED_USER_PASSWORD.
 * Ninguna credencial queda hardcodeada en el código ni expuesta al navegador.
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const seedEmail = process.env.SEED_USER_EMAIL?.trim();
const seedPassword = process.env.SEED_USER_PASSWORD?.trim();

if (!url || !serviceKey || !seedEmail || !seedPassword) {
  console.error(
    "Faltan variables en .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SEED_USER_EMAIL y SEED_USER_PASSWORD."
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
    (u) => u.email?.toLowerCase() === seedEmail.toLowerCase()
  );

  if (existing) {
    const { error: updateError } = await supabase.auth.admin.updateUserById(
      existing.id,
      {
        password: seedPassword,
        email_confirm: true,
        user_metadata: {
          full_name: "Elena Morales",
          firm_name: "Morales & Vega Abogados",
        },
      }
    );
    if (updateError) throw updateError;
    console.log(`[OK] Usuario de prueba actualizado: ${seedEmail}`);
    return;
  }

  const { error } = await supabase.auth.admin.createUser({
    email: seedEmail,
    password: seedPassword,
    email_confirm: true,
    user_metadata: {
      full_name: "Elena Morales",
      firm_name: "Morales & Vega Abogados",
    },
  });

  if (error) throw error;
  console.log(`[OK] Usuario de prueba creado: ${seedEmail}`);
}

main().catch((err) => {
  console.error("[ERROR] No se pudo inicializar el usuario de prueba:", err.message);
  process.exit(1);
});
