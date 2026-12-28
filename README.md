# ⚖️ Lexora — CRM Jurídico Inteligente

Aplicación web full-stack de gestión integral para pequeños despachos de abogados, inspirada en el flujo de trabajo de **Despachator** y diseñada para centralizar clientes, expedientes, documentación, plazos procesales, portal del cliente e inteligencia artificial aplicada al ámbito jurídico.

> **Prueba técnica:** Desarrollador/a experto/a en IA (Derecho Virtual)  
> **Producción:** https://lexora-delta-eight.vercel.app  
> **Healthcheck:** `/api/health` · **Tests:** 21 suites / 142 tests (Vitest) · **Datos:** 100 % ficticios · **Secretos en repo:** 0

> [!NOTE]
> **Tres detalles importantes antes de probar la app:**
> - **Registro abierto para abogados:** crear una cuenta de abogado en `/register` está completamente abierto y **no requiere código de invitación** (correo/contraseña o Google OAuth). El código de invitación (`LX-XXXX-XXXX`) aplica únicamente a los clientes que el abogado decida invitar al Portal del Cliente. Las credenciales de la cuenta demo precargada se entregan por separado.
> - **Confirmación de correo obligatoria:** si creas una cuenta nueva desde cero con correo y contraseña, **es necesario confirmar el correo electrónico** desde el enlace que llega al buzón; sin verificarlo la aplicación no permitirá operar.
> - **Idioma (ES / EN):** la aplicación incluye un selector español / inglés (UK), pero **la traducción al inglés no está completa del todo**; sirve como demostración funcional de cómo opera el cambio de idioma en la interfaz y en las respuestas de la IA.

---

## ✨ 1. Qué se ha construido

### 🏛️ Gestión del despacho (`/app`)
- **Dashboard (`/app`):** KPIs en vivo, alertas de plazos vencidos y próximos, semáforo de salud de expedientes, actividad reciente y últimos documentos.
- **Clientes y clientes potenciales (`/app/clientes`):** pestañas separadas para clientes activos/inactivos, leads con conversión en 1 clic y papelera con *soft-delete* de 30 días. Validación algorítmica de **DNI / NIE / CIF** sin duplicados, estado RGPD, etiquetas, filtros guardados, hasta **40 campos propios tipados**, importación/exportación **CSV UTF-8** y descarga **vCard (`.vcf`)**.
- **Contactos y conflicto de intereses (`/app/contactos`, `/app/conflictos`):** directorio de procuradores, peritos, abogados y partes contrarias, juzgados y notarías vinculado a expedientes, junto con motor de cruce de conflictos en tres ejes (*como cliente*, *como parte contraria* y *en contactos*).
- **Expedientes (`/app/expedientes`):** numeración correlativa (`AAAA/NNNN`), 8 jurisdicciones, alta rápida de cliente, gestión de partes e instancias procesales, bitácora cronológica, notas internas, memoria/estrategia para IA y pestaña económica (control de horas, suplidos, provisiones de fondos y liquidación facturable).
- **Gestión documental y buscador global (`Ctrl+K`):** subida al bucket privado `documents` (PDF, DOCX, TXT e imágenes hasta 25 MB), hash SHA-256, carpetas por expediente, descarga masiva en **ZIP**, visor modal sin descarga y extracción de texto en servidor (`unpdf` + `mammoth`) indexada para búsqueda instantánea desde cualquier vista.
- **Plazos procesales LEC y agenda (`/app/plazos`):** motor determinista en TypeScript conforme a la regla general civil española (**arts. 130.2, 131.2–131.3, 133 y 135.5 LEC**: fines de semana, festivos nacionales y locales del despacho, agosto inhábil salvo urgentes, 24 dic–6 ene inhábil y día de gracia hasta las 15:00 h), con aviso orientativo para otras jurisdicciones. Incluye registro de notificaciones **LexNET**, calendario visual mensual y exportación **iCalendar (`.ics`)**.
- **Plantillas y papel membretado (`/app/plantillas`):** editor con variables dinámicas del cliente y expediente, configuración de cabecera/pie del despacho y generación directa en **DOCX** y **PDF**.

