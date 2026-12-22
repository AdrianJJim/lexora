# Guía de configuración y despliegue (Supabase + Vercel)

## 1. Crear proyecto en Supabase

1. Crea un proyecto nuevo en [supabase.com](https://supabase.com) (región recomendada: `eu-west-3` París o `eu-central-1` Fráncfort).
2. Abre **SQL Editor** en Supabase, pega el contenido completo de `supabase/migrations/001_initial_schema.sql` y pulsa **Run**.
   - Esto crea todas las tablas (`profiles`, `clients`, `matters`, `matter_activities`, `documents`, `deadlines`, `ai_conversations`, `ai_messages`), políticas **Row Level Security (RLS)** y el bucket privado `documents` en Storage.
3. En **Authentication → Providers → Email**, para la prueba técnica puedes desactivar temporalmente *Confirm email* si quieres permitir registros instantáneos sin confirmación por correo (la cuenta demo se crea ya confirmada).
4. Copia desde **Project Settings → API**:
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon / public` key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` key (solo local para el script de usuario demo, nunca en el cliente) → `SUPABASE_SERVICE_ROLE_KEY`

## 2. Configurar entorno local y crear cuenta demo

```bash
cp .env.example .env.local
# Rellena NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY
node --env-file=.env.local scripts/create-demo-user.mjs
npm run dev
```

Abre `http://localhost:3000/login` y pulsa **Entrar demo**.

## 3. Desplegar en Vercel (deploy continuo desde Fase 1)

1. Sube el repositorio a GitHub (público o privado con acceso para evaluadores).
2. Importa el repositorio en [vercel.com](https://vercel.com) (detecta Next.js automáticamente).
3. Añade las variables de entorno en Vercel (**Settings → Environment Variables**):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_DEMO_EMAIL` (ej. `demo@lexora.es`)
   - `NEXT_PUBLIC_DEMO_PASSWORD` (ej. `LexoraDemo2027!`)
   - `NEXT_PUBLIC_APP_URL` (la URL final de Vercel, ej. `https://lexora-crm.vercel.app`)
   - *(En Fase 4 añadiremos `GEMINI_API_KEY`)*
4. Lanza el primer deploy y verifica:
   - `GET https://<tu-app>.vercel.app/api/health` → debe devolver `"ok": true` y `"supabaseConfigured": true`.
   - Inicia sesión con **Entrar demo** en `/login` y comprueba el panel de `/app`.
