# Guía de configuración y despliegue (Supabase + Vercel)

## 1. Base de datos y Storage en Supabase

1. Abre **SQL Editor** en Supabase y ejecuta en orden:
   - `supabase/migrations/001_initial_schema.sql` (tablas base, RLS y bucket `documents`)
   - `supabase/migrations/002_phase1_polish.sql` (campos de perfil `first_name`/`last_name`/`avatar_url`, tabla `call_requests` para *Agendar llamada* y bucket `avatars`)

## 2. Activar Google OAuth ("Iniciar sesión / Registrarse con Google")

1. En **Google Cloud Console → APIs y servicios → Credenciales**, crea un **ID de cliente de OAuth 2.0** (tipo *Aplicación web*).
2. En **URI de redireccionamiento autorizados**, añade la callback URL de Supabase:
   `https://<TU-PROJECT-REF>.supabase.co/auth/v1/callback`
3. En **Supabase → Authentication → Providers → Google**, activa Google y pega el **Client ID** y **Client Secret**.
4. En **Supabase → Authentication → URL Configuration**:
   - **Site URL:** tu URL de Vercel (`https://<tu-app>.vercel.app`)
   - **Redirect URLs:** añade `https://<tu-app>.vercel.app/auth/callback` y `http://localhost:3000/auth/callback`.

## 3. Variables en Vercel

- **Config (normales):**
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `NEXT_PUBLIC_APP_URL`
- **Secret (solo servidor, a partir de Fase 4):**
  - `GEMINI_API_KEY`
