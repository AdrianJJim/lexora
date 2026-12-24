-- =============================================================================
-- Lexora — Datos ficticios de ejemplo para pedro@example.com
-- 100% FICTICIOS (ninguna persona ni empresa real).
-- Ejecutar en Supabase → SQL Editor → Run.
-- Idempotente: si ya existen estos registros de ejemplo, no los duplica.
-- =============================================================================

do $$
declare
  v_user_id uuid;
  c_alba uuid;
  c_talleres uuid;
  c_martin uuid;
  c_triana uuid;
  c_lucia uuid;
  c_aljarafe uuid;
  m_11 uuid;
  m_12 uuid;
  m_13 uuid;
  m_14 uuid;
  m_15 uuid;
begin
  -- 1. Localizar al usuario pedro@example.com
  select id into v_user_id
  from auth.users
  where lower(email) = 'pedro@example.com'
  limit 1;

  if v_user_id is null then
    raise exception 'No se encontró el usuario pedro@example.com en auth.users. Verifica el correo exacto en Authentication → Users.';
  end if;

  -- Asegurar que su correo está confirmado y su perfil tiene datos limpios
  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now())
  where id = v_user_id;

  insert into public.profiles (id, first_name, last_name, full_name, firm_name, bar_number)
  values (v_user_id, 'Pedro', 'Navarro', 'Pedro Navarro', 'Navarro & Asociados', 'ICASEV-4821')
  on conflict (id) do update
    set
      firm_name = case when public.profiles.firm_name in ('', 'Despacho Jurídico') then excluded.firm_name else public.profiles.firm_name end;

  -- ===========================================================================
  -- 2. CLIENTES FICTICIOS (6)
  -- ===========================================================================
  select id into c_alba from public.clients where user_id = v_user_id and full_name = 'Alba Serrano Domínguez' limit 1;
  if c_alba is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (
      v_user_id, 'Alba Serrano Domínguez', 'individual', '28945112A',
      'alba.serrano.demo@example.com', '612 340 891', 'C/ Asunción 42, 3ºB', 'Sevilla',
      'active', true, 'Prefiere contacto por correo electrónico por las tardes.', now() - interval '25 days'
    ) returning id into c_alba;
  end if;

  select id into c_talleres from public.clients where user_id = v_user_id and full_name = 'Talleres Guadalquivir S.L.' limit 1;
  if c_talleres is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (
      v_user_id, 'Talleres Guadalquivir S.L.', 'company', 'B41982307',
      'administracion.guadalquivir@example.com', '954 710 225', 'Pol. Ind. La Isla, Nave 14', 'Dos Hermanas',
      'active', true, 'Persona de contacto: Javier Morales (gerente).', now() - interval '18 days'
    ) returning id into c_talleres;
  end if;

  select id into c_martin from public.clients where user_id = v_user_id and full_name = 'Martín Herrera Campos' limit 1;
  if c_martin is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (
      v_user_id, 'Martín Herrera Campos', 'individual', '75410988Z',
      'martin.herrera.demo@example.com', '644 519 023', 'Av. de Andalucía 18, 1ºA', 'Málaga',
      'active', false, 'Pendiente de firmar hoja de encargo y consentimiento RGPD en la próxima reunión.', now() - interval '10 days'
    ) returning id into c_martin;
  end if;

  select id into c_triana from public.clients where user_id = v_user_id and full_name = 'Inmobiliaria Triana Norte S.L.' limit 1;
  if c_triana is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (
      v_user_id, 'Inmobiliaria Triana Norte S.L.', 'company', 'B90114588',
      'legal.triananorte@example.com', '954 338 110', 'C/ San Jacinto 74, Local 2', 'Sevilla',
      'active', true, 'Gestiona 14 locales comerciales en alquiler. Facturación mensual.', now() - interval '32 days'
    ) returning id into c_triana;
  end if;

  select id into c_lucia from public.clients where user_id = v_user_id and full_name = 'Lucía Benítez Paredes' limit 1;
  if c_lucia is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (
      v_user_id, 'Lucía Benítez Paredes', 'individual', '30918442W',
      'lucia.benitez.demo@example.com', '689 201 447', 'C/ Cruz Conde 9', 'Córdoba',
      'potential', false, 'Primera consulta sobre herencia sin testamento. Presupuesto enviado.', now() - interval '3 days'
    ) returning id into c_lucia;
  end if;

  select id into c_aljarafe from public.clients where user_id = v_user_id and full_name = 'Distribuciones Aljarafe S.A.' limit 1;
  if c_aljarafe is null then
    insert into public.clients (user_id, full_name, client_type, tax_id, email, phone, address, city, status, rgpd_consent, notes, created_at)
    values (
      v_user_id, 'Distribuciones Aljarafe S.A.', 'company', 'A41009879',
      'contabilidad.aljarafe@example.com', '955 601 840', 'Av. de los Descubrimientos 5', 'Mairena del Aljarafe',
      'inactive', true, 'Asunto finalizado en 2025. Mantener en archivo histórico.', now() - interval '60 days'
    ) returning id into c_aljarafe;
  end if;

  -- ===========================================================================
  -- 3. EXPEDIENTES FICTICIOS (5)
  -- ===========================================================================
  select id into m_11 from public.matters where user_id = v_user_id and reference_number = '2026/0011' limit 1;
  if m_11 is null then
    insert into public.matters (
      user_id, client_id, reference_number, title, jurisdiction, status,
      court, case_number, nig, opposing_party, opposing_counsel, procurator,
      procedural_phase, description, updated_at
    ) values (
      v_user_id, c_triana, '2026/0011',
      'Desahucio y reclamación de rentas — Local C/ Betis',
      'civil', 'en_tramite',
      'Juzgado de Primera Instancia nº 6 de Sevilla', '418/2026', '4109142120260004182',
      'Hostelería Sol del Sur S.L.', 'D. Roberto Castillo Vega', 'Dña. Carmen Ortiz Luna',
      'Audiencia previa',
      'Impago de 5 mensualidades de renta y suministros del local comercial sito en C/ Betis. Cuantía acumulada de 14.750 € más costas.',
      now() - interval '1 day'
    ) returning id into m_11;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_11, 'escrito', 'Presentación de demanda de juicio verbal de desahucio', 'Presentada vía LexNET junto con contrato de arrendamiento, cuadro de rentas impagadas y burofax previo sin respuesta.', now() - interval '28 days'),
      (v_user_id, m_11, 'notificacion', 'Decreto de admisión a trámite', 'El juzgado admite la demanda y da traslado de 10 días hábiles a la parte demandada para oponerse o enervar.', now() - interval '14 days'),
      (v_user_id, m_11, 'llamada', 'Llamada con Inmobiliaria Triana Norte', 'Confirmado que la arrendataria no ha consignado rentas. Preparar proposición de prueba documental para la vista.', now() - interval '1 day');
  end if;

  select id into m_12 from public.matters where user_id = v_user_id and reference_number = '2026/0012' limit 1;
  if m_12 is null then
    insert into public.matters (
      user_id, client_id, reference_number, title, jurisdiction, status,
      court, case_number, nig, opposing_party, opposing_counsel, procurator,
      procedural_phase, description, updated_at
    ) values (
      v_user_id, c_martin, '2026/0012',
      'Impugnación de despido disciplinario y salarios de tramitación',
      'social', 'en_tramite',
      'Juzgado de lo Social nº 3 de Sevilla', '209/2026', '4109144420260002095',
      'Logística Costa del Sol S.A.', 'Dña. Sofía Méndez Prieto', '',
      'Señalamiento de juicio',
      'Despido disciplinario alegando bajo rendimiento sin expediente previo ni prueba objetiva. Se solicita improcedencia e indemnización de 33 días/año.',
      now() - interval '2 days'
    ) returning id into m_12;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_12, 'actuacion', 'Celebración de acto de conciliación ante el CMAC', 'Sin avenencia. La empresa ofrece únicamente 40% de la indemnización legal; el cliente rechaza.', now() - interval '16 days'),
      (v_user_id, m_12, 'escrito', 'Demanda presentada ante el Juzgado de lo Social', 'Adjuntadas nóminas de los últimos 12 meses, carta de despido y acta de conciliación.', now() - interval '9 days'),
      (v_user_id, m_12, 'nota', 'Preparar interrogatorio de testigos', 'Dos compañeros del turno de tarde confirman que no existieron amonestaciones previas.', now() - interval '2 days');
  end if;

  select id into m_13 from public.matters where user_id = v_user_id and reference_number = '2026/0013' limit 1;
  if m_13 is null then
    insert into public.matters (
      user_id, client_id, reference_number, title, jurisdiction, status,
      court, case_number, nig, opposing_party, opposing_counsel, procurator,
      procedural_phase, description, updated_at
    ) values (
      v_user_id, c_talleres, '2026/0013',
      'Reclamación por incumplimiento de contrato de suministro industrial',
      'mercantil', 'abierto',
      'Juzgado de lo Mercantil nº 1 de Sevilla', '114/2026', '4109147120260001148',
      'Componentes Metálicos Ibéricos S.L.', 'D. Ignacio Peña Roldán', 'D. Antonio Salas Gil',
      'Contestación a la demanda',
      'Entrega defectuosa de lote de piezas mecanizadas que provocó parada de línea durante 9 días. Reclamación de daños y perjuicios por 38.400 €.',
      now() - interval '3 days'
    ) returning id into m_13;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_13, 'notificacion', 'Recepción de demanda y emplazamiento (20 días hábiles)', 'Plazo de contestación en juicio ordinario (art. 404.1 LEC). Revisar informe pericial industrial.', now() - interval '6 days'),
      (v_user_id, m_13, 'llamada', 'Reunión con gerente y perito ingeniero', 'Recopilados albaranes de entrega y correos de reclamación de calidad.', now() - interval '3 days');
  end if;

  select id into m_14 from public.matters where user_id = v_user_id and reference_number = '2026/0014' limit 1;
  if m_14 is null then
    insert into public.matters (
      user_id, client_id, reference_number, title, jurisdiction, status,
      court, case_number, nig, opposing_party, opposing_counsel, procurator,
      procedural_phase, description, updated_at
    ) values (
      v_user_id, c_alba, '2026/0014',
      'Modificación de medidas paternofiliales y pensión de alimentos',
      'familia', 'suspendido',
      'Juzgado de Primera Instancia nº 17 (Familia) de Sevilla', '512/2026', '4109142120260005129',
      'D. Diego Vargas Molina', 'Dña. Patricia Cano Ruiz', 'Dña. Carmen Ortiz Luna',
      'Suspensión temporal por mediación',
      'Solicitud de actualización del régimen de visitas y gastos extraordinarios escolares. Procedimiento suspendido 30 días a instancia de ambas partes para intentar convenio regulador.',
      now() - interval '5 days'
    ) returning id into m_14;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_14, 'escrito', 'Escrito conjunto de suspensión por mediación familiar', 'Solicitada suspensión del procedimiento conforme al art. 19.4 LEC.', now() - interval '12 days'),
      (v_user_id, m_14, 'nota', 'Borrador de convenio regulador remitido a la letrada contraria', 'A la espera de conformidad en la cláusula de vacaciones de verano.', now() - interval '5 days');
  end if;

  select id into m_15 from public.matters where user_id = v_user_id and reference_number = '2026/0015' limit 1;
  if m_15 is null then
    insert into public.matters (
      user_id, client_id, reference_number, title, jurisdiction, status,
      court, case_number, nig, opposing_party, opposing_counsel, procurator,
      procedural_phase, description, updated_at
    ) values (
      v_user_id, c_alba, '2026/0015',
      'Reclamación extrajudicial por humedades y vicios ocultos',
      'extrajudicial', 'cerrado',
      '', '', '',
      'Promotora Residencial Alcores S.L.', '', '',
      'Acuerdo transaccional firmado',
      'Reclamación por filtraciones en terraza detectadas a los 4 meses de la compraventa. Resuelto mediante acuerdo extrajudicial con reparación integral asumida por la promotora.',
      now() - interval '20 days'
    ) returning id into m_15;

    insert into public.matter_activities (user_id, matter_id, activity_type, title, body, occurred_at) values
      (v_user_id, m_15, 'escrito', 'Envío de requerimiento fehaciente con informe técnico', 'Plazo de 15 días para asumir reparación antes de interponer demanda civil.', now() - interval '35 days'),
      (v_user_id, m_15, 'actuacion', 'Firma de acuerdo transaccional y cierre', 'La promotora realiza las obras de impermeabilización y abona los gastos periciales.', now() - interval '20 days');
  end if;

  -- ===========================================================================
  -- 4. PLAZOS PROCESALES Y TAREAS DE EJEMPLO (7)
  -- Fechas relativas a current_date para probar Vencidos, Próximos 7 días y Pendientes
  -- ===========================================================================
  if not exists (
    select 1 from public.deadlines
    where user_id = v_user_id and title = 'Aportar poder apud acta electrónico'
  ) then
    insert into public.deadlines (
      user_id, matter_id, title, item_type, due_date, grace_date,
      jurisdiction, calculation_basis, priority, status, notes
    ) values
    -- 1. VENCIDO (para probar la alerta roja en Inicio y la pestaña Vencidos)
    (
      v_user_id, m_11,
      'Aportar poder apud acta electrónico',
      'plazo',
      current_date - 2,
      current_date - 1,
      'civil',
      'Subsanación de representación procesal (plazo de 5 días hábiles, art. 231 LEC). Día de gracia hasta las 15:00 h del día hábil siguiente (art. 135.5 LEC).',
      'urgente', 'pendiente',
      'Comprobar justificante de la Sede Judicial Electrónica con la procuradora.'
    ),
    -- 2. PRÓXIMO (en 2 días)
    (
      v_user_id, m_12,
      'Recoger firma de RGPD y hoja de encargo de Martín Herrera',
      'tarea',
      current_date + 2,
      null,
      'social',
      '',
      'alta', 'pendiente',
      'Enviar copia por correo o firmar presencialmente antes de la vista.'
    ),
    -- 3. PRÓXIMO (en 4 días)
    (
      v_user_id, m_11,
      'Presentar escrito de proposición de prueba documental',
      'plazo',
      current_date + 4,
      current_date + 5,
      'civil',
      'Cómputo orientativo según arts. 130.2, 133 y 135.5 LEC. Día de gracia admisible hasta las 15:00 h.',
      'alta', 'pendiente',
      'Adjuntar recibos de suministros impagados y extracto bancario actualizado.'
    ),
    -- 4. PRÓXIMO (en 6 días)
    (
      v_user_id, m_13,
      'Revisar informe pericial industrial con Talleres Guadalquivir',
      'tarea',
      current_date + 6,
      null,
      'mercantil',
      '',
      'media', 'pendiente',
      'Validar valoración económica de los 9 días de parada de producción.'
    ),
    -- 5. FUTURO (en 14 días)
    (
      v_user_id, m_13,
      'Vencimiento contestación a la demanda (Juicio Ordinario)',
      'plazo',
      current_date + 14,
      current_date + 15,
      'mercantil',
      'Plazo de 20 días hábiles (art. 404.1 LEC), excluyendo sábados, domingos, festivos nacionales y periodo inhábil navideño (art. 130.2 LEC). Día de gracia hasta las 15:00 h (art. 135.5 LEC).',
      'urgente', 'pendiente',
      'Coordinar presentación telemática con el procurador D. Antonio Salas.'
    ),
    -- 6. FUTURO (en 20 días)
    (
      v_user_id, m_14,
      'Comprobar respuesta sobre borrador de convenio regulador',
      'tarea',
      current_date + 20,
      null,
      'familia',
      '',
      'baja', 'pendiente',
      'Si no hay acuerdo antes de fin de mes, solicitar alzamiento de la suspensión.'
    ),
    -- 7. CUMPLIDO (para probar pestaña Cumplidos)
    (
      v_user_id, m_15,
      'Archivar copia firmada del acuerdo transaccional',
      'tarea',
      current_date - 15,
      null,
      'extrajudicial',
      '',
      'baja', 'completado',
      'Entregada copia sellada a Alba Serrano.'
    );

    update public.deadlines
    set completed_at = now() - interval '15 days'
    where user_id = v_user_id and status = 'completado' and completed_at is null;
  end if;

  -- ===========================================================================
  -- 5. COMPATIBILIDAD CON PORTAL DEL CLIENTE (solo si 004_client_portal.sql ya fue ejecutada)
  -- ===========================================================================
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'clients'
      and column_name = 'portal_invite_code'
  ) then
    -- Generar código de invitación de ejemplo para Alba Serrano si aún no tiene portal
    update public.clients
    set
      portal_invite_code = 'LX-ALBA-2026',
      portal_invite_expires_at = now() + interval '90 days',
      portal_enabled = true
    where id = c_alba
      and portal_user_id is null
      and portal_invite_code is null;

    -- Marcar como visibles para el cliente únicamente las actuaciones formales de sus expedientes
    -- (las notas internas permanecen ocultas por defecto)
    update public.matter_activities
    set visible_to_client = true
    where user_id = v_user_id
      and matter_id in (m_14, m_15)
      and activity_type in ('escrito', 'actuacion');

    update public.deadlines
    set visible_to_client = true
    where user_id = v_user_id
      and matter_id = m_14;
  end if;

  raise notice '[OK] Datos ficticios de ejemplo cargados correctamente para pedro@example.com.';
end;
$$;
