# Lexora — CRM Jurídico Inteligente

Aplicación web de gestión para pequeños despachos de abogados construida con **React (Next.js App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase** (PostgreSQL + Auth + Storage con RLS) y despliegue continuo en **Vercel**.

## Estado actual (Fases 1, 2, 3, 4 y Portal del Cliente completados)

- **Identidad visual Graphite & Copper** con modo oscuro y modo claro (WCAG 2.2 AA).
- **Landing pública** (`/`) con modal funcional **Agendar llamada**, **Lexor** en modo guía pública, autenticación con correo y **Google OAuth**, contraseñas robustas, verificación de correo y gestión de perfil (`/app/perfil`).
- **Acceso dual Abogado / Cliente (`/login` y `/register`):** selector de rol; los clientes activan su portal con un **código de invitación** de un solo uso facilitado por el abogado o acceden después con su correo y contraseña.
- **Portal del Cliente (`/portal`):** espacio completamente aislado por middleware y RLS donde el cliente consulta sus expedientes, firma/acepta su RGPD pendiente y solo ve actuaciones, citas/plazos y documentos marcados expresamente como visibles por su abogado (**Interno / En portal**).
- **Clientes (`/app/clientes` y `/app/clientes/[id]`):** alta, edición, borrado seguro, validación oficial de NIF/NIE/CIF sin duplicados, indicador RGPD, gestión del **código de invitación al portal**, filtros (estado, tipo, RGPD), ordenación (fecha, nombre, expedientes) y acceso rápido a WhatsApp.
- **Expedientes (`/app/expedientes` y `/app/expedientes/[id]`):** referencia automática, alta rápida de cliente al vuelo, filtros por estado y jurisdicción y ficha con pestañas (Resumen, Bitácora de actuaciones con visibilidad configurable, Documentos, Plazos/Tareas y **Borradores IA**).
- **Documentos (`/app/documentos`):** subida persistente a Supabase Storage privado (`documents`), extracción automática de texto (`PDF`, `DOCX`, `TXT`), visor integrado sin descargar, control *Interno / En portal*, filtros por cliente/expediente/categoría y **análisis automático con IA** (resumen, partes, fechas y guardado en 1 clic de plazos sugeridos calculados con motor LEC).
- **Plazos procesales LEC y Tareas (`/app/plazos`):** calculadora determinista según regla general LEC (arts. 130.2, 131.2–131.3, 133 y 135.5), presets habituales, festivos locales, guardado en 1 clic en expediente, lista priorizada (*Vencidos / Próximos 7 días / Pendientes / Cumplidos*) y alertas en Inicio (`/app`).
- **Lexor (`/app/asistente` + botón flotante contextual):** conectado a Gemini con herramientas reales sobre clientes, expedientes, documentos, plazos, calculadora LEC, alta con validaciones reales del CRM, navegación directa a fichas y traza visible de cada herramienta ejecutada.
- **Buscador global `Ctrl+K`:** localización instantánea de clientes, expedientes y texto de documentos desde cualquier pantalla.

## Verificación

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
