# Datos y documentos ficticios de ejemplo (Lexora)

Todos los datos de esta carpeta son **100 % ficticios** (personas, empresas, NIF/CIF, autos y resoluciones inventados para evaluación técnica).

## 1. Cargar clientes, expedientes, bitácora y plazos

1. Asegúrate de tener ejecutadas en **Supabase → SQL Editor** las migraciones en orden:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_phase1_polish.sql`
   - `supabase/migrations/003_fix_rls_grants.sql`
   - `supabase/migrations/004_client_portal.sql`
   - `supabase/migrations/005_clients_complete.sql`
2. Crea o verifica tu cuenta de prueba (por ejemplo `pedro@example.com`) en Supabase Auth.
3. Ejecuta `supabase/seeds/demo_data_pedro.sql` en el SQL Editor. Esto cargará de forma idempotente:
   - **6 clientes ficticios** (particulares y empresas, con NIF/NIE/CIF válidos y distintos estados RGPD).
   - **5 expedientes** (`2026/0011` a `2026/0015`) en Civil, Social, Mercantil, Familia y Extrajudicial.
   - **12 actuaciones en bitácora** y **7 plazos/tareas** (incluyendo un vencido para probar alertas).
   - Invitación lista para el **Portal del Cliente** de *Alba Serrano Domínguez* (código visible en su ficha).
4. *(Opcional — cliente de ejemplo integral para revisar todo el módulo de Clientes)* Ejecuta `supabase/seeds/demo_client_showcase_pedro.sql`:
   - Crea a **Sofía Mendoza Salgado** (`47832195S`, particular activa, RGPD firmado, etiquetas `VIP` / `Portal activo` / `Prioritario`, 4 campos propios, invitación de portal `SOFIA-2026`, expediente civil completo con juzgado/autos/NIG/memoria IA, actuaciones, plazo y conversación multicanal con mensaje sin leer).
   - Crea también al cliente potencial **Construcciones Guadalete Sur S.L.** (`B91845230`) y contactos relacionados para probar conversión de potenciales y **Conflicto de intereses** en 3 columnas.
5. *(Opcional — lote ampliado)* Si quieres poblar la cuenta con volumen realista para probar filtros, buscador y calendario, ejecuta a continuación `supabase/seeds/demo_extra_15_pedro.sql`:
   - Añade **15 clientes adicionales** (6 DNI, 2 NIE y 7 CIF con dígito de control oficial válido).
   - Añade **15 expedientes adicionales** cubriendo las **8 jurisdicciones** (*Civil, Mercantil, Familia, Penal, Social, Contencioso, Vía administrativa y Extrajudicial*) con numeración correlativa automática sin colisiones.
   - Añade **15 plazos y tareas** repartidos entre el mes actual y el siguiente.

## 2. Subir los 4 PDFs ficticios de demostración

En `supabase/seeds/documentos-ficticios/` tienes 4 PDFs generados con texto real indexable y contenido jurídico listo para probar el visor, `Ctrl+K` y **Análisis IA**:

1. `01-Decreto-Admision-Desahucio-2026-0011.pdf`
   - Subir como **Resolución** → Expediente `2026/0011` (*Inmobiliaria Triana Norte S.L.*).
2. `02-Carta-Despido-Disciplinario-2026-0012.pdf`
   - Subir como **Prueba** → Expediente `2026/0012` (*Martín Herrera Campos*).
3. `03-Contrato-Suministro-Industrial-2026-0013.pdf`
   - Subir como **Contrato** → Expediente `2026/0013` (*Talleres Guadalquivir S.L.*).
4. `04-Acuerdo-Transaccional-Humedades-2026-0015.pdf`
   - Subir como **Acuerdo / Otro** → Expediente `2026/0015` (*Alba Serrano Domínguez*, ideal para marcar **«Compartir en el portal del cliente»** y comprobarlo desde `/portal`).

> Si quieres regenerar estos PDFs en cualquier momento: `node scripts/generate-demo-pdfs.mjs`.
