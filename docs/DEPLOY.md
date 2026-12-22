# Guía de configuración y despliegue (Supabase + Vercel)

## 1. Crear proyecto en Supabase

1. Crea un proyecto nuevo en [supabase.com](https://supabase.com) (región recomendada: `eu-west-3` París o `eu-central-1` Fráncfort).
2. Abre **SQL Editor** en Supabase, pega el contenido completo de `supabase/migrations/001_initial_schema.sql` y pulsa **Run**.
   - Esto crea todas las tablas (`profiles`, `clients`, `matters`, `matter_activities`, `documents`, `deadlines`, `ai_conversations`, `ai_messages`), políticas **Row Level Security (RLS)** y el bucket privado `documents` en Storage.
3. Crea la cuenta de usuario de prueba para entregar a evaluación en **Authentication → Users → Add user → Create new user** (marcando **Auto Confirm User**). Las credenciales no se exponen en la web ni en el repositorio; se entregan de forma privada junto con la prueba.
4. Copia desde **Project Settings**:
   - **Data API → Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **API Keys → Publishable key** (o *Legacy anon public key*) → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## 2. Desplegar en Vercel (deploy continuo desde `main`)

1. Importa el repositorio `AdrianJJim/lexora` en [vercel.com](https://vercel.com).
2. Añade estas 3 variables como **Config** (normales):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` (la URL final de Vercel)
3. En la Fase 4 añadiremos `GEMINI_API_KEY` marcada como **Secret / Sensitive** (solo servidor).
4. Comprueba tras el deploy:
   - `GET https://<tu-app>.vercel.app/api/health` → `"ok": true` y `"supabaseConfigured": true`.
   - Inicia sesión en `/login` con el usuario creado en Supabase.
