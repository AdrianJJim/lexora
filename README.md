# Lexora — CRM Jurídico Inteligente

Aplicación web de gestión para pequeños despachos de abogados construida con **React (Next.js App Router)**, **TypeScript**, **Tailwind CSS**, **Supabase** (PostgreSQL + Auth + Storage con RLS) y despliegue continuo en **Vercel**.

## Estado actual (Fases 1, 2, 3 y 4 completadas)

- **Identidad visual Graphite & Copper** con modo oscuro y modo claro (WCAG 2.2 AA).
- **Landing pública** (`/`) con modal funcional **Agendar llamada**, autenticación con correo y **Google OAuth**, contraseñas robustas, verificación de correo y gestión de perfil (`/app/perfil`).
- **Clientes (`/app/clientes` y `/app/clientes/[id]`):** alta, edición, borrado seguro, validación oficial de NIF/NIE/CIF sin duplicados, indicador RGPD, filtros (estado, tipo, RGPD), ordenación (fecha, nombre, expedientes) y acceso rápido a WhatsApp.
- **Expedientes (`/app/expedientes` y `/app/expedientes/[id]`):** referencia automática, alta rápida de cliente al vuelo, filtros por estado y jurisdicción y ficha con pestañas (Resumen, Bitácora de actuaciones, Documentos, Plazos/Tareas y **Borradores IA**).
- **Documentos (`/app/documentos`):** subida persistente a Supabase Storage privado (`documents`), extracción automática de texto (`PDF`, `DOCX`, `TXT`), visor integrado sin descargar, filtros por cliente/expediente/categoría y **análisis automático con IA** (resumen, partes, fechas clave y guardado en 1 clic de plazos sugeridos calculados con motor LEC).
- **Plazos procesales LEC y Tareas (`/app/plazos`):** calculadora determinista según regla general LEC (arts. 130.2, 131.2–131.3, 133 y 135.5), presets habituales, festivos locales, guardado en 1 clic en expediente, lista priorizada (*Vencidos / Próximos 7 días / Pendientes / Cumplidos*) y alertas en Inicio (`/app`).
- **Asistente IA del despacho (`/app/asistente` + botón flotante contextual):** conectado a Gemini (`gemini-2.5-flash`) con 8 herramientas reales sobre clientes, expedientes, documentos, plazos, calculadora LEC, anotación de actuaciones y creación de tareas, historial persistente y traza visible de cada herramienta ejecutada.
- **Buscador global `Ctrl+K`:** localización instantánea de clientes, expedientes y texto de documentos desde cualquier pantalla.

## Verificación

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