### 🔐 Portal del Cliente (`/portal`) y firma electrónica (`/firmar`)
- **Aislamiento estricto por rol (`lawyer` vs `client`):** aplicado en middleware, Route Handlers, Server Actions y políticas **RLS** en PostgreSQL y Storage.
- **Alta por invitación controlada:** el abogado genera códigos de un solo uso (`LX-XXXX-XXXX`) canjeables mediante RPC `SECURITY DEFINER` (con correo/contraseña o Google OAuth).
- **Visibilidad selectiva (*Interno / Compartido*):** el cliente solo accede a sus expedientes, actuaciones y archivos compartidos explícitamente por el despacho.
- **Operativa del cliente:** mensajería directa con su abogado (con contador de no leídos), firma electrónica de documentos (canvas de firma + PDF verificable en `/firmar/[token]`), consulta de resúmenes/facturas, asistente **Lexor** limitado a su contexto compartido y conector personal revocable por token (`/api/portal/connector/[token]`).

### 🤖 Capa de IA aplicada al ámbito jurídico
- **Lexor — Asistente agéntico (`/app/asistente` + FAB contextual):** conectado a Gemini con **30 herramientas reales** (`LEXORA_TOOL_DECLARATIONS`) sobre Supabase para consultar expedientes, leer y buscar documentos, comprobar conflictos, gestionar partes/instancias/plantillas/portal, anotar actuaciones y crear registros aplicando los mismos esquemas **Zod** del CRM. Para cálculos legales delega siempre en el motor determinista de la LEC.
- **Escudo de secreto profesional (`src/lib/ai/anonymizer.ts`):** pseudonimización reversible en servidor que sustituye nombres, DNI/NIE/CIF, teléfonos, correos e IBAN por tokens antes de invocar al modelo y los restaura al devolver la respuesta.
- **Escáner y análisis documental (`/app/escaner`, `/api/ai/analyze-document`):** procesa facturas/gastos, notificaciones judiciales y escritos (con soporte multimodal para PDFs escaneados e imágenes) devolviendo JSON estructurado (`responseSchema`) con resumen, partes, importes, fechas y plazos sugeridos recalculados según la LEC.
- **Borradores asistidos (`/api/ai/draft`):** redacta correos, requerimientos o escritos de trámite anclados al contexto real del expediente, marcando cualquier dato ausente con `[COMPLETAR]`.
- **Semáforo de salud de expedientes (`src/lib/legal/matter-health.ts`):** evaluación determinista (`red`, `yellow`, `green`, `neutral`) sobre plazos hábiles, tareas críticas, documentación pendiente e inactividad, con acciones directas y lectura de apoyo con IA.
- **Revisor inteligente de escritos (`/app/revisor`, `src/lib/review/`):** pipeline híbrido en 4 etapas sobre PDF/DOCX: extracción por páginas (con OCR si está escaneado) → comprobaciones deterministas A–G (fechas, cuantías, NIF, nombres, placeholders sin rellenar) → revisión IA con escudo PII y validación anti-alucinación contra citas literales del documento → parcheo y exportación a **DOCX** sin modificar el archivo original.

Diseño responsive con **modo oscuro y modo claro** (*Graphite & Copper*, contraste WCAG 2.2 AA).

---

## 🏗️ 2. Arquitectura y organización

### 🧱 Stack técnico y seguridad
- **Framework:** Next.js 15 (App Router, Server Actions, Route Handlers), React 19, TypeScript estricto y Tailwind CSS v4.
- **Backend y datos:** Supabase (PostgreSQL con RLS por `auth.uid()` y rol, Auth + Google OAuth, Storage privado `documents` y `avatars`, RPCs `SECURITY DEFINER`).
- **IA en servidor:** `@google/genai` ejecutado exclusivamente en servidor (`/api/ai/*`, `/api/scanner/*`, `/api/reviews/*`, `/api/portal/assistant`), sin exponer `GEMINI_API_KEY` al cliente.
- **Calidad y validación:** esquemas Zod compartidos y **21 suites con 142 tests en Vitest** (cómputo LEC, conflictos, anonimizador PII, semáforo de salud, revisor de escritos, plantillas, portal, CSV/vCard, `.ics`, i18n, prefijos telefónicos y validaciones de acceso/NIF).

### 📂 Organización del repositorio

