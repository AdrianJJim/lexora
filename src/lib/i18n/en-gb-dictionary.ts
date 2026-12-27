/**
 * Diccionario integral Español -> Inglés Británico (en-GB) para toda la interfaz de Lexora.
 * Solo traduce cadenas de interfaz reconocidas y patrones estructurados; nunca altera
 * nombres propios de clientes, expedientes ni documentos legales del usuario.
 */

const EXACT_PHRASES: Record<string, string> = {
  // Marca y navegación general
  "Gestión Jurídica": "Legal Management",
  "Lexora · Gestión Jurídica Inteligente": "Lexora · Intelligent Legal Management",
  "Despacho": "Practice",
  "Seguimiento": "Tracking",
  "Inteligencia Artificial": "Artificial Intelligence",
  "Inicio": "Home",
  "Clientes": "Clients",
  "Contactos": "Contacts",
  "Conflicto de intereses": "Conflict of interests",
  "Expedientes": "Matters",
  "Plantillas de escritos": "Document templates",
  "Documentos": "Documents",
  "Escáner": "Scanner",
  "Plazos y tareas": "Deadlines & tasks",
  "Mensajes de clientes": "Client messages",
  "Mi perfil": "My profile",
  "Mi cuenta": "My account",
  "Mi espacio": "My workspace",
  "Comunicación e IA": "Communication & AI",
  "Portal": "Portal",
  "Portal del cliente": "Client portal",
  "Despacho asignado": "Assigned firm",
  "Editar perfil": "Edit profile",
  "Cerrar sesión": "Sign out",
  "Buscar": "Search",
  "Buscar cliente, expediente o documento...": "Search client, matter or document...",
  "Claro": "Light",
  "Oscuro": "Dark",

  // Landing page
  "Funcionalidades": "Features",
  "Cómo funciona": "How it works",
  "Seguridad": "Security",
  "Entrar": "Sign in",
  "Ir al despacho": "Go to practice",
  "Ir a mi despacho": "Go to my practice",
  "Ir a mi portal": "Go to my portal",
  "Abrir mi despacho": "Open my practice",
  "Abrir mi portal": "Open my portal",
  "Agendar llamada": "Book a call",
  "Llamada": "Call",
  "Ver funcionalidades": "View features",
  "Ya tengo cuenta": "I already have an account",
  "Crear una cuenta": "Create an account",
  "Crear cuenta": "Create account",
  "CRM jurídico pensado para pequeños despachos":
    "Legal management built for small law firms",
  "Todo tu despacho organizado, con IA que entiende cada expediente.":
    "Your entire practice organised, with AI that understands every matter.",
  "Cuando un cliente llama, encuentras su ficha, su estado procesal, sus plazos y toda su documentación en un solo sitio y en segundos.":
    "When a client rings, you can find their profile, procedural status, deadlines and full documentation in one place in seconds.",
  "Pocas herramientas, bien conectadas y pensadas para el día a día.":
    "A focused set of well-connected tools designed for everyday practice.",
  "Todo lo necesario para llevar el despacho sin depender de carpetas dispersas ni hojas de cálculo.":
    "Everything you need to run your firm without scattered folders or spreadsheets.",
  "Clientes y expedientes conectados": "Connected clients and matters",
  "Cada cliente tiene su ficha y todos sus asuntos vinculados con órgano judicial, autos, parte contraria y bitácora de actuaciones.":
    "Every client has a complete profile linked to all their matters, including court, case number, opposing party and activity log.",
  "Documentos con lectura y búsqueda interna":
    "Documents with OCR and full-text search",
  "Sube PDFs, resoluciones o contratos, ábrelos sin descargar y encuéntralos buscando por cualquier frase de su contenido.":
    "Upload PDFs, court orders or contracts, preview them without downloading and locate them by searching any phrase inside.",
  "Respuesta inmediata al teléfono": "Instant answers on the phone",
  "Buscador global Ctrl+K que localiza clientes, expedientes y documentación en segundos cuando suena el teléfono.":
    "Global Ctrl+K search finds clients, matters and files in seconds the moment the phone rings.",
  "Plazos procesales bajo control": "Procedural deadlines under control",
  "Calculadora orientativa de días hábiles según la LEC (arts. 130, 131, 133 y 135.5) con alertas claras de vencimiento y tareas.":
    "Indicative working-day calculator under Spanish procedural rules (arts. 130, 131, 133 & 135.5 LEC) with clear deadline alerts and tasks.",
  "Lexor, tu asistente IA que actúa por ti": "Lexor, your AI assistant that takes action",
  "Resume resoluciones, propone plazos para guardar en 1 clic, da de alta registros con validaciones reales y redacta borradores desde el expediente.":
    "Summarises court orders, suggests deadlines to save in 1 click, creates validated records and drafts legal texts from the matter.",
  "Seguridad y privacidad del despacho": "Firm security and privacy",
  "Acceso protegido, contraseñas robustas y aislamiento estricto de datos y archivos por cuenta en base de datos y almacenamiento.":
    "Protected access, strong passwords and strict per-account data and file isolation across database and storage.",
  "Diseñado para entenderlo sin manuales técnicos.":
    "Designed to be intuitive without technical manuals.",
  "Centraliza clientes y asuntos": "Centralise clients and matters",
  "Deja atrás carpetas sueltas, correos dispersos y hojas de cálculo. Toda la información del caso vive en una sola ficha.":
    "Leave behind loose folders, scattered emails and spreadsheets. All case information lives in a single record.",
  "Archiva y analiza resoluciones": "File and analyse court orders",
  "Sube tus documentos una vez. Lexora extrae el texto para búsquedas rápidas y te ayuda a detectar fechas y plazos clave.":
    "Upload your documents once. Lexora extracts the text for fast searching and helps you spot key dates and deadlines.",
  "Pregunta o delega en tu IA": "Ask or delegate to your AI",
  "Consulta en qué punto está un expediente, anota nuevas actuaciones o prepara un borrador para el cliente en segundos.":
    "Check where a matter stands, log new proceedings or prepare a client draft in seconds.",
  "Seguridad y control": "Security and control",
  "Tus expedientes y archivos siempre bajo control de tu cuenta.":
    "Your matters and files always remain under your account's control.",
  "Autenticación por correo o Google con contraseñas robustas.":
    "Email or Google sign-in with strong password enforcement.",
  "Aislamiento completo de datos y almacenamiento privado por despacho.":
    "Complete data isolation and private cloud storage per law firm.",
  "Modo claro y oscuro adaptable a cualquier entorno de oficina.":
    "Light and dark modes adaptable to any office environment.",
  "Próximo plazo": "Next deadline",
  "En trámite": "In progress",
  "En 4 días hábiles": "In 4 working days",
  "6 archivos indexados": "6 indexed files",
  "Lexor · Tu asistente IA": "Lexor · Your AI assistant",

  // Agendar llamada
  "Demostración personalizada": "Personalised demonstration",
  "Te enseñamos en 15 minutos cómo adaptar Lexora al día a día de tu despacho.":
    "We'll show you in 15 minutes how to tailor Lexora to your firm's daily workflow.",
  "Llamada agendada correctamente": "Call booked successfully",
  "Confirmar llamada": "Confirm call",
  "Reservando...": "Booking...",
  "Entendido": "Got it",
  "Fecha preferida": "Preferred date",
  "Franja horaria": "Time slot",
  "¿Qué te gustaría ver en la llamada?": "What would you like to see on the call?",
  "Cuéntanos brevemente el tamaño del despacho o tus necesidades":
    "Tell us briefly about your firm's size or requirements",

  // Autenticación (Login, Register, Reset Password)
  "Volver al inicio": "Back to home",
  "Ir al acceso": "Go to sign in",
  "Acceso": "Sign in",
  "Gestión integral para pequeños despachos": "All-in-one management for small law firms",
  "Cuando un cliente llama, su expediente está a un clic.":
    "When a client rings, their matter is one click away.",
  "Centraliza clientes, expedientes, documentación y plazos en un único espacio limpio, claro y apoyado por inteligencia artificial.":
    "Centralise clients, matters, documents and deadlines in one clean, clear workspace powered by artificial intelligence.",
  "Todo el asunto en 5 segundos": "The whole matter in 5 seconds",
  "Clientes, expedientes y búsqueda dentro de documentos unificados.":
    "Clients, matters and full-text document search unified.",
  "Control de plazos procesales": "Procedural deadline tracking",
  "Cómputo orientativo según la LEC con alertas claras de vencimiento.":
    "Indicative statutory calculation with clear due-date alerts.",
  "IA práctica para el abogado": "Practical AI for solicitors",
  "Lectura automática de resoluciones y asistente con acciones reales.":
    "Automatic reading of court orders and an assistant that takes real action.",
  "Accede a Lexora": "Sign in to Lexora",
  "Elige si entras como abogado del despacho o como cliente con invitación.":
    "Choose whether to sign in as a firm solicitor or as an invited client.",
  "Crea tu espacio en Lexora": "Create your Lexora workspace",
  "Tu despacho queda aislado con permisos propios. Usa solo datos ficticios para pruebas.":
    "Your practice is isolated with dedicated permissions. Use fictional data only for testing.",
  "Crea una nueva contraseña": "Create a new password",
  "Elige una contraseña segura para recuperar el acceso a tu cuenta de Lexora.":
    "Choose a strong password to restore access to your Lexora account.",
  "Abogado": "Solicitor",
  "Cliente": "Client",
  "Tengo código de invitación": "I have an invitation code",
  "Código de invitación": "Invitation code",
  "Código de invitación del despacho": "Firm invitation code",
  "Nombre": "First name",
  "Apellidos": "Surname",
  "Nombre del despacho": "Law firm name",
  "Correo electrónico": "Email address",
  "Contraseña": "Password",
  "Crea tu contraseña": "Create your password",
  "Contraseña actual": "Current password",
  "Nueva contraseña": "New password",
  "Confirmar nueva contraseña": "Confirm new password",
  "Repite tu nueva contraseña": "Repeat your new password",
  "¿Olvidaste tu contraseña?": "Forgotten your password?",
  "Recuérdame en este dispositivo": "Remember me on this device",
  "Entrar al despacho": "Sign in to practice",
  "Entrar a mi portal": "Sign in to my portal",
  "Activar mi portal de cliente": "Activate my client portal",
  "Activar mi portal": "Activate my portal",
  "Activar acceso con mi código": "Activate access with my code",
  "Enviar enlace de recuperación": "Send recovery link",
  "Volver al inicio de sesión": "Back to sign in",
  "Guardar nueva contraseña": "Save new password",
  "Guardando nueva contraseña...": "Saving new password...",
  "o continúa con": "or continue with",
  "o entra con": "or sign in with",
  "o regístrate con": "or register with",
  "o activa tu código con": "or activate your code with",
  "Iniciar sesión con Google": "Sign in with Google",
  "Registrarse con Google": "Sign up with Google",
  "Continuar con Google": "Continue with Google",
  "Conectando con Google...": "Connecting to Google...",
  "¿Primera vez en Lexora?": "New to Lexora?",
  "¿Ya tienes cuenta?": "Already have an account?",
  "Iniciar sesión": "Sign in",
  "Sesión protegida": "Protected session",
  "Conexión cifrada de recuperación": "Encrypted recovery connection",
  "Mínimo 8 caracteres": "At least 8 characters",
  "Al menos 1 mayúscula (A-Z)": "At least 1 uppercase letter (A-Z)",
  "Al menos 1 número (0-9)": "At least 1 number (0-9)",
  "Al menos 1 signo especial (. ! ? @ # ...)": "At least 1 special character (. ! ? @ # ...)",

  // Modales de cierre de sesión y acciones comunes
  "¿Seguro que quieres cerrar sesión?": "Are you sure you want to sign out?",
  "Tendrás que volver a introducir tus credenciales para acceder a tu despacho.":
    "You will need to enter your credentials again to access your practice.",
  "Tendrás que volver a introducir tus credenciales para entrar a tu portal.":
    "You will need to enter your credentials again to enter your portal.",
  "Sí, cerrar sesión": "Yes, sign out",
  "Cerrando sesión...": "Signing out...",
  "Cancelar": "Cancel",
  "Cerrar": "Close",
  "Guardar": "Save",
  "Guardar cambios": "Save changes",
  "Guardando...": "Saving...",
  "Crear": "Create",
  "Añadir": "Add",
  "Editar": "Edit",
  "Eliminar": "Delete",
  "Borrar": "Delete",
  "Quitar": "Remove",
  "Ver": "View",
  "Abrir": "Open",
  "Ver detalle": "View details",
  "Descargar": "Download",
  "Copiar enlace": "Copy link",
  "Copiado": "Copied",
  "Copiar URL": "Copy URL",
  "Copiada": "Copied",
  "Listo": "Done",
  "Enviar": "Send",
  "Publicar": "Post",
  "Anotar": "Log",
  "Anotando...": "Logging...",
  "Comprobar": "Check",
  "Actualizar": "Update",
  "Aceptar": "Accept",
  "Confirmar": "Confirm",
  "Opcional": "Optional",
  "(opcional)": "(optional)",
  "Sí": "Yes",
  "No": "No",
  "Todos": "All",
  "Todas": "All",
  "Quitar filtros": "Clear filters",
  "Papelera": "Bin",
  "Enviar a papelera (30 días)": "Move to bin (30 days)",

  // Portal del cliente
  "Mis asuntos": "My matters",
  "Detalle del asunto": "Matter details",
  "Documentos para firmar": "Documents to sign",
  "Facturas": "Invoices",
  "Facturas y provisiones": "Invoices & retainers",
  "Hablar con mi abogado": "Speak with my solicitor",
  "Conector Claude/ChatGPT": "Claude / ChatGPT connector",
  "Conector Claude / ChatGPT": "Claude / ChatGPT connector",
  "Asuntos en curso": "Active matters",
  "Próximas citas": "Upcoming appointments",
  "Señalamientos y fechas visibles": "Hearings and shared dates",
  "pendiente de abono": "awaiting payment",
  "pendientes de abono": "awaiting payment",
  "Lexor · Asistente IA": "Lexor · AI Assistant",
  "Pregunta por tu asunto 24/7": "Ask about your matter 24/7",
  "Hablar con Lexor →": "Chat with Lexor →",
  "RGPD firmado": "GDPR signed",
  "RGPD pendiente": "GDPR pending",
  "Autorización de protección de datos (RGPD) pendiente":
    "Data protection authorisation (GDPR) pending",
  "Aceptar y firmar RGPD": "Accept and sign GDPR",
  "Revisar y firmar": "Review and sign",
  "Revisar y firmar documento": "Review and sign document",
  "Ver asunto": "View matter",
  "Documentos compartidos recientes": "Recent shared documents",
  "No tienes citas ni señalamientos próximos publicados en tu portal.":
    "You have no upcoming appointments or hearings published in your portal.",
  "Todavía no hay asuntos publicados en tu portal.":
    "No matters have been published to your portal yet.",
  "Tu abogado aún no ha compartido archivos en tu portal.":
    "Your solicitor has not shared any files in your portal yet.",
  "No tienes ningún documento pendiente de firma en este momento.":
    "You have no documents awaiting signature at the moment.",
  "Aquí aparecerán tus documentos firmados con su justificante PDF.":
    "Your signed documents and PDF receipts will appear here.",
  "Volver a mis asuntos": "Back to my matters",
  "Órgano judicial": "Court",
  "Número de autos": "Case number",
  "Fase actual": "Current stage",
  "Responsable del asunto": "Matter lead",
  "Resumen del asunto": "Matter summary",
  "Economía del asunto": "Matter finances",
  "Ver todas las facturas": "View all invoices",
  "Total emitido": "Total invoiced",
  "Abonado": "Paid",
  "Pendiente": "Pending",
  "Emitida": "Issued",
  "Cobrada": "Paid",
  "Factura": "Invoice",
  "Provisión": "Payment on account",
  "Escribir a mi abogado": "Write to my solicitor",
  "Ver conversación": "View conversation",
  "Tu mensaje": "Your message",
  "Enviar mensaje": "Send message",
  "Asunto relacionado (opcional)": "Related matter (optional)",
  "Consulta general": "General enquiry",
  "Mensaje enviado a tu abogado.": "Message sent to your solicitor.",
  "Citas y señalamientos": "Appointments & hearings",
  "No hay citas o fechas señaladas compartidas aún.":
    "No appointments or key dates have been shared yet.",
  "No hay documentos compartidos en este asunto.":
    "No shared documents in this matter yet.",
  "Ir a firmas": "Go to signatures",
  "Firmado": "Signed",
  "Hoy": "Today",
  "Pasado": "Past",
  "Introduce tu código de invitación": "Enter your invitation code",
  "Para acceder a tus asuntos y documentos en Lexora necesitas vincular tu cuenta con el código facilitado por tu abogado.":
    "To access your matters and documents in Lexora, link your account using the code provided by your solicitor.",
  "Validando invitación...": "Validating invitation...",
  "Eliminar mi acceso al portal": "Remove my portal access",
  "¿Eliminar tu acceso al portal del cliente?": "Remove your client portal access?",
  "Sí, eliminar mi acceso": "Yes, remove my access",
  "Tu URL personal del portal": "Your personal portal URL",
  "Generar mi URL personal": "Generate my personal URL",
  "Regenerar URL (invalida la anterior)": "Regenerate URL (invalidates previous)",
  "Revocar URL": "Revoke URL",
  "Copiar resumen": "Copy summary",
  "Cómo usarlo en Claude o ChatGPT": "How to use it in Claude or ChatGPT",

  // Firma electrónica (SignaturePad & RequestSignatureModal)
  "Firma electrónica segura": "Secure electronic signature",
  "Nombre y apellidos del firmante": "Signatory's full name",
  "DNI / NIE / CIF": "ID / Tax number (DNI / NIE / CIF)",
  "Correo electrónico (para constancia en el justificante)":
    "Email address (recorded on the receipt)",
  "Dibuja tu firma manuscrita": "Draw your handwritten signature",
  "Borrar trazo": "Clear signature",
  "He leído íntegramente el documento y confirmo mi firma electrónica avanzada (art. 26 del Reglamento eIDAS), guardando huella SHA-256, dirección IP, navegador y sello de tiempo.":
    "I have read the document in full and confirm my advanced electronic signature (Art. 26 eIDAS Regulation), recording SHA-256 hash, IP address, browser and timestamp.",
  "Evidencia técnica SHA-256 + sello de tiempo":
    "SHA-256 technical evidence + timestamp",
  "Confirmar y firmar documento": "Confirm and sign document",
  "Descargar justificante PDF": "Download PDF receipt",
  "Documento firmado electrónicamente (art. 26 eIDAS)":
    "Document signed electronically (Art. 26 eIDAS)",
  "Esta solicitud de firma fue cancelada por el despacho.":
    "This signature request was cancelled by the firm.",
  "Enlace de firma no encontrado": "Signature link not found",
  "Ir al acceso de clientes": "Go to client sign in",
  "Tipo de documento": "Document type",
  "Importe (€, opcional)": "Amount (€, optional)",
  "Título del documento": "Document title",
  "Texto y condiciones que firmará el cliente":
    "Text and terms to be signed by the client",
  "Enviar para firmar": "Send for signature",
  "Enviar enlace por WhatsApp": "Send link via WhatsApp",
  "Pedir firma": "Request signature",

  // Clientes y Contactos
  "Nuevo cliente": "New client",
  "Nuevo cliente potencial": "New prospective client",
  "Editar ficha de cliente": "Edit client record",
  "Crear cliente": "Create client",
  "Nombre o razón social": "Full name or company name",
  "DNI / CIF / NIE": "ID / Tax number (DNI / CIF / NIE)",
  "Tipo": "Type",
  "Estado": "Status",
  "Teléfono": "Phone number",
  "Ciudad": "City / Town",
  "Dirección postal": "Postal address",
  "Dirección": "Address",
  "Cómo nos conoció": "Referral source",
  "Etiquetas": "Tags",
  "Campos propios del despacho": "Firm custom fields",
  "Ha firmado el consentimiento RGPD": "Has signed GDPR consent",
  "Notas internas": "Internal notes",
  "Notas": "Notes",
  "Persona física (Particular)": "Individual",
  "Persona jurídica (Empresa)": "Company / Organisation",
  "Activo": "Active",
  "Potencial (consulta)": "Prospective (enquiry)",
  "Inactivo": "Inactive",
  "Sin teléfono": "No phone number",
  "Nuevo contacto": "New contact",
  "Editar contacto": "Edit contact",
  "Guardar contacto": "Save contact",
  "N.º de colegiado": "Bar / Roll number",
  "Nº de colegiado": "Bar / Roll number",
  "Despacho, empresa u órgano": "Firm, organisation or court",
  "NIF / CIF (opcional)": "Tax ID (optional)",
  "NIF / NIE / CIF (opcional)": "Tax ID (optional)",
  "Nombre, apellidos o razón social": "Full name or company name",

  // Expedientes
  "Abrir expediente": "Open matter",
  "Editar expediente": "Edit matter",
  "Título del asunto": "Matter title",
  "Jurisdicción": "Jurisdiction",
  "Materia": "Practice area",
  "Referencia": "Reference",
  "Descripción y antecedentes": "Description & background",
  "Cliente existente": "Existing client",
  "O nombre del cliente nuevo": "Or new client's name",
  "DNI / CIF / NIE del nuevo cliente": "New client's ID / Tax number",
  "Datos del procedimiento": "Proceedings details",
  "Tipo de procedimiento": "Procedure type",
  "Posición del cliente": "Client's capacity",
  "NIG": "Court ID (NIG)",
  "Fase procesal": "Procedural stage",
  "Cuantía (€)": "Claim value (€)",
  "Fecha de apertura": "Opening date",
  "Parte contraria": "Opposing party",
  "Letrado contrario": "Opposing counsel",
  "Procurador": "Court agent (Procurador)",
  "Honorarios, hoja de encargo y responsable":
    "Fees, engagement letter & matter lead",
  "Modalidad de honorarios": "Fee arrangement",
  "Tope de horas presupuestadas": "Budgeted hours cap",
  "Hoja de encargo": "Engagement letter",
  "Responsable del expediente": "Matter lead",
  "Título": "Title",
  "Fecha": "Date",
  "Detalle": "Details",
  "Tiempo dedicado (minutos)": "Time spent (minutes)",
  "Compartir con el cliente (visible en su portal)":
    "Share with client (visible in their portal)",
  "Apuntar tiempo, gasto o provisión": "Log time, disbursement or retainer",
  "Tiempo": "Time",
  "Gasto / Suplido": "Expense / Disbursement",
  "Concepto": "Description",
  "Minutos": "Minutes",
  "Importe (€)": "Amount (€)",
  "Tarifa por hora (€/h)": "Hourly rate (€/h)",
  "Incluir como partida facturable al cliente": "Include as billable item for client",
  "Guardar partida": "Save entry",
  "Memoria del expediente para la IA": "Matter memory for AI",
  "Hechos relevantes": "Key facts",
  "Estrategia procesal": "Litigation strategy",
  "Instrucciones para la IA en este asunto": "AI instructions for this matter",
  "Guardar memoria": "Save memory",
  "Memoria guardada": "Memory saved",
  "Escritos desde plantilla": "Documents from template",
  "Redactar desde este expediente": "Draft from this matter",
  "Indicaciones adicionales": "Additional instructions",
  "Escudo de secreto profesional (PII)": "Legal privilege PII shield",
  "Generar borrador con IA": "Generate draft with AI",
  "Redactando borrador...": "Drafting...",
  "Enviar aviso o mensaje al cliente": "Send notice or message to client",
  "Canal": "Channel",
  "Mensaje": "Message",
  "Enviar al portal del cliente": "Send to client portal",
  "Registrar comunicación": "Log communication",
  "Añadir parte": "Add party",
  "Papel en el expediente": "Role in matter",
  "Nombre (busca en Contactos o crea ficha nueva)":
    "Name (search Contacts or create new)",
  "Pasar a otra instancia": "Move to next instance",
  "Confirmar cambio": "Confirm change",
  "Nuevo órgano judicial *": "New court *",

  // Documentos y Escáner
  "Subir documento": "Upload document",
  "Archivo a subir": "File to upload",
  "Archivo o fotografía": "File or photograph",
  "Nombre visible": "Display name",
  "Categoría": "Category",
  "Carpeta del expediente": "Matter folder",
  "Expediente vinculado": "Linked matter",
  "Cliente vinculado": "Linked client",
  "Compartir en el portal del cliente": "Share in client portal",
  "Leyendo y subiendo…": "Reading and uploading…",
  "Procesar y guardar": "Process and save",
  "Leyendo y archivando…": "Reading and filing…",
  "Notificación del juzgado": "Court notification",
  "Gasto o factura recibida": "Expense or supplier invoice",
  "Documento de cliente o expediente": "Client or matter document",
  "Notificación de LexNET": "LexNET notification",
  "Subir PDF": "Upload PDF",
  "Hacer foto": "Take photo",

  // Plazos y Calculadora LEC
  "Nuevo plazo o tarea": "New deadline or task",
  "Editar plazo o tarea": "Edit deadline or task",
  "Plazo procesal": "Procedural deadline",
  "Tarea del despacho": "Practice task",
  "Prioridad": "Priority",
  "Baja": "Low",
  "Media": "Medium",
  "Alta": "High",
  "Urgente": "Urgent",
  "Fecha de vencimiento": "Due date",
  "Día de gracia 15:00": "Grace day (15:00)",
  "Mostrar al cliente en su portal": "Show to client in their portal",
  "Fecha de notificación": "Date of service / notification",
  "¿Viene de LexNET? Calcula antes la fecha de notificación":
    "Received via LexNET? Calculate date of service first",
  "Puesta a disposición": "Made available on",
  "Hora de remisión": "Time of dispatch",
  "Antes de las 15:00 h": "Before 15:00",
  "Después de las 15:00 h": "After 15:00",
  "Recepción": "Receipt method",
  "Cantidad": "Duration",
  "Unidad": "Unit",
  "Días hábiles": "Working days",
  "Días naturales": "Calendar days",
  "Meses": "Months",
  "Años": "Years",
  "Actuación urgente, agosto hábil": "Urgent matter (August working days)",
  "Guardar en su expediente": "Save to matter",
  "Qué hay que presentar": "What needs to be filed",
  "Guardar plazo": "Save deadline",
  "Calcular y guardar": "Calculate and save",
  "Guardando plazo...": "Saving deadline...",

  // Plantillas y Membrete
  "Nombre de la plantilla": "Template name",
  "Tipo de escrito": "Document type",
  "Para qué sirve": "Purpose",
  "Texto de la plantilla": "Template text",
  "Crear plantilla": "Create template",
  "Creando plantilla...": "Creating template...",
  "Subir un Word (.docx) como plantilla": "Upload a Word (.docx) file as a template",
  "Archivo Word (.docx)": "Word file (.docx)",
  "Subir plantilla Word": "Upload Word template",
  "Subiendo Word...": "Uploading Word file...",
  "Probar con un expediente": "Test with a matter",
  "Ver cómo queda": "Preview output",
  "Generar el escrito en este expediente": "Generate document in this matter",
  "Descargar Word": "Download Word",
  "PDF con membrete": "Letterhead PDF",
  "Ir al expediente": "Go to matter",
  "Membrete y personalización de escritos": "Letterhead & document customisation",
  "Guardar membrete": "Save letterhead",
  "Descargar un ejemplo en Word": "Download Word sample",
  "Así queda": "Preview",

  // Perfil, Campos propios, Festivos y Recordatorios
  "Mi perfil y personalización": "My profile & customisation",
  "Datos personales y del despacho": "Personal & firm details",
  "Mis datos personales": "My personal details",
  "Actualiza tu foto de perfil y tu nombre visible en el portal.":
    "Update your profile photo and display name in the portal.",
  "Actualiza tu foto de perfil, nombre y datos visibles en el despacho.":
    "Update your profile photo, name and practice details.",
  "Actualiza tu foto de perfil, tus datos personales, tu contraseña o gestiona tu acceso al portal.":
    "Update your profile photo, personal details, password or manage your portal access.",
  "Gestiona tu foto, datos profesionales, membrete del despacho, campos propios, festivos procesales y recordatorios.":
    "Manage your photo, professional details, firm letterhead, custom fields, court holidays and reminders.",
  "Cambiar foto": "Change photo",
  "Subir foto": "Upload photo",
  "PNG, JPG o WEBP. Tamaño máximo 2 MB.": "PNG, JPG or WEBP. Maximum size 2 MB.",
  "Colegio de Abogados": "Law Society / Bar Association",
  "Ciudad del despacho": "Firm city / town",
  "Comunidad Autónoma": "Autonomous Region",
  "Cambiar contraseña": "Change password",
  "Actualizar contraseña": "Update password",
  "Actualizando contraseña...": "Updating password...",
  "Personalización y membrete": "Customisation & letterhead",
  "Campos propios": "Custom fields",
  "Festivos y recordatorios": "Public holidays & reminders",
  "Añadir nuevo campo propio": "Add new custom field",
  "Nombre del campo": "Field name",
  "Nombre del nuevo campo": "New field name",
  "Tipo de dato": "Data type",
  "Opciones de la lista": "List options",
  "Opciones separadas por coma": "Comma-separated options",
  "Añadir campo": "Add field",
  "Añadiendo campo...": "Adding field...",
  "Sugerencias habituales": "Common suggestions",
  "Añadir festivo del partido judicial": "Add local court holiday",
  "Nombre del festivo": "Holiday name",
  "Ámbito": "Scope",
  "Local": "Local",
  "Autonómico": "Regional",
  "Nacional": "National",
  "Añadir festivo": "Add holiday",
  "Guardar comunidad": "Save region",
  "Recordatorios de plazos": "Deadline reminders",
  "Aviso diario por la mañana (hoy y mañana)": "Daily morning digest (today & tomorrow)",
  "Hora del aviso matutino": "Morning digest time",
  "Alerta de plazos vencidos sin cumplir": "Overdue uncompleted deadlines alert",
  "Aviso de plazos que vencen en 7 días": "7-day upcoming deadlines alert",
  "Guardar recordatorios": "Save reminders",

  // Estados y jurisdicciones
  "Abierto": "Open",
  "Suspendido": "Stayed",
  "Cerrado": "Closed",
  "Archivado": "Archived",
  "Completado": "Completed",
  "Civil": "Civil",
  "Mercantil": "Commercial",
  "Familia": "Family",
  "Penal": "Criminal",
  "Social": "Employment",
  "Contencioso-Administrativo": "Public / Administrative Litigation",
  "Administrativa": "Administrative",
  "Extrajudicial": "Non-contentious",

  // Asistente IA
  "Nueva conversación": "New conversation",
  "Historial": "History",
  "Enviar consulta": "Send query",
  "Escribe tu consulta...": "Write your query...",
  "Escribe tu mensaje o consulta para el despacho...":
    "Write your message or enquiry for the firm...",
};

