-- =============================================================================
-- Lexora — Lote adicional de 15 clientes + 15 expedientes para pedro@example.com
-- 100 % FICTICIOS (DNI, NIE y CIF con dígito/letra de control oficial válido).
-- Ejecutar en Supabase → SQL Editor → Run.
-- Idempotente y seguro: no duplica clientes por NIF ni colisiona con referencias
-- de expedientes ya creadas manualmente en el usuario.
-- =============================================================================

do $$
declare
  v_user_id uuid;
  v_next_num int;

  c_01 uuid; c_02 uuid; c_03 uuid; c_04 uuid; c_05 uuid;
  c_06 uuid; c_07 uuid; c_08 uuid; c_09 uuid; c_10 uuid;
  c_11 uuid; c_12 uuid; c_13 uuid; c_14 uuid; c_15 uuid;

  m_01 uuid; m_02 uuid; m_03 uuid; m_04 uuid; m_05 uuid;
  m_06 uuid; m_07 uuid; m_08 uuid; m_09 uuid; m_10 uuid;
  m_11 uuid; m_12 uuid; m_13 uuid; m_14 uuid; m_15 uuid;
begin
  -- 1. Localizar usuario pedro@example.com
  select id into v_user_id
  from auth.users
  where lower(email) = 'pedro@example.com'
  limit 1;

  if v_user_id is null then
    raise exception 'No se encontró pedro@example.com en auth.users.';
  end if;

  -- Calcular siguiente número correlativo 2026/NNNN libre (mínimo 16)
  select greatest(
    coalesce(
      max(
        nullif(regexp_replace(substring(reference_number from 6), '[^0-9]', '', 'g'), '')::int
      ),
      15
    ) + 1,
    16
  )
  into v_next_num
  from public.matters
  where user_id = v_user_id
    and reference_number like '2026/%';

  -- ===========================================================================
  -- 2. 15 NUEVOS CLIENTES FICTICIOS (6 DNI + 2 NIE + 7 CIF oficiales válidos)
  -- ===========================================================================

  -- 01. Alejandro Morales Vega (DNI 45821309L)
  select id into c_01 from public.clients where user_id = v_user_id and upper(tax_id) = '45821309L' limit 1;
  if c_01 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Alejandro Morales Vega', 'individual', '45821309L', 'alejandro.morales.demo@example.com', '617 482 109', 'Av. de la Buhaira 19, 4ºC', 'Sevilla', 'active', true, 'Propietario de vivienda afectada por defectos constructivos.', now() - interval '44 days')
    returning id into c_01;
  end if;

  -- 02. Beatriz Cárdenas Soto (DNI 52619043B)
  select id into c_02 from public.clients where user_id = v_user_id and upper(tax_id) = '52619043B' limit 1;
  if c_02 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Beatriz Cárdenas Soto', 'individual', '52619043B', 'beatriz.cardenas.demo@example.com', '628 930 415', 'C/ Ancha 14, 2ºA', 'Cádiz', 'active', true, 'Reclamación bancaria por cláusulas abusivas y gastos hipotecarios.', now() - interval '39 days')
    returning id into c_02;
  end if;

  -- 03. Sergio Domínguez Lara (DNI 31740825C)
  select id into c_03 from public.clients where user_id = v_user_id and upper(tax_id) = '31740825C' limit 1;
  if c_03 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Sergio Domínguez Lara', 'individual', '31740825C', 'sergio.dominguez.demo@example.com', '655 104 892', 'Paseo de la Ría 8, 1ºB', 'Huelva', 'active', false, 'Pendiente de devolver firmado el documento RGPD por correo.', now() - interval '27 days')
    returning id into c_03;
  end if;

  -- 04. Natalia Fuentes Garrido (DNI 29483610W)
  select id into c_04 from public.clients where user_id = v_user_id and upper(tax_id) = '29483610W' limit 1;
  if c_04 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Natalia Fuentes Garrido', 'individual', '29483610W', 'natalia.fuentes.demo@example.com', '634 712 508', 'C/ Recogidas 31, 5ºD', 'Granada', 'active', true, 'Funcionaria interina; recurso contencioso en materia de personal.', now() - interval '22 days')
    returning id into c_04;
  end if;

  -- 05. Raúl Cabrera Montero (DNI 74195208Z)
  select id into c_05 from public.clients where user_id = v_user_id and upper(tax_id) = '74195208Z' limit 1;
  if c_05 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Raúl Cabrera Montero', 'individual', '74195208Z', 'raul.cabrera.demo@example.com', '661 849 320', 'C/ Larga 52, 2º', 'Jerez de la Frontera', 'potential', false, 'Solicitó presupuesto para reclamación de accidente de tráfico.', now() - interval '6 days')
    returning id into c_05;
  end if;

  -- 06. Carmen Hidalgo Núñez (DNI 48306194F)
  select id into c_06 from public.clients where user_id = v_user_id and upper(tax_id) = '48306194F' limit 1;
  if c_06 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Carmen Hidalgo Núñez', 'individual', '48306194F', 'carmen.hidalgo.demo@example.com', '678 302 941', 'Av. del Gran Capitán 23', 'Córdoba', 'inactive', true, 'Expediente de divorcio mutuo acuerdo ya concluido y archivado.', now() - interval '75 days')
    returning id into c_06;
  end if;

  -- 07. Marco Rossi Bellini (NIE X4182930N)
  select id into c_07 from public.clients where user_id = v_user_id and upper(tax_id) = 'X4182930N' limit 1;
  if c_07 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Marco Rossi Bellini', 'individual', 'X4182930N', 'marco.rossi.demo@example.com', '692 415 780', 'Av. Ricardo Soriano 40, Ático', 'Marbella', 'active', true, 'Inversor residente; compraventa y resolución de arras penitenciales.', now() - interval '19 days')
    returning id into c_07;
  end if;

  -- 08. Claire Moreau Laurent (NIE Y2750418T)
  select id into c_08 from public.clients where user_id = v_user_id and upper(tax_id) = 'Y2750418T' limit 1;
  if c_08 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Claire Moreau Laurent', 'individual', 'Y2750418T', 'claire.moreau.demo@example.com', '645 928 134', 'C/ Mateos Gago 17, 2º', 'Sevilla', 'active', false, 'Recurso administrativo contra sanción municipal turística.', now() - interval '14 days')
    returning id into c_08;
  end if;

  -- 09. Bodegas Sierra Morena S.L. (CIF B29410636)
  select id into c_09 from public.clients where user_id = v_user_id and upper(tax_id) = 'B29410636' limit 1;
  if c_09 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Bodegas Sierra Morena S.L.', 'company', 'B29410636', 'juridico.sierramorena@example.com', '957 650 318', 'Ctra. de Aguilar km 4', 'Montilla', 'active', true, 'Igualas mercantiles y reclamación de facturas a distribuidores.', now() - interval '50 days')
    returning id into c_09;
  end if;

  -- 10. Clínica Dental Los Remedios S.L. (CIF B41735200)
  select id into c_10 from public.clients where user_id = v_user_id and upper(tax_id) = 'B41735200' limit 1;
  if c_10 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Clínica Dental Los Remedios S.L.', 'company', 'B41735200', 'gerencia.dentalremedios@example.com', '954 278 490', 'C/ República Argentina 28, Bajo', 'Sevilla', 'active', true, 'Defensa laboral y revisión de contratos de proveedores sanitarios.', now() - interval '33 days')
    returning id into c_10;
  end if;

  -- 11. Ingeniería Solar Andaluza S.A. (CIF A28541092)
  select id into c_11 from public.clients where user_id = v_user_id and upper(tax_id) = 'A28541092' limit 1;
  if c_11 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Ingeniería Solar Andaluza S.A.', 'company', 'A28541092', 'legal.solarandaluza@example.com', '955 684 210', 'Parque Empresarial Cabeza Hermosa, Parcela 9', 'Alcalá de Guadaíra', 'active', true, 'Litigación contencioso-administrativa y licencias energéticas.', now() - interval '41 days')
    returning id into c_11;
  end if;

  -- 12. Comunidad de Propietarios Edificio Torneo 24 (CIF H41608324)
  select id into c_12 from public.clients where user_id = v_user_id and upper(tax_id) = 'H41608324' limit 1;
  if c_12 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Comunidad de Propietarios Edificio Torneo 24', 'company', 'H41608324', 'admin.torneo24@example.com', '954 901 622', 'C/ Torneo 24', 'Sevilla', 'active', true, 'Presidente actual: D. Fernando Ruiz. Reclamaciones LPH de morosos.', now() - interval '29 days')
    returning id into c_12;
  end if;

  -- 13. Transportes Frigoríficos Genil S.L. (CIF B14820575)
  select id into c_13 from public.clients where user_id = v_user_id and upper(tax_id) = 'B14820575' limit 1;
  if c_13 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Transportes Frigoríficos Genil S.L.', 'company', 'B14820575', 'trafico.frigogenil@example.com', '955 903 114', 'Pol. Ind. El Limón, Calle B, Nave 7', 'Écija', 'active', false, 'Siniestros de mercancía refrigerada y sanciones de transporte.', now() - interval '16 days')
    returning id into c_13;
  end if;

  -- 14. Cooperativa Olivarera San Marcos S.C.A. (CIF F41309261)
  select id into c_14 from public.clients where user_id = v_user_id and upper(tax_id) = 'F41309261' limit 1;
  if c_14 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Cooperativa Olivarera San Marcos S.C.A.', 'company', 'F41309261', 'consejo.sanmarcos@example.com', '954 812 705', 'Ctra. de Estepa s/n', 'Osuna', 'potential', true, 'Estudio previo de impugnación de liquidación de subvención agraria.', now() - interval '8 days')
    returning id into c_14;
  end if;

  -- 15. Arquitectura y Rehabilitación Giralda S.L. (CIF B21504832)
  select id into c_15 from public.clients where user_id = v_user_id and upper(tax_id) = 'B21504832' limit 1;
  if c_15 is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (v_user_id, 'Arquitectura y Rehabilitación Giralda S.L.', 'company', 'B21504832', 'estudio.rehabgiralda@example.com', '954 226 390', 'C/ Albareda 11, 1º', 'Sevilla', 'active', true, 'Reclamaciones de certificaciones de obra y responsabilidad decenal.', now() - interval '21 days')
    returning id into c_15;
  end if;

  -- ===========================================================================
  -- 3. 15 NUEVOS EXPEDIENTES FICTICIOS (cubriendo las 8 jurisdicciones)
  -- ===========================================================================

  -- Exp 01 (Civil - LOE vicios constructivos)
  select id into m_01 from public.matters where user_id = v_user_id and title = 'Reclamación por defectos constructivos LOE en vivienda unifamiliar' limit 1;
  if m_01 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_01, '2026/' || lpad(v_next_num::text, 4, '0'), 'Reclamación por defectos constructivos LOE en vivienda unifamiliar', 'civil', 'en_tramite', 'Juzgado de Primera Instancia nº 11 de Sevilla', '624/2026', '4109142120260006241', 'Construcciones Nuevos Horizontes S.A.', 'D. Álvaro Serrano Gil', 'Dña. Carmen Ortiz Luna', 'Audiencia previa', 'Grietas estructurales en forjado y filtraciones en cubierta. Dictamen pericial cuantifica reparación en 27.600 €.', now() - interval '2 days')
    returning id into m_01;
    v_next_num := v_next_num + 1;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_01, 'escrito', 'Demanda de juicio ordinario por responsabilidad LOE', 'Presentada con informe pericial de arquitecto superior y presupuesto de subsanación.', now() - interval '21 days'),
      (v_user_id, m_01, 'notificacion', 'Señalamiento de audiencia previa', 'Citadas las partes para fijación de hechos controvertidos y proposición de prueba.', now() - interval '2 days');
  end if;

  -- Exp 02 (Civil - Nulidad cláusula gastos hipotecarios)
  select id into m_02 from public.matters where user_id = v_user_id and title = 'Nulidad de cláusula de gastos hipotecarios y comisión de apertura' limit 1;
  if m_02 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_02, '2026/' || lpad(v_next_num::text, 4, '0'), 'Nulidad de cláusula de gastos hipotecarios y comisión de apertura', 'civil', 'en_tramite', 'Juzgado de Primera Instancia nº 2bis de Cádiz', '918/2026', '1101242120260009184', 'Banco Atlántico Hipotecario S.A.', 'Dña. Elena Marín Soto', 'D. Jorge Valdés Ríos', 'Pendiente de sentencia', 'Reclamación de 2.480 € de notaría, gestoría, registro y tasación más intereses legales.', now() - interval '4 days')
    returning id into m_02;
    v_next_num := v_next_num + 1;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_02, 'actuacion', 'Audiencia previa sin necesidad de vista', 'Prueba únicamente documental; autos conclusos para sentencia conforme al art. 429.8 LEC.', now() - interval '4 days');
  end if;

  -- Exp 03 (Penal - Delito leve lesiones tráfico / alcoholemia)
  select id into m_03 from public.matters where user_id = v_user_id and title = 'Acusación particular por lesiones imprudentes en siniestro vial' limit 1;
  if m_03 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_03, '2026/' || lpad(v_next_num::text, 4, '0'), 'Acusación particular por lesiones imprudentes en siniestro vial', 'penal', 'en_tramite', 'Juzgado de Instrucción nº 3 de Huelva', '341/2026', '2104143220260003417', 'Aseguradora Ibérica Directa S.A.', 'D. Manuel Cobo Raya', 'Dña. Lucía Rivas Mora', 'Diligencias previas', 'Alcance trasero con resultado de cervicalgia y 64 días de perjuicio moderado. Pendiente informe médico forense definitivo.', now() - interval '1 day')
    returning id into m_03;
    v_next_num := v_next_num + 1;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_03, 'escrito', 'Personación como acusación particular y aportación de partes médicos', 'Solicitado reconocimiento por el Médico Forense adscrito al juzgado.', now() - interval '11 days');
  end if;

  -- Exp 04 (Contencioso-administrativo - Función pública)
  select id into m_04 from public.matters where user_id = v_user_id and title = 'Recurso contencioso sobre reconocimiento de trienios y carrera profesional' limit 1;
  if m_04 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_04, '2026/' || lpad(v_next_num::text, 4, '0'), 'Recurso contencioso sobre reconocimiento de trienios y carrera profesional', 'contencioso', 'en_tramite', 'Juzgado de lo Contencioso-Administrativo nº 2 de Granada', '275/2026', '1808745320260002753', 'Consejería de Administración Pública', 'Gabinete Jurídico Autonómico', '', 'Procedimiento abreviado', 'Desestimación presunta por silencio administrativo de solicitud de abono retroactivo de últimos 4 años.', now() - interval '5 days')
    returning id into m_04;
    v_next_num := v_next_num + 1;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_04, 'notificacion', 'Requerimiento de expediente administrativo a la Administración', 'Admitido recurso por procedimiento abreviado (art. 78 LJCA).', now() - interval '5 days');
  end if;

  -- Exp 05 (Extrajudicial - Reclamación previa aseguradora art. 7 LRCSCVM)
  select id into m_05 from public.matters where user_id = v_user_id and title = 'Reclamación previa extrajudicial de indemnización conforme a Baremo' limit 1;
  if m_05 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_05, '2026/' || lpad(v_next_num::text, 4, '0'), 'Reclamación previa extrajudicial de indemnización conforme a Baremo', 'extrajudicial', 'abierto', '', '', '', 'Seguros Hispania Mutual', '', '', 'Espera de oferta motivada (3 meses)', 'Reclamación fehaciente del art. 7 LRCSCVM previa a la vía judicial.', now() - interval '3 days')
    returning id into m_05;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 06 (Familia - Divorcio mutuo acuerdo archivado)
  select id into m_06 from public.matters where user_id = v_user_id and title = 'Divorcio de mutuo acuerdo y liquidación de sociedad de gananciales' limit 1;
  if m_06 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_06, '2026/' || lpad(v_next_num::text, 4, '0'), 'Divorcio de mutuo acuerdo y liquidación de sociedad de gananciales', 'familia', 'archivado', 'Juzgado de Primera Instancia nº 5 de Córdoba', '104/2026', '1402142120260001046', 'D. Tomás Velasco Rubio', 'Misma dirección letrada', 'D. Antonio Salas Gil', 'Sentencia firme inscrita', 'Convenio ratificado por ambos cónyuges e inscrito en el Registro Civil.', now() - interval '45 days')
    returning id into m_06;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 07 (Civil - Resolución contrato de arras penitenciales)
  select id into m_07 from public.matters where user_id = v_user_id and title = 'Resolución de contrato de arras penitenciales y devolución duplicada' limit 1;
  if m_07 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_07, '2026/' || lpad(v_next_num::text, 4, '0'), 'Resolución de contrato de arras penitenciales y devolución duplicada', 'civil', 'abierto', 'Juzgado de Primera Instancia nº 4 de Marbella', '489/2026', '2906942120260004892', 'Promociones Costa Blanca Golf S.L.', 'D. Enrique Pardo León', 'Dña. Marta Soler Gil', 'Emplazamiento demandada', 'Incumplimiento del plazo de otorgamiento de escritura pública por cargas registrales no canceladas (art. 1454 CC). Cuantía: 60.000 €.', now() - interval '2 days')
    returning id into m_07;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 08 (Administrativa - Recurso de reposición sanción vivienda turística)
  select id into m_08 from public.matters where user_id = v_user_id and title = 'Alegaciones y recurso de reposición frente a expediente sancionador VFT' limit 1;
  if m_08 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_08, '2026/' || lpad(v_next_num::text, 4, '0'), 'Alegaciones y recurso de reposición frente a expediente sancionador VFT', 'administrativa', 'en_tramite', 'Delegación Territorial de Turismo de Sevilla', 'SAN-2026/1184', '', 'Delegación Territorial de Turismo', '', '', 'Propuesta de resolución', 'Acreditada inscripción previa en el Registro de Turismo de Andalucía y comunicación de cambio de titularidad.', now() - interval '3 days')
    returning id into m_08;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 09 (Mercantil - Proceso monitorio facturas impagadas)
  select id into m_09 from public.matters where user_id = v_user_id and title = 'Proceso monitorio por facturas impagadas de suministro vinícola' limit 1;
  if m_09 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_09, '2026/' || lpad(v_next_num::text, 4, '0'), 'Proceso monitorio por facturas impagadas de suministro vinícola', 'mercantil', 'en_tramite', 'Juzgado de Primera Instancia e Instrucción nº 1 de Montilla', '192/2026', '1404241120260001925', 'Selección Gourmet Levante S.L.', 'D. Víctor Sanz Alarcón', 'D. Antonio Salas Gil', 'Requerimiento de pago (20 días)', 'Reclamación de 19.340 € correspondientes a 4 albaranes firmados y facturas vencidas.', now() - interval '1 day')
    returning id into m_09;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 10 (Social - Defensa empresarial en reclamación de cantidad)
  select id into m_10 from public.matters where user_id = v_user_id and title = 'Defensa en demanda laboral de reclamación salarial y diferencias de convenio' limit 1;
  if m_10 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_10, '2026/' || lpad(v_next_num::text, 4, '0'), 'Defensa en demanda laboral de reclamación salarial y diferencias de convenio', 'social', 'en_tramite', 'Juzgado de lo Social nº 7 de Sevilla', '530/2026', '4109144420260005308', 'Dña. Lorena Gilabert Pérez', 'D. Miguel Ángel Torres Cid', '', 'Conciliación judicial y juicio', 'Excepción de prescripción parcial del art. 59.1 ET respecto de cantidades anteriores a un año.', now() - interval '4 days')
    returning id into m_10;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 11 (Contencioso-administrativo - Licencia planta fotovoltaica)
  select id into m_11 from public.matters where user_id = v_user_id and title = 'Recurso contencioso contra denegación de licencia de obra fotovoltaica' limit 1;
  if m_11 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_11, '2026/' || lpad(v_next_num::text, 4, '0'), 'Recurso contencioso contra denegación de licencia de obra fotovoltaica', 'contencioso', 'en_tramite', 'Juzgado de lo Contencioso-Administrativo nº 4 de Sevilla', '312/2026', '4109145320260003126', 'Ayuntamiento de Carmona', 'Servicios Jurídicos Municipales', 'Dña. Carmen Ortiz Luna', 'Formalización de demanda', 'Recibido expediente administrativo; plazo de 20 días hábiles para formalizar demanda (art. 52.1 LJCA).', now() - interval '1 day')
    returning id into m_11;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 12 (Civil - Monitorio LPH cuotas de comunidad)
  select id into m_12 from public.matters where user_id = v_user_id and title = 'Reclamación monitoria de cuotas comunitarias vencidas (art. 21 LPH)' limit 1;
  if m_12 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_12, '2026/' || lpad(v_next_num::text, 4, '0'), 'Reclamación monitoria de cuotas comunitarias vencidas (art. 21 LPH)', 'civil', 'en_tramite', 'Juzgado de Primera Instancia nº 9 de Sevilla', '740/2026', '4109142120260007403', 'Inversiones Locales Sur S.L.', '', 'Dña. Carmen Ortiz Luna', 'Ejecución de decreto', 'Certificación de deuda aprobada en Junta por importe de 4.860 € y notificada en tablón.', now() - interval '6 days')
    returning id into m_12;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 13 (Mercantil - Siniestro transporte CMR / LCTTM)
  select id into m_13 from public.matters where user_id = v_user_id and title = 'Reclamación a aseguradora por avería de mercancía refrigerada en tránsito' limit 1;
  if m_13 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_13, '2026/' || lpad(v_next_num::text, 4, '0'), 'Reclamación a aseguradora por avería de mercancía refrigerada en tránsito', 'mercantil', 'suspendido', 'Juzgado de lo Mercantil nº 2 de Sevilla', '238/2026', '4109147120260002381', 'Cobertura Logística Europea S.A.', 'D. Pablo Giménez Vera', 'D. Antonio Salas Gil', 'Negociación transaccional (60 días)', 'Rotura accidental de compresor frigorífico cubierta en póliza de mercancías. Negociando quita del 10 % para pago inmediato.', now() - interval '7 days')
    returning id into m_13;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 14 (Administrativa - Reintegro parcial subvención agraria)
  select id into m_14 from public.matters where user_id = v_user_id and title = 'Recurso de alzada contra acuerdo de reintegro parcial de ayuda agroambiental' limit 1;
  if m_14 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_14, '2026/' || lpad(v_next_num::text, 4, '0'), 'Recurso de alzada contra acuerdo de reintegro parcial de ayuda agroambiental', 'administrativa', 'abierto', 'Consejería de Agricultura, Pesca, Agua y Desarrollo Rural', 'EXP-AGR-2026/0492', '', 'Dirección General de Ayudas Directas', '', '', 'Preparación de recurso de alzada (1 mes)', 'Notificada resolución el pasado lunes; plazo de un mes conforme a los arts. 121 y 122 LPACAP.', now() - interval '2 days')
    returning id into m_14;
    v_next_num := v_next_num + 1;
  end if;

  -- Exp 15 (Penal / Mercantil societario - Querella apropiación indebida)
  select id into m_15 from public.matters where user_id = v_user_id and title = 'Reclamación de certificación final de obra y retenciones de garantía' limit 1;
  if m_15 is null then
    insert into public.matters (user_id, client_id, reference_number, title, jurisdiction, status, court, case_number, nig, opposing_party, opposing_counsel, procurator, procedural_phase, description, updated_at)
    values (v_user_id, c_15, '2026/' || lpad(v_next_num::text, 4, '0'), 'Reclamación de certificación final de obra y retenciones de garantía', 'civil', 'cerrado', 'Juzgado de Primera Instancia nº 14 de Sevilla', '88/2026', '4109142120260000884', 'Residencial Parque María Luisa S.L.', 'Dña. Teresa Blanco Román', 'D. Antonio Salas Gil', 'Cobro íntegro en cuenta de consignaciones', 'Abonado principal de 31.200 € tras decreto de adjudicación y mandamiento de pago.', now() - interval '15 days')
    returning id into m_15;
  end if;

  -- ===========================================================================
  -- 4. PLAZOS PROCESALES Y TAREAS PARA EL CALENDARIO (15 nuevos hitos)
  -- ===========================================================================
  if not exists (
    select 1 from public.deadlines
    where user_id = v_user_id and title = 'Formalizar demanda contencioso-administrativa (art. 52 LJCA)'
  ) then
    insert into public.deadlines (
      user_id, matter_id, title, item_type, due_date, grace_date,
      jurisdiction, calculation_basis, priority, status, notes
    ) values
      (v_user_id, m_11, 'Formalizar demanda contencioso-administrativa (art. 52 LJCA)', 'plazo', current_date + 3, current_date + 4, 'contencioso', '20 días hábiles desde entrega del expediente administrativo. Día de gracia hasta las 15:00 h (art. 135.5 LEC).', 'urgente', 'pendiente', 'Adjuntar dictamen técnico de conexión a red eléctrica.'),
      (v_user_id, m_01, 'Aportar nota de prueba y minuta de interrogatorio en Audiencia Previa', 'plazo', current_date + 5, current_date + 6, 'civil', 'Preparación previa art. 429 LEC con día de gracia documental.', 'alta', 'pendiente', 'Confirmar asistencia de perito arquitecto.'),
      (v_user_id, m_03, 'Solicitar copia del informe definitivo de sanidad forense', 'tarea', current_date + 1, null, 'penal', '', 'alta', 'pendiente', 'Llamar a secretaría del Juzgado de Instrucción nº 3 de Huelva.'),
      (v_user_id, m_08, 'Presentar escrito de alegaciones a propuesta sancionadora VFT', 'plazo', current_date + 8, null, 'administrativa', '10 días hábiles en vía administrativa (art. 82.2 LPACAP, sin día de gracia procesal art. 135.5 LEC).', 'alta', 'pendiente', 'Presentar por Registro Electrónico General con certificado digital.'),
      (v_user_id, m_09, 'Comprobar si el deudor se opuso o pagó en el monitorio', 'tarea', current_date + 10, null, 'mercantil', '', 'media', 'pendiente', 'Si no hay oposición, instar despacho de ejecución.'),
      (v_user_id, m_14, 'Interponer recurso de alzada ante la Consejería de Agricultura', 'plazo', current_date + 12, null, 'administrativa', 'Plazo de 1 mes de fecha a fecha (art. 30.4 y 122.1 LPACAP).', 'urgente', 'pendiente', 'Revisar anexos cartográficos SIGPAC con el consejo rector.'),
      (v_user_id, m_07, 'Verificar emplazamiento positivo de Promociones Costa Blanca Golf', 'tarea', current_date + 16, null, 'civil', '', 'media', 'pendiente', 'Consultar bandeja de notificaciones LexNET con procuradora de Marbella.'),
      (v_user_id, m_10, 'Aportar recibos salariales e histórico de cotización (ramo de prueba)', 'plazo', current_date + 18, current_date + 19, 'social', 'Aportación anticipada de prueba documental voluminosa (art. 82.4 LRJS).', 'alta', 'pendiente', 'Solicitar fichero firmado a la asesoría laboral de la clínica.'),
      (v_user_id, m_04, 'Revisión del expediente administrativo remitido por la Consejería', 'tarea', current_date + 22, null, 'contencioso', '', 'media', 'pendiente', 'Comprobar hojas de servicios previos.'),
      (v_user_id, m_12, 'Presentar demanda ejecutiva tras decreto de archivo de monitorio LPH', 'plazo', current_date + 25, current_date + 26, 'civil', 'Cumplido plazo de espera del art. 548 LEC.', 'alta', 'pendiente', 'Solicitar averiguación patrimonial integral a través del Punto Neutro Judicial.'),
      (v_user_id, m_13, 'Vencimiento suspensión de 60 días por negociación con aseguradora', 'plazo', current_date + 31, current_date + 32, 'mercantil', 'Cómputo art. 19.4 LEC; solicitar reanudación si no se ha firmado acuerdo.', 'media', 'pendiente', 'Contactar antes con D. Pablo Giménez Vera.'),
      (v_user_id, m_05, 'Seguimiento de oferta motivada de Seguros Hispania Mutual', 'tarea', current_date + 36, null, 'extrajudicial', '', 'baja', 'pendiente', 'Comprobar acuse de recibo del burofax.'),
      (v_user_id, m_02, 'Comprobar notificación de sentencia de gastos hipotecarios', 'tarea', current_date + 42, null, 'civil', '', 'baja', 'pendiente', 'Informar a Beatriz Cárdenas en cuanto se notifique.'),
      (v_user_id, m_03, 'Recabar firma de consentimiento RGPD de Sergio Domínguez', 'tarea', current_date - 3, null, 'penal', '', 'alta', 'pendiente', 'Recordatorio pendiente vencido.'),
      (v_user_id, m_15, 'Transferir principal cobrado y emitir factura final al cliente', 'tarea', current_date - 10, null, 'civil', '', 'media', 'completado', 'Transferencia realizada y expediente cerrado.');

    update public.deadlines
    set completed_at = now() - interval '10 days'
    where user_id = v_user_id and status = 'completado' and completed_at is null;
  end if;

  raise notice '[OK] 15 nuevos clientes, 15 nuevos expedientes y 15 plazos/tareas cargados para pedro@example.com.';
end;
$$;
