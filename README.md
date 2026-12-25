# Lexora — CRM Jurídico Inteligente

Aplicación web de gestión integral para pequeños despachos de abogados inspirada en el flujo de trabajo de **Despachator**, diseñada para resolver el problema diario de clientes, asuntos y archivos dispersos en carpetas, correos y hojas de cálculo.

> **Prueba técnica:** Desarrollador/a experto/a en IA (Derecho Virtual)  
> **Enlace en producción:** `https://lexora-delta-eight.vercel.app`  
> **Estado:** Comprobación de entorno en `/api/health` · Datos 100 % ficticios · Cero claves en el repositorio

---

## 1. Qué se ha construido

Lexora cubre el ciclo completo de trabajo de un despacho pequeño en un entorno seguro, rápido y con **modo oscuro y modo claro** (*Graphite & Copper* con contraste WCAG 2.2 AA):

### Acceso, seguridad y portal dual Abogado / Cliente
- **Landing pública (`/`)**: presentación de funcionalidades, modal funcional **Agendar llamada** (`/api/call-requests` → tabla `call_requests`) y widget público **Lexor** (`/api/ai/public-chat`) para resolver dudas de visitantes sin acceder a datos privados.
- **Autenticación dual Abogado / Cliente (`/login` y `/register`)**:
  - **Abogado:** acceso por correo/contraseña o **Google OAuth** (`/auth/callback`), contraseñas fuertes (≥ 8 caracteres, mayúscula, número y carácter especial), verificación obligatoria de correo antes de operar, control *«Recuérdame»* sin almacenar credenciales en `localStorage` y edición de perfil/foto/contraseña en `/app/perfil`.
  - **Cliente (Portal por invitación):** activación por primera vez con **código de invitación** de un solo uso facilitado por el abogado (`LX-XXXX-XXXX`), mediante correo/contraseña o **Google OAuth** (exigiendo igualmente un código válido).
- **Portal del Cliente aislado (`/portal` y `/portal/mensajes`)**: espacio exclusivo protegido por middleware, validaciones de rol en APIs y políticas RLS en PostgreSQL y Storage. El cliente consulta sus expedientes, firma/acepta su RGPD pendiente, accede a las actuaciones, citas y documentos marcados como **«Compartido»** y mantiene una **conversación directa con su abogado («Hablar con mi abogado»)**.

### Gestión del despacho (`/app/*`)
- **Inicio (`/app`)**: KPIs en tiempo real, alerta destacada de plazos vencidos, próximos vencimientos, expedientes con movimiento reciente y últimos documentos.
- **Clientes (`/app/clientes` y `/app/clientes/[id]`)**:
  - Pestañas separadas para **«Clientes»** (activos/inactivos), **«Clientes potenciales»** (consultas aún no contratadas con origen *«Cómo nos conoció»* y conversión automática o en 1 clic a activo) y **«Papelera (30 días)»** con restauración.
  - Validación oficial de **DNI / NIE / CIF españoles** sin duplicados ([spanish-tax-id.ts](src/lib/validation/spanish-tax-id.ts)), control visual de **RGPD**, **etiquetas** clasificadoras (`VIP`, `Iguala`, `Moroso`...), **filtros guardados** a un clic, hasta **40 campos propios del despacho** (*texto, número, fecha, lista o sí/no*), **Exportar a Excel (CSV UTF-8)**, **Importar CSV / Google Contactos**, descarga de **vCard (`.vcf`)** para agenda móvil, **conversación e historial de mensajes del portal** y tarjeta **«Conflicto de intereses»** manual.
- **Contactos (`/app/contactos`) y Conflicto de intereses (`/app/conflictos`)**:
  - Directorio de **Procuradores, Peritos, Abogados contrarios, Partes contrarias, Juzgados y Notarías** enlazado automáticamente con las partes de los expedientes, con papelera de 30 días e importación/exportación Excel CSV.
  - Comprobación manual de **Conflicto de intereses** en tres columnas (*Como cliente*, *Como parte contraria* con expediente y *En contactos*) y nivel **ALTO / Revisar / Sin coincidencias** ([conflicts.ts](src/lib/legal/conflicts.ts)).
