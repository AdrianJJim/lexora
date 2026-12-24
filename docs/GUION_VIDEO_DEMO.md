# Guion de vídeo demo — Lexora (3 a 5 minutos)

**Objetivo del vídeo:** enseñar de forma natural y sin tecnicismos cómo un despacho pequeño usa Lexora en su día a día, cubriendo todos los criterios de la rúbrica (funcionalidad, gestión del despacho, uso práctico de IA, diseño claro, iniciativa y seguridad).

**Preparación previa antes de grabar (30 segundos):**
- Abrir `https://lexora-delta-eight.vercel.app` en tema oscuro (o claro) con la cuenta de prueba ya cargada con los datos de `demo_data_pedro.sql` y los 4 PDFs de `supabase/seeds/documentos-ficticios/`.
- Tener otra ventana de incógnito lista para enseñar en 30 segundos el **Portal del Cliente**.

---

### 0:00 – 0:35 | El problema real y primer vistazo (Landing + Acceso)
- **En pantalla:** Landing pública (`/`).
- **Qué enseñar:**
  - Titular, cambio instantáneo entre **modo oscuro y modo claro** (*Graphite & Copper*), botón **Agendar llamada** y el widget público **Lexor** abajo a la derecha (preguntándole rápidamente *"¿Qué puedo hacer aquí si me registro?"*).
  - Clic en **Entrar** → mostrar el selector **Abogado / Cliente** y entrar como Abogado.
- **Idea clave:** *"Cuando un cliente llama, el abogado no puede perder tiempo buscando entre carpetas y hojas de cálculo. Lexora une clientes, expedientes, archivos, plazos e IA en un entorno pensado para que cualquiera lo entienda sin manual."*

### 0:35 – 1:35 | Gestión del despacho y respuesta en 5 segundos (`Ctrl+K` → Clientes → Expediente)
- **En pantalla:** Dashboard `/app` → Buscador `Ctrl+K` → Ficha de cliente → Expediente `2026/0011`.
- **Qué enseñar:**
  - En Inicio, destacar la **alerta roja de plazos vencidos** y los KPIs.
  - Pulsar **`Ctrl+K`** y escribir el nombre de un cliente o una palabra de dentro de un PDF (por ejemplo `"impermeabilizacion"` o `"Triana"`) para abrir al instante el documento o expediente.
  - Pasar rápido por **Clientes**: filtros (*Particulares/Empresas*, *RGPD pendiente/firmado*), validación automática de NIF/CIF y acceso rápido a WhatsApp.
  - Entrar en el expediente **`2026/0011`** (*Desahucio Local C/ Betis*): enseñar **Resumen**, **Bitácora** y **Documentos** con control de visibilidad **«Interno / En portal»**.

### 1:35 – 2:25 | Plazos procesales LEC deterministas (`/app/plazos`)
- **En pantalla:** `/app/plazos`.
- **Qué enseñar:**
  - Seleccionar un preset (ej. *Contestación demanda Ordinario — 20 días hábiles*) o una fecha en verano/Navidad (ej. `30/07/2026`) para ver cómo el motor **salta agosto, fines de semana, festivos y Navidad** (arts. 130.2, 131.2–131.3, 133 y 135.5 LEC) y calcula automáticamente el **día de gracia hasta las 15:00 h**.
  - Pulsar **Guardar en expediente**.
- **Idea clave:** *"La IA ayuda a detectar plazos, pero el cómputo legal siempre pasa por un motor determinista exacto con aviso orientativo, nunca sumado a ojo."*

### 2:25 – 3:35 | Inteligencia Artificial práctica: Análisis de PDF, Lexor y Borradores
- **En pantalla:** Visor de PDF → Botón flotante **Lexor** → Pestaña **Borradores IA** del expediente.
- **Qué enseñar:**
  1. Abrir `01-Decreto-Admision-Desahucio-2026-0011.pdf` → pulsar **Analizar con IA** → ver el resumen, partes, fechas y pulsar **«Guardar plazo» en 1 clic**.
  2. Abrir a **Lexor** desde el botón flotante → pedirle primero algo rápido como *"Ábreme el expediente 2026/0012"* y luego *"¿Qué clientes tienen el RGPD pendiente y qué plazos vencen esta semana?"*, enseñando la traza de herramientas ejecutadas.
  3. En el expediente `2026/0012`, abrir **Borradores IA** → generar un *Correo al cliente* o *Escrito de trámite* usando datos reales del asunto (con huecos `[COMPLETAR]`).

### 3:35 – 4:15 | Iniciativa destacada: Portal del Cliente por invitación (`/portal`)
- **En pantalla:** Ventana 1 (ficha de *Alba Serrano* → código de invitación) → Ventana incógnito (`/login` pestaña **Cliente**).
- **Qué enseñar:**
  - Mostrar cómo el abogado genera/copia el **código de invitación** y decide qué documentos o actuaciones son visibles (**En portal**) frente a notas privadas (**Interno**).
  - Mostrar el acceso como **Cliente** (con código de invitación por correo/contraseña o con Google) entrando al espacio aislado `/portal`, donde solo ve sus expedientes, los archivos compartidos y puede firmar su RGPD pendiente.

### 4:15 – 4:30 | Cierre técnico rápido
- Resumir en una frase: Next.js + TypeScript + Supabase con RLS/Storage privado + Gemini en servidor sin exponer claves + 41 tests unitarios verificados. Despedida cordial.
