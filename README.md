# ⚖️ Lexora — CRM Jurídico Inteligente

**Aplicación en producción:** https://lexora-delta-eight.vercel.app  
**Healthcheck:** `/api/health` · **Stack:** Next.js 15 · React 19 · TypeScript · Supabase · Gemini API · **Tests:** 23 suites / 168 tests (Vitest)

Lexora es una aplicación web full-stack de gestión integral pensada para pequeños y medianos despachos de abogados. Centraliza en un único entorno la relación con clientes, el seguimiento de expedientes, la documentación, el cálculo de plazos procesales, la comunicación con el cliente y herramientas de inteligencia artificial adaptadas al trabajo jurídico diario.

---

## 🎯 Qué problema soluciona

Muchos despachos pequeños siguen gestionando su día a día entre carpetas locales del ordenador, cadenas de correos, hojas de cálculo y calendarios desconectados. Cuando llama un cliente o entra una notificación judicial, localizar el documento correcto, saber en qué punto está el asunto o comprobar si un plazo vence hoy consume tiempo y aumenta el riesgo de errores.

Lexora resuelve esa fragmentación con una única fuente de verdad para el despacho:
- Vincula **clientes, contactos, expedientes, actuaciones, plazos y archivos** bajo un mismo modelo de datos seguro.
- Automatiza tareas repetitivas (cálculo de días hábiles según la LEC, lectura de documentos, revisión de escritos y borradores) manteniendo toda regla jurídica crítica en **código determinista**.
- Separa mediante permisos estrictos el espacio interno del despacho (`/app`) del **Portal del Cliente** (`/portal`).

---

## ✨ Qué tiene (Funcionalidades)

### 🏛️ Área del despacho (`/app`)
- **Panel de inicio (`/app`):** indicadores clave del despacho, alertas de plazos vencidos o urgentes, semáforo de salud de los expedientes, actividad reciente y últimos archivos subidos.
- **Clientes y leads (`/app/clientes`):** separación entre clientes activos/inactivos, clientes potenciales con conversión en un clic y papelera con recuperación durante 30 días. Incluye validación algorítmica de **DNI / NIE / CIF** sin duplicados, control de RGPD, etiquetas, filtros guardados, hasta **40 campos propios tipados**, importación/exportación **CSV UTF-8** y descarga de **vCard (`.vcf`)**.
- **Contactos y conflicto de intereses (`/app/contactos`, `/app/conflictos`):** directorio de procuradores, peritos, abogados y partes contrarias, juzgados y notarías enlazado con los expedientes, más un comprobador de conflictos en tres frentes (*como cliente*, *como parte contraria* y *en contactos*).
- **Expedientes (`/app/expedientes`):** numeración correlativa automática (`AAAA/NNNN`), 8 jurisdicciones, alta rápida de cliente, partes e instancias procesales, bitácora cronológica, notas internas, memoria/estrategia del caso y pestaña económica (horas, suplidos, provisiones de fondos y resúmenes facturables).
- **Gestión documental y búsqueda global (`Ctrl+K`):** almacenamiento en bucket privado (PDF, DOCX, TXT e imágenes hasta 25 MB), hash SHA-256, carpetas por expediente, descarga masiva en **ZIP**, visor integrado sin descarga y extracción de texto en servidor (`unpdf` + `mammoth`) indexada para buscar también dentro del contenido de los documentos.
- **Plazos procesales LEC y calendario (`/app/plazos`):** motor determinista en TypeScript conforme a la regla general civil española (**arts. 130.2, 131.2–131.3, 133 y 135.5 LEC**: fines de semana, festivos nacionales y propios del despacho, agosto inhábil salvo urgentes, periodo navideño 24 dic–6 ene y día de gracia hasta las 15:00 h), con aviso orientativo para otras jurisdicciones. Incluye registro de notificaciones **LexNET**, calendario visual y exportación **iCalendar (`.ics`)**.
- **Plantillas y papel membretado (`/app/plantillas`):** editor con variables dinámicas del cliente y del expediente, cabecera y pie configurables del despacho y exportación directa a **DOCX** y **PDF**.

### 🔐 Portal del Cliente (`/portal`) y firma electrónica (`/firmar`)
- **Acceso aislado por rol (`lawyer` vs `client`):** controlado en middleware, Route Handlers, Server Actions y políticas **RLS** en PostgreSQL y Storage.
- **Invitación controlada:** el abogado habilita el acceso desde la ficha del cliente generando un código de un solo uso (`LX-XXXX-XXXX`) canjeable por correo/contraseña o Google OAuth.
- **Visibilidad *Interno / Compartido*:** el cliente únicamente accede a los expedientes, actuaciones y archivos marcados de forma explícita como compartidos.
- **Herramientas del cliente:** mensajería directa con su abogado (con aviso de mensajes no leídos), firma electrónica de documentos con canvas y PDF verificable (`/firmar/[token]`), consulta de resúmenes económicos/facturas, asistente **Lexor** limitado a su contexto compartido y conector personal revocable (`/api/portal/connector/[token]`).