- **Expedientes (`/app/expedientes` y `/app/expedientes/[id]`)**: numeración automática correlativa (`AAAA/NNNN`), alta rápida de cliente al vuelo, 8 jurisdicciones (*Civil, Mercantil, Familia, Penal, Social/Laboral, Contencioso-administrativo, Vía administrativa y Extrajudicial*), filtros etiquetados por estado y jurisdicción, bitácora cronológica, documentos, plazos/tareas con exportación `.ics`, controles de visibilidad **Interno / En portal** y pestaña **Borradores IA**.
- **Documentos (`/app/documentos`)**: subida a bucket privado `documents` en Supabase Storage (PDF, DOCX, TXT e imágenes hasta 25 MB), extracción automática de texto en servidor (`unpdf` + `mammoth`), visor modal sin descargar, búsqueda por texto interno, filtros por cliente/expediente/categoría y control **Interno / En portal**.
- **Plazos procesales LEC, Calendario Visual y Tareas (`/app/plazos`)**:
  - **Motor determinista en TypeScript** ([deadlines.ts](src/lib/legal/deadlines.ts)) conforme a la regla general civil española: **arts. 130.2** (fines de semana, festivos nacionales, agosto y periodo inhábil navideño del 24 dic al 6 ene inclusive), **131.2 y 131.3** (agosto hábil en actuaciones urgentes), **133.1–133.4** (inicio al día siguiente, meses/años de fecha a fecha y prórroga al siguiente hábil) y **135.5 LEC** (día de gracia hasta las 15:00 h del día hábil siguiente).
  - Presets habituales (Ordinario, Verbal, Apelación, Reposición, Despido urgente), festivos locales configurables, desglose de días inhábiles excluidos, guardado en 1 clic en el expediente, vista **Lista / Calculadora**, vista mensual de **Calendario Visual** con buscador interactivo de clientes/expedientes y filtros por tipo, estado, prioridad y jurisdicción, panel diario y **exportación iCalendar (`.ics`)** individual, filtrada o por lote de pendientes compatible con Google Calendar, Outlook y Apple Calendar ([ics.ts](src/lib/legal/ics.ts)).
- **Buscador global `Ctrl+K`** ([GlobalSearchModal.tsx](src/components/search/GlobalSearchModal.tsx)): búsqueda instantánea tolerante a tildes y teléfonos en clientes, expedientes y texto extraído de documentos desde cualquier pantalla.

### Capa de Inteligencia Artificial — **Lexor**
- **Análisis automático de documentos** ([analyze-document/route.ts](src/app/api/ai/analyze-document/route.ts)): lee texto indexado (aplicando por defecto el **Escudo de Secreto Profesional** con pseudonimización PII reversible en servidor mediante [anonymizer.ts](src/lib/ai/anonymizer.ts)) o PDFs/imágenes escaneados mediante visión multimodal (informando de forma transparente cuándo se envía imagen directa sin capa de texto), extrae tipo de resolución, resumen ejecutivo, partes, fechas clave y **plazos sugeridos** con guardado en 1 clic recalculado con el motor LEC.
- **Asistente agéntico del despacho — Lexor** (`/app/asistente` y botón flotante contextual en toda la app): conectado a Gemini mediante `@google/genai` con resolución automática de modelos activos y autodescubrimiento (`generateContentWithFallback`), sin reintentos bloqueantes y con **15 herramientas reales** sobre Supabase ([tools.ts](src/lib/ai/tools.ts)):
  - Lectura, deontología y navegación: `listar_clientes`, `listar_expedientes`, `obtener_expediente`, `abrir_ficha` (con vía directa de baja latencia), `buscar_en_documentos`, `listar_plazos`, `comprobar_conflicto_intereses`, `gestionar_contactos`, `mensajes_cliente`.
  - Cálculo jurídico seguro: `calcular_plazo_lec` (delega en el motor determinista, nunca calcula días hábiles de cabeza).
  - Acciones de escritura con las mismas validaciones Zod del CRM: `crear_cliente` (exige nombre y DNI/CIF/NIE real sin duplicados), `actualizar_cliente` (RGPD, etiquetas, estado), `crear_expediente`, `anotar_actuacion` y `crear_plazo_o_tarea`, guardando historial y traza visible de cada herramienta ejecutada.
- **Redacción de borradores en el expediente** ([draft/route.ts](src/app/api/ai/draft/route.ts)): genera *Correo al cliente*, *Escrito de trámite*, *Requerimiento / Burofax* o *Guion de llamada* usando los datos reales del asunto protegidos opcionalmente por el **Escudo de Secreto Profesional** (sustitución temporal de nombres, DNI/CIF/NIE, teléfonos, correos e IBAN antes de invocar al modelo) y marcando datos faltantes con `[COMPLETAR]`.

---

## 2. Cómo está organizado (Arquitectura y stack)

- **Frontend / Fullstack:** Next.js 15 (App Router), React 19, TypeScript estricto y Tailwind CSS v4.
- **Backend / Datos:** Supabase (PostgreSQL + RLS por `auth.uid()` y rol, Auth + Google OAuth, Storage privado `documents` + `avatars`, funciones RPC `SECURITY DEFINER`).
- **Validación:** Zod en cliente, Server Actions y herramientas de IA ([auth.ts](src/lib/validation/auth.ts), [crm.ts](src/lib/validation/crm.ts), [deadlines.ts](src/lib/validation/deadlines.ts), [portal.ts](src/lib/validation/portal.ts)).
- **IA:** Google Gemini API (`@google/genai`), ejecutada exclusivamente en rutas de servidor (`/api/ai/*`) sin exponer `GEMINI_API_KEY` al navegador.
- **Tests:** Vitest (`54` tests unitarios en `9` suites verificando cómputo LEC, conflicto de intereses en 3 columnas, importación/exportación CSV y vCard, escudo PII ante la IA, exportación `.ics`, validaciones de acceso/contraseñas, NIF/NIE/CIF, invitaciones del portal y resiliencia/herramientas de IA).

