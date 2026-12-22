# Lexora — CRM Jurídico Inteligente

Aplicación web de gestión para pequeños despachos de abogados construida con **React (Next.js App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase** (PostgreSQL + Auth + Storage con RLS) y despliegue en **Vercel**.

## Estado actual (Fase 1 completada)

- **Identidad visual Graphite & Copper** con cambio instantáneo entre **modo oscuro y modo claro** (WCAG 2.2 AA).
- **Autenticación con Supabase Auth** (`/login`, `/register`, cierre de sesión, protección de rutas en middleware y botón de acceso rápido a cuenta demo).
- **Esquema SQL completo con RLS y Storage privado** en `supabase/migrations/001_initial_schema.sql`.
- **App Shell responsive** (sidebar escritorio + drawer móvil + topbar fija) y panel inicial conectado a Supabase.
- **Endpoint de estado** en `/api/health`.

## Arranque rápido

Consulta [docs/DEPLOY.md](docs/DEPLOY.md) para conectar Supabase, crear el usuario demo y desplegar en Vercel.

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Verificación

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