### 🤖 Inteligencia artificial aplicada
- **Lexor — Asistente del despacho (`/app/asistente` y botón flotante):** asistente agéntico con **30 herramientas reales** conectadas a Supabase para consultar expedientes, buscar y leer documentos, revisar conflictos, gestionar partes/plantillas/portal, anotar actuaciones y crear registros con las mismas validaciones Zod del CRM. Para el cómputo de plazos delega siempre en el motor determinista de la LEC.
- **Escudo de secreto profesional (`anonymizer.ts`):** pseudonimización reversible en servidor que sustituye nombres, DNI/NIE/CIF, correos, teléfonos e IBAN por marcadores antes de enviar texto al modelo y los restaura en la respuesta.
- **Escáner y análisis documental (`/app/escaner`):** procesa facturas/gastos, notificaciones judiciales y escritos (incluidos PDFs escaneados e imágenes mediante visión multimodal) devolviendo JSON estructurado con resumen, partes, importes, fechas clave y sugerencias de plazos recalculadas según la LEC.
- **Borradores asistidos:** genera correos al cliente, requerimientos o escritos de trámite a partir del expediente real, señalando cualquier dato ausente con `[COMPLETAR]`.
- **Semáforo de salud de los expedientes (`matter-health.ts`):** motor determinista de 4 estados (`red`, `yellow`, `green`, `neutral`) según plazos hábiles, documentación pendiente e inactividad, con acciones directas y lectura de apoyo generada por IA.
- **Revisor inteligente de escritos (`/app/revisor`):** pipeline híbrido sobre PDF y DOCX: extracción por páginas (con OCR si el PDF es escaneado) → comprobaciones deterministas A–G (fechas, cuantías, NIF, nombres, placeholders sin rellenar) → revisión IA con escudo PII y validación anti-alucinación frente a citas literales del documento → parcheo y exportación a **DOCX** sin alterar el original.

### 🎨 Interfaz y experiencia
- **Modo oscuro y modo claro** conmutables (*Graphite & Copper*, contraste WCAG 2.2 AA).
- **Diseño responsive** adaptado a escritorio y móvil.
- **Selector de idioma ES / EN (UK)** integrado en interfaz y respuestas de IA *(traducción al inglés parcial a modo de demostración)*.

---

## 🏗️ Cómo se ha construido

### 🧱 Stack técnico y decisiones de arquitectura
- **Full-stack:** Next.js 15 (App Router, Server Actions, Route Handlers), React 19, TypeScript estricto y Tailwind CSS v4.
- **Base de datos, Auth y Storage:** Supabase (PostgreSQL con **Row Level Security** por `auth.uid()` y rol, Supabase Auth + Google OAuth, buckets privados `documents` y `avatars`, funciones RPC `SECURITY DEFINER`).
- **IA solo en servidor:** SDK `@google/genai` (modelos **Gemini Flash / Flash-Lite** con autodescubrimiento y *fallback* automático entre modelos en `generateContentWithFallback`), invocada exclusivamente desde rutas `/api/*` para no exponer `GEMINI_API_KEY` al navegador.
- **Reglas críticas deterministas:** el cálculo de días hábiles LEC, la validación de DNI/NIE/CIF, el cruce de conflictos, el semáforo de salud y las comprobaciones base del revisor se ejecutan en código TypeScript tipado y validado con **Zod**, nunca confiados al azar de un prompt.
- **Testing:** **23 suites con 168 tests unitarios e integración en Vitest** cubriendo motor LEC, conflictos, escudo PII, semáforo de salud, revisor de escritos, seguridad (anti-SSRF, sanitización HTML, magic bytes, rate limiting), plantillas, portal, CSV/vCard, `.ics`, i18n, prefijos telefónicos y validaciones de acceso/NIF/plazos.

### 📂 Organización del repositorio