```text
src/
├── app/
│   ├── page.tsx                  # Landing pública + Agendar llamada + Lexor guía
│   ├── login/ & register/        # Acceso dual Abogado / Cliente (código + Google)
│   ├── auth/callback/            # Intercambio OAuth y canje seguro de invitaciones
│   ├── app/                      # Área privada del Abogado (/app/*)
│   ├── portal/                   # Portal aislado del Cliente (/portal/*)
│   ├── actions/                  # Server Actions (auth, profile, clients, matters, deadlines, portal)
│   └── api/
│       ├── ai/                   # analyze-document, chat, draft, public-chat
│       ├── documents/            # upload (extracción de texto) y [id] (URL firmada RLS)
│       ├── portal/               # verify-invite, prepare-oauth
│       ├── search/               # Buscador global Ctrl+K
│       ├── call-requests/        # Solicitudes de llamada
│       └── health/               # Diagnóstico de entorno, tablas y portal
├── components/                   # UI modular por dominio (ai, auth, clients, matters, documents, deadlines, portal, search, theme)
├── lib/
│   ├── ai/                       # Cliente Gemini con fallback, escudo PII reversible y 11 herramientas del despacho
│   ├── legal/                    # Motor determinista LEC, exportador .ics y tests
│   ├── documents/                # Extracción de texto (unpdf / mammoth)
│   ├── supabase/                 # Clientes SSR/browser, cache de perfil/rol y middleware de aislamiento
│   └── validation/               # Esquemas Zod, NIF/NIE/CIF y códigos de invitación
└── styles/design-tokens.css      # Tokens Graphite & Copper (Dark + Light WCAG 2.2 AA)

supabase/
├── migrations/                   # 001_initial_schema .. 004_client_portal (SQL + RLS + RPCs)
└── seeds/                        # demo_data_pedro.sql + 4 PDFs ficticios en documentos-ficticios/
```

---

## 3. Qué herramientas de IA se han usado y para qué

1. **IA integrada en el producto (`@google/genai` — Gemini Flash / Flash-Lite):**
   - Extracción estructurada (`responseSchema` JSON) de documentos legales, incluidos PDFs escaneados e imágenes.
   - Asistente conversacional con *function calling* (`LEXORA_TOOL_DECLARATIONS`) sobre datos reales del despacho, combinando lenguaje natural para interpretar al abogado con un motor determinista en código para calcular los plazos de la LEC sin alucinaciones.
   - Redacción asistida de borradores jurídicos anclados al contexto real del expediente.
2. **IA usada durante el desarrollo:**
   - **Agente de programación en T3 Code (Antigravity / Gemini)** para planificar por fases, diseñar el esquema SQL/RLS, auditar contrastes WCAG claro/oscuro, validar referencias legales del BOE (arts. 130–135 LEC), acelerar la escritura de componentes TypeScript/Next.js y redactar baterías de pruebas unitarias.
   - Criterio aplicado: toda regla jurídica crítica (días inhábiles LEC, dígitos de control NIF/CIF) y toda barrera de seguridad (RLS, roles, contraseñas) se implementa de forma determinista y verificable, nunca delegada a la probabilidad de un prompt.

---

## 4. Qué mejoraría con más tiempo

1. **Facturación, hojas de encargo y presupuestos:** generación de minutas vinculadas al expediente, provisiones de fondos y aceptación con firma desde el Portal del Cliente.
2. **Recordatorios automáticos por correo y alertas push:** notificaciones programadas (Cron / Resend) antes de cada vencimiento procesal y cierre del día de gracia de las 15:00 h.
3. **Calendario procesal completo por Comunidad Autónoma y partido judicial:** precarga oficial de festivos autonómicos y locales además de los nacionales ya integrados.
4. **Control horario y partes de tiempo imputables:** cronómetro por expediente para registrar tiempo de sala, redacción y llamadas con resumen de rentabilidad por asunto.
5. **Batería E2E automatizada con Playwright:** pruebas end-to-end continuas sobre flujos completos de Abogado, Cliente, subida de archivos e IA en CI.

---

## 5. Puesta en marcha y variables de entorno

1. Instala dependencias y verifica en local (opcional):
   ```bash
   npm install
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
2. Variables de entorno necesarias (véase [.env.example](.env.example); nunca incluir secretos en el repositorio):
   - Públicas (*Config* en Vercel): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`.
   - Privada (*Secret / Sensitive* en Vercel): `GEMINI_API_KEY` (opcional `GEMINI_MODEL`).
3. En **Supabase → SQL Editor**, ejecuta en orden `supabase/migrations/001_initial_schema.sql` hasta `005_clients_complete.sql`.
4. Para cargar datos y PDFs ficticios de prueba, sigue [supabase/seeds/README_SEED.md](supabase/seeds/README_SEED.md). Las credenciales del usuario de prueba se entregan de forma privada junto con la entrega de la prueba.
