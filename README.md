# Lexora — CRM Jurídico Inteligente

Aplicación web de gestión para pequeños despachos de abogados construida con **React (Next.js App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase** (PostgreSQL + Auth + Storage con RLS) y despliegue continuo en **Vercel**.

## Estado actual (Fases 1 y 2 completadas)

- **Identidad visual Graphite & Copper** con modo oscuro y modo claro (WCAG 2.2 AA).
- **Landing pública** (`/`) con modal funcional **Agendar llamada**, autenticación con correo y **Google OAuth**, contraseñas robustas y gestión de perfil (`/app/perfil`).
- **Clientes (`/app/clientes` y `/app/clientes/[id]`):** alta, edición, borrado seguro, búsqueda tolerante a tildes/teléfono y ficha vinculada a expedientes y archivos.
- **Expedientes (`/app/expedientes` y `/app/expedientes/[id]`):** referencia automática, alta rápida de cliente al vuelo, filtros por estado/jurisdicción y ficha con pestañas (Resumen, Bitácora de actuaciones, Documentos y Plazos).
- **Documentos (`/app/documentos`):** subida persistente a Supabase Storage privado (`documents`), extracción automática de texto (`PDF`, `DOCX`, `TXT`), visor integrado sin descargar y búsqueda dentro del contenido.
- **Buscador global `Ctrl+K`:** localización instantánea de clientes, expedientes y texto de documentos desde cualquier pantalla.

## Verificación

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