```text
src/
├── app/
│   ├── page.tsx                  # Landing pública, solicitud de llamada y Lexor público
│   ├── login/ · register/        # Registro abierto para abogados y canje de código para clientes
│   ├── auth/callback/            # Intercambio OAuth y activación segura de invitaciones
│   ├── app/                      # Área privada del despacho (inicio, clientes, expedientes, documentos,
│   │                             # plazos, contactos, conflictos, plantillas, escáner, revisor, mensajes, perfil)
│   ├── portal/                   # Portal aislado del cliente (expedientes, docs, firmas, facturas, chat, Lexor)
│   ├── firmar/[token]/           # Flujo público/autenticado de firma electrónica de documentos
│   ├── actions/                  # Server Actions por dominio (auth, clients, matters, deadlines, portal, templates...)
│   └── api/                      # Route Handlers (ai, documents, scanner, reviews, templates, portal, search, health)
├── components/                   # UI modular agrupada por dominio funcional
├── lib/
│   ├── ai/                       # Cliente Gemini con fallback automático, escudo PII y 30 herramientas del CRM
│   ├── legal/                    # Motor LEC determinista, festivos, conflictos, semáforo de salud y exportador .ics
│   ├── review/                   # Pipeline del revisor (extracción por páginas, checks A-G, IA validada y parcheo DOCX)
│   ├── documents/                # Extracción de texto (unpdf / mammoth), vista previa HTML y empaquetado ZIP
│   ├── templates/                # Motor de variables, papel membretado y generación DOCX/PDF
│   ├── i18n/                     # Proveedor de idioma y diccionario parcial ES / EN (UK)
│   ├── supabase/                 # Clientes SSR/browser, caché de rol y middleware de aislamiento
│   └── validation/               # Esquemas Zod, validación DNI/NIE/CIF y códigos de invitación
└── styles/design-tokens.css      # Tokens de diseño Graphite & Copper (Dark + Light WCAG 2.2 AA)

supabase/
├── migrations/                   # 001_initial_schema.sql .. 011_document_reviews.sql (esquema, RLS y RPCs)
└── seeds/                        # Scripts SQL idempotentes y PDFs 100 % ficticios para demo
```

---

## 🧠 3. Herramientas de IA utilizadas

1. **Durante el desarrollo:**
   - **T3 Code** con agentes basados en **Gemini / Antigravity** para planificar por fases, diseñar migraciones SQL y políticas RLS, acelerar el desarrollo de componentes Next.js/TypeScript y responsive móvil, verificar casos límite legales (arts. 130–135 LEC, dígitos de control NIF/CIF) y escribir la suite de tests en Vitest.
   - **Principio de diseño:** toda regla jurídica crítica (días inhábiles LEC, validación fiscal, semáforo de salud) y toda barrera de seguridad (RLS, roles, acceso a Storage) vive en **código determinista y testeado**, nunca delegada a la probabilidad de un prompt.

2. **Integradas en el producto (`@google/genai`):**
   - Modelos de la familia **Gemini Flash / Flash-Lite** con autodescubrimiento y *fallback* automático entre modelos disponibles (`generateContentWithFallback`) para el asistente **Lexor** (*function calling*), extracción multimodal de documentos/escáner (`responseSchema`), redacción de borradores y análisis validado en el revisor de escritos.

---

## 🚀 4. Qué mejoraría con más tiempo

1. **Internacionalización completa (i18n nativo):** sustituir el traductor parcial de demostración actual por diccionarios cerrados por claves (p. ej. `next-intl`) para cubrir el 100 % de las vistas y mensajes dinámicos.
2. **Notificaciones automáticas reales:** envíos programados por correo (Resend + Vercel Cron) antes de vencimientos procesales, recordatorio previo a las 15:00 h del día de gracia y avisos de actividad en el Portal del Cliente.
3. **Soporte multiusuario por despacho (organizaciones):** evolucionar del modelo actual de un espacio por cuenta de abogado a un esquema multi-tenant con roles (*socio*, *asociado*, *administración*) y asignación de expedientes por miembro.
4. **Calendario oficial por CC. AA. y partido judicial:** precargar automáticamente los festivos autonómicos y locales además de los nacionales y los personalizados del despacho.
5. **Facturación fiscal oficial:** extender la pestaña económica actual con numeración fiscal, envío automático por correo y cumplimiento **VeriFactu / FacturaE**.
6. **Pruebas E2E en navegador:** complementar los 142 tests de Vitest con una batería automatizada en **Playwright** integrada en CI cubriendo flujos completos de Abogado, Cliente, Storage e IA.

---

## ⚙️ 5. Puesta en marcha en local

1. Instala dependencias y ejecuta las verificaciones:
   ```bash
   npm install
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
2. Copia `.env.example` a `.env.local` y configura las variables de entorno:
   - **Públicas:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL`
   - **Solo servidor:** `GEMINI_API_KEY` *(opcional: `GEMINI_MODEL`)*
3. En **Supabase → SQL Editor**, ejecuta en orden las migraciones desde `supabase/migrations/001_initial_schema.sql` hasta `011_document_reviews.sql`.
4. Para poblar una cuenta con datos y PDFs ficticios de prueba, sigue [supabase/seeds/README_SEED.md](supabase/seeds/README_SEED.md).
5. Arranca el servidor de desarrollo con `npm run dev`.