const PATTERN_RULES: Array<{
  pattern: RegExp;
  replace: (...args: string[]) => string;
}> = [
  {
    pattern: /^Hola,\s+(.+)$/,
    replace: (_, name) => `Hello, ${name}`,
  },
  {
    pattern: /^PASO\s+(\d+)$/,
    replace: (_, n) => `STEP ${n}`,
  },
  {
    pattern: /^Pendientes de tu firma\s*\((\d+)\)$/,
    replace: (_, n) => `Awaiting your signature (${n})`,
  },
  {
    pattern: /^Firmados\s*\((\d+)\)$/,
    replace: (_, n) => `Signed (${n})`,
  },
  {
    pattern: /^Documentos\s*\((\d+)\)$/,
    replace: (_, n) => `Documents (${n})`,
  },
  {
    pattern: /^Documentos compartidos\s*\((\d+)\)$/,
    replace: (_, n) => `Shared documents (${n})`,
  },
  {
    pattern: /^Documentos para firmar\s*\((\d+)\)$/,
    replace: (_, n) => `Documents to sign (${n})`,
  },
  {
    pattern: /^Novedades de tu asunto\s*\((\d+)\)$/,
    replace: (_, n) => `Updates on your matter (${n})`,
  },
  {
    pattern: /^Citas y señalamientos\s*\((\d+)\)$/,
    replace: (_, n) => `Appointments & hearings (${n})`,
  },
  {
    pattern: /^Ver todos\s*\((\d+)\)$/,
    replace: (_, n) => `View all (${n})`,
  },
  {
    pattern: /^Campos configurados\s*\((\d+\/\d+)\)$/,
    replace: (_, ratio) => `Configured fields (${ratio})`,
  },
  {
    pattern: /^Festivos activos en\s+(\d{4})$/,
    replace: (_, year) => `Active public holidays in ${year}`,
  },
  {
    pattern: /^En\s+(\d+)\s+d$/,
    replace: (_, d) => `In ${d} d`,
  },
  {
    pattern: /^(\d+)\s+pendiente\(s\)$/,
    replace: (_, n) => `${n} pending`,
  },
  {
    pattern: /^(\d+)\s+asuntos?$/,
    replace: (_, n) => `${n} ${n === "1" ? "matter" : "matters"}`,
  },
  {
    pattern: /^(\d+)\s+asuntos?\s+total(?:es)?$/,
    replace: (_, n) => `${n} total ${n === "1" ? "matter" : "matters"}`,
  },
  {
    pattern: /^Enviado el\s+(.+)$/,
    replace: (_, date) => `Sent on ${date}`,
  },
  {
    pattern: /^Firmado el\s+(.+)$/,
    replace: (_, date) => `Signed on ${date}`,
  },
  {
    pattern: /^Fecha:\s+(.+)$/,
    replace: (_, date) => `Date: ${date}`,
  },
  {
    pattern: /^Importe:\s+(.+)$/,
    replace: (_, amount) => `Amount: ${amount}`,
  },
  {
    pattern: /^Conversación con\s+(.+)$/,
    replace: (_, firm) => `Conversation with ${firm}`,
  },
  {
    pattern: /^Pedir firma electrónica a\s+(.+)$/,
    replace: (_, name) => `Request electronic signature from ${name}`,
  },
  {
    pattern: /^Tienes\s+(\d+)\s+documentos?\s+pendientes?\s+de firmar$/,
    replace: (_, n) =>
      `You have ${n} ${n === "1" ? "document" : "documents"} awaiting signature`,
  },
];

/**
 * Traduce una cadena de interfaz del español al inglés británico (en-GB).
 * Conserva espacios iniciales/finales y el indicador " *" de campo obligatorio.
 */
export function translateTextToEnGb(raw: string): string {
  const leading = raw.match(/^\s*/)?.[0] ?? "";
  const trailing = raw.match(/\s*$/)?.[0] ?? "";
  const core = raw.trim();
  if (!core) return raw;

  // 1. Coincidencia exacta directa
  if (EXACT_PHRASES[core]) {
    return `${leading}${EXACT_PHRASES[core]}${trailing}`;
  }

  // 2. Coincidencia exacta con indicador " *" de obligatorio al final
  if (core.endsWith(" *")) {
    const base = core.slice(0, -2).trimEnd();
    if (EXACT_PHRASES[base]) {
      return `${leading}${EXACT_PHRASES[base]} *${trailing}`;
    }
  }

  // 3. Reglas paramétricas seguras
  for (const rule of PATTERN_RULES) {
    if (rule.pattern.test(core)) {
      const replaced = core.replace(rule.pattern, rule.replace);
      if (replaced !== core) {
        return `${leading}${replaced}${trailing}`;
      }
    }
  }

  return raw;
}