```text
src/
├── app/
│   ├── page.tsx                  # Landing pública, solicitud de llamada y Lexor público
│   ├── login/ · register/        # Registro abierto para abogados y canje de código para clientes
│   ├── auth/callback/            # Callback de Google OAuth y activación segura de invitaciones
│   ├── app/                      # Área privada del despacho (inicio, clientes, expedientes, documentos,
│   │                             # plazos, contactos, conflictos, plantillas, escáner, revisor, mensajes, perfil)
│   ├── portal/                   # Portal aislado del cliente (expedientes, docs, firmas, facturas, chat, Lexor)
│   ├── firmar/[token]/           # Flujo de firma electrónica de documentos
│   ├── actions/                  # Server Actions por dominio (auth, clients, matters, deadlines, portal, templates...)
│   └── api/                      # Route Handlers (ai, documents, scanner, reviews, templates, portal, search, health)
├── components/                   # Componentes de interfaz organizados por dominio
├── lib/
│   ├── ai/                       # Cliente Gemini con fallback automático, escudo PII y 30 herramientas
│   ├── legal/                    # Motor LEC determinista, festivos, conflictos, semáforo de salud y exportador .ics
│   ├── review/                   # Pipeline del revisor (extracción por páginas, checks A-G, IA validada y parcheo DOCX)
│   ├── documents/                # Extracción de texto (unpdf / mammoth), vista previa HTML y empaquetado ZIP
│   ├── templates/                # Motor de variables, papel membretado y generación DOCX/PDF
│   ├── i18n/                     # Proveedor de idioma y diccionario parcial ES / EN (UK)
│   ├── security/                 # Defensas anti-SSRF/Open Redirect, magic bytes y rate limiting
│   ├── supabase/                 # Clientes SSR/browser, caché de rol y middleware de aislamiento
│   └── validation/               # Esquemas Zod, validación DNI/NIE/CIF, plazos y códigos de invitación
└── styles/design-tokens.css      # Tokens de diseño Graphite & Copper (Dark + Light WCAG 2.2 AA)

supabase/
├── migrations/                   # 001_initial_schema.sql .. 012_security_hardening.sql (tablas, RLS endurecido y RPCs)
└── seeds/                        # Scripts SQL idempotentes y PDFs ficticios para entorno de pruebas
```

---

## 🚀 Cómo se utiliza

### 👤 Uso de la aplicación

> [!NOTE]
> **Detalles importantes de acceso y uso:**
> - **Registro abierto para abogados:** crear una cuenta como abogado en `/register` está abierto y **no requiere código de invitación** (puedes registrarte con correo/contraseña o con Google OAuth). El código de invitación (`LX-XXXX-XXXX`) es solo para clientes invitados al Portal del Cliente.
> - **Confirmación de correo obligatoria:** si creas una cuenta nueva desde cero con correo y contraseña, **debes confirmar tu correo electrónico** mediante el enlace que llega al buzón; sin verificarlo la aplicación no permitirá operar.
> - **Idioma (ES / EN):** la aplicación cuenta con selector de idioma español / inglés (UK), aunque la traducción al inglés no está completa al 100 % y actúa como demostración funcional del cambio de idioma en la interfaz y en la IA.

**Flujo habitual dentro de Lexora:**
1. **Accede o regístrate** en `/login` o `/register` como abogado (y confirma el correo si creas cuenta por email).
2. **Gestiona clientes y contactos** desde `/app/clientes` y `/app/contactos`, comprobando posibles conflictos de intereses en `/app/conflictos`.
3. **Crea expedientes** en `/app/expedientes`, sube documentación (indexada automáticamente para `Ctrl+K`), añade actuaciones, calcula plazos en `/app/plazos` o genera escritos desde `/app/plantillas`.
4. **Apóyate en la IA** desde `/app/asistente` (o el botón flotante de Lexor), escanea documentos en `/app/escaner` y revisa borradores frente al expediente en `/app/revisor`.
5. **Comparte con el cliente:** desde la ficha de un cliente activa su acceso al Portal para obtener su código `LX-XXXX-XXXX`, marca como *Compartido* las actuaciones o documentos que deba ver y comunícate o solicita firmas directamente desde el expediente.

### ⚙️ Instalación y ejecución en local

1. **Clona el repositorio e instala dependencias:**
   ```bash
   npm install
   ```
2. **Configura las variables de entorno:** copia `.env.example` a `.env.local` y rellena:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_APP_URL` *(ej. `http://localhost:3000`)*
   - `GEMINI_API_KEY` *(solo servidor, necesaria para las funciones de IA; opcional: `GEMINI_MODEL`)*
3. **Aplica el esquema en Supabase:** ejecuta en el **SQL Editor** de tu proyecto Supabase todas las migraciones en orden desde `supabase/migrations/001_initial_schema.sql` hasta `012_security_hardening.sql`.
4. ***(Opcional)* Carga datos ficticios de demostración:** sigue las instrucciones de [supabase/seeds/README_SEED.md](supabase/seeds/README_SEED.md).
5. **Arranca en desarrollo o verifica el proyecto:**
   ```bash
   npm run dev        # Servidor local en http://localhost:3000
   npm run typecheck  # Comprobación estricta de TypeScript
   npm run lint       # ESLint
   npm test           # 23 suites / 168 tests en Vitest
   npm run build      # Build de producción
   ```
