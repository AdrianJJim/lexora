-- =============================================================================
-- Lexora — Cliente de ejemplo completo ("Adrián Jiménez Morales") para pedro@example.com
-- Correo del cliente: adrijjj2004@gmail.com
--
-- IMPORTANTE — ACCESO AL PORTAL INACTIVO POR DISEÑO:
--   • El cliente se crea SIN acceso al portal (portal_enabled = false,
--     portal_user_id = null, portal_invite_code = null, portal_email = '').
--   • Así Pedro puede abrir la ficha del cliente en /app/clientes, pulsar
--     «Crear acceso» (el correo adrijjj2004@gmail.com ya saldrá pre-rellenado),
--     copiar el enlace de invitación y enviárselo para crear una cuenta nueva.
--
-- Datos incluidos en todos los módulos (100 % ficticios e idempotentes):
--   • Ficha completa de cliente (DNI válido 53418926T, teléfono, dirección,
--     etiquetas, «Cómo nos conoció», campos propios y RGPD pendiente para
--     poder probar la firma RGPD directa desde /portal).
--   • 4 contactos profesionales (parte contraria, abogado contrario, procuradora
--     y perito) útiles también para el comprobador de conflicto de intereses.
--   • 2 expedientes completos (Civil y Social) con juzgado, autos, NIG,
--     cuantía, honorarios, memoria IA, campos propios, partes, instancias
--     procesales, notas internas del equipo y carpetas de documentos.
--   • Actuaciones en bitácora (visibles en el portal e internas ocultas).
--   • Plazos procesales y tareas (pendientes, completados, con día de gracia
--     art. 135.5 LEC, unos visibles al cliente y otros solo internos).
--   • Facturas emitidas, provisiones cobradas/pendientes y borradores internos
--     (los borradores NUNCA aparecen en /portal/facturas).
--   • Documentos para firmar en /portal/firmas y /firmar/[token]: 2 pendientes
--     (Hoja de encargo + Presupuesto pericial) y 1 firmado de historial.
--   • Historial de mensajes multicanal (email, WhatsApp, nota interna y un
--     mensaje de bienvenida en el canal Portal listo para leer al activar).
--
-- Requisitos: migraciones 001–010 (compatible también si falta alguna opcional)
-- y cuenta pedro@example.com creada en Supabase Auth.
-- Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

do $$
declare
  v_user_id uuid;
  v_client_id uuid;
  v_matter_civil_id uuid;
  v_matter_social_id uuid;
  v_contact_parte_id uuid;
  v_contact_letrado_id uuid;
  v_contact_procuradora_id uuid;
  v_contact_perito_id uuid;
  v_contact_empresa_social_id uuid;
  v_ref text;
  v_next_seq int;
  v_year text := to_char(now(), 'YYYY');

  -- Detección defensiva de columnas/tablas opcionales (migraciones 005–010)
  v_has_client_ext boolean := false;
  v_has_portal_email boolean := false;
  v_has_matter_ext boolean := false;
  v_has_matter_parties boolean := false;
  v_has_matter_instances boolean := false;
  v_has_matter_finance boolean := false;
  v_has_finance_portal boolean := false;
  v_has_team_notes boolean := false;
  v_has_doc_folders boolean := false;
  v_has_signatures boolean := false;
  v_has_contacts boolean := false;
  v_has_client_messages boolean := false;
  v_has_client_custom_fields boolean := false;
  v_has_matter_custom_fields boolean := false;
  v_has_activity_duration boolean := false;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = 'pedro@example.com'
  limit 1;

  if v_user_id is null then
    raise exception 'No se encontró pedro@example.com en auth.users. Crea primero el usuario en Supabase Auth.';
  end if;

  -- Comprobación de migraciones disponibles
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'clients' and column_name = 'custom_fields'
  ) into v_has_client_ext;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'clients' and column_name = 'portal_email'
  ) into v_has_portal_email;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'matters' and column_name = 'procedure_type'
  ) into v_has_matter_ext;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'matter_activities' and column_name = 'duration_minutes'
  ) into v_has_activity_duration;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'contacts'
  ) into v_has_contacts;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'client_messages'
  ) into v_has_client_messages;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'client_custom_fields'
  ) into v_has_client_custom_fields;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'matter_custom_fields'
  ) into v_has_matter_custom_fields;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'matter_parties'
  ) into v_has_matter_parties;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'matter_instances'
  ) into v_has_matter_instances;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'matter_finance_entries'
  ) into v_has_matter_finance;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'matter_finance_entries' and column_name = 'portal_status'
  ) into v_has_finance_portal;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'matter_team_notes'
  ) into v_has_team_notes;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'document_folders'
  ) into v_has_doc_folders;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'signature_requests'
  ) into v_has_signatures;

  -- ===========================================================================
  -- 1. CAMPOS PROPIOS DEL DESPACHO (Clientes y Expedientes)
  -- ===========================================================================
  if v_has_client_custom_fields then
    insert into public.client_custom_fields (user_id, field_key, label, field_type, options, position)
    values
      (v_user_id, 'modalidad_encargo', 'Modalidad de encargo', 'select', array['Hoja cerrada', 'Iguala mensual', 'Turno particular', 'Consulta previa'], 1),
      (v_user_id, 'aseguradora_defensa', 'Cobertura defensa jurídica', 'boolean', '{}', 2),
      (v_user_id, 'limite_poliza_eur', 'Límite póliza (€)', 'number', '{}', 3),
      (v_user_id, 'fecha_alta_iguala', 'Fecha alta cliente', 'date', '{}', 4)
    on conflict (user_id, field_key) do nothing;
  end if;

  if v_has_matter_custom_fields then
    insert into public.matter_custom_fields (user_id, field_key, label, field_type, options, position)
    values
      (v_user_id, 'aseguradora_expediente', 'Aseguradora implicada', 'text', '{}', 1),
      (v_user_id, 'riesgo_procesal', 'Riesgo procesal estimado', 'select', array['Bajo', 'Medio', 'Alto'], 2),
      (v_user_id, 'turnado_colaborador', 'Derivado de colaborador', 'boolean', '{}', 3)
    on conflict (user_id, field_key) do nothing;
  end if;

  -- ===========================================================================
  -- 2. CLIENTE DE EJEMPLO: Adrián Jiménez Morales (adrijjj2004@gmail.com)
  --    Portal SIN activar para que Pedro genere y envíe el enlace de alta.
  -- ===========================================================================
  select id into v_client_id
  from public.clients
  where user_id = v_user_id
    and (lower(trim(email)) = 'adrijjj2004@gmail.com' or upper(tax_id) = '53418926T')
  limit 1;

  if v_client_id is null then
    insert into public.clients (
      user_id,
      full_name,
      client_type,
      tax_id,
      email,
      phone,
      address,
      city,
      status,
      rgpd_consent,
      notes,
      portal_enabled,
      portal_user_id,
      portal_invite_code,
      portal_invite_expires_at,
      portal_activated_at
    )
    values (
      v_user_id,
      'Adrián Jiménez Morales',
      'individual',
      '53418926T',
      'adrijjj2004@gmail.com',
      '644 728 190',
      'C/ Luis Montoto 86, 3.º A',
      'Sevilla',
      'active',
      false,
      'Cliente de ejemplo integral para probar el flujo completo de invitación al Portal del Cliente desde la cuenta de Pedro. Tiene dos expedientes (Civil y Social), actuaciones, plazos, facturas, documentos pendientes de firma y mensajes listos para comprobar tras crear su cuenta.',
      false,
      null,
      null,
      null,
      null
    )
    returning id into v_client_id;
  else
    update public.clients
    set
      full_name = 'Adrián Jiménez Morales',
      client_type = 'individual',
      tax_id = '53418926T',
      email = 'adrijjj2004@gmail.com',
      phone = '644 728 190',
      address = 'C/ Luis Montoto 86, 3.º A',
      city = 'Sevilla',
      status = 'active',
      notes = 'Cliente de ejemplo integral para probar el flujo completo de invitación al Portal del Cliente desde la cuenta de Pedro. Tiene dos expedientes (Civil y Social), actuaciones, plazos, facturas, documentos pendientes de firma y mensajes listos para comprobar tras crear su cuenta.',
      -- Mantener inactivo si todavía no ha sido activado por un usuario real
      portal_enabled = case when portal_user_id is null then false else portal_enabled end,
      portal_invite_code = case when portal_user_id is null then null else portal_invite_code end,
      portal_invite_expires_at = case when portal_user_id is null then null else portal_invite_expires_at end,
      portal_activated_at = case when portal_user_id is null then null else portal_activated_at end
    where id = v_client_id;
  end if;

  if v_has_client_ext then
    execute $q$
      update public.clients
      set
        deleted_at = null,
        referral_source = 'Recomendación de cliente',
        tags = array['Particular', 'Prioritario', 'Prueba Portal'],
        custom_fields = jsonb_build_object(
          'modalidad_encargo', 'Hoja cerrada',
          'aseguradora_defensa', true,
          'limite_poliza_eur', 3000,
          'fecha_alta_iguala', to_char(current_date - 12, 'YYYY-MM-DD')
        )
      where id = $1
    $q$ using v_client_id;
  end if;

  if v_has_portal_email then
    execute $q$
      update public.clients
      set
        portal_email = case when portal_user_id is null then '' else portal_email end,
        portal_connector_token = case when portal_user_id is null then null else portal_connector_token end,
        portal_connector_created_at = case when portal_user_id is null then null else portal_connector_created_at end
      where id = $1
    $q$ using v_client_id;
  end if;

  -- ===========================================================================
  -- 3. CONTACTOS PROFESIONALES RELACIONADOS (Contactos + Partes + Conflictos)
  -- ===========================================================================
  if v_has_contacts then
    select id into v_contact_parte_id
    from public.contacts
    where user_id = v_user_id and full_name = 'Arrendamientos Nervión Sur S.L.'
    limit 1;

    if v_contact_parte_id is null then
      insert into public.contacts (
        user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
      )
      values (
        v_user_id,
        'parte_contraria',
        'Arrendamientos Nervión Sur S.L.',
        'Sociedad patrimonial arrendadora',
        '',
        'B91472837',
        'administracion@nervionsur.example.com',
        '954 612 308',
        'Sevilla',
        'Parte demandada en la reclamación de fianza y daños de Adrián Jiménez Morales.'
      )
      returning id into v_contact_parte_id;
    end if;

    select id into v_contact_letrado_id
    from public.contacts
    where user_id = v_user_id and full_name = 'Javier Roldán Cáceres'
    limit 1;

    if v_contact_letrado_id is null then
      insert into public.contacts (
        user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
      )
      values (
        v_user_id,
        'abogado_contrario',
        'Javier Roldán Cáceres',
        'Roldán & Asociados Abogados',
        'ICAS-9142',
        '',
        'jroldan@roldanabogados.example.com',
        '954 221 904',
        'Sevilla',
        'Letrado de Arrendamientos Nervión Sur S.L. en el juicio verbal 612/2026.'
      )
      returning id into v_contact_letrado_id;
    end if;

    select id into v_contact_procuradora_id
    from public.contacts
    where user_id = v_user_id and full_name = 'Beatriz Delgado Reina'
    limit 1;

    if v_contact_procuradora_id is null then
      insert into public.contacts (
        user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
      )
      values (
        v_user_id,
        'procurador',
        'Beatriz Delgado Reina',
        'Delgado Procuradores Sevilla',
        'ICPSE-1624',
        '',
        'bdelgado.procuradora@example.com',
        '620 845 112',
        'Sevilla',
        'Procuradora designada para el procedimiento civil de Adrián Jiménez Morales.'
      )
      returning id into v_contact_procuradora_id;
    end if;

    select id into v_contact_perito_id
    from public.contacts
    where user_id = v_user_id and full_name = 'Sergio Molina Vázquez'
    limit 1;

    if v_contact_perito_id is null then
      insert into public.contacts (
        user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
      )
      values (
        v_user_id,
        'perito',
        'Sergio Molina Vázquez',
        'Peritaciones Técnicas Andaluzas',
        'COAAT-3812',
        '',
        'smolina.perito@example.com',
        '633 910 475',
        'Sevilla',
        'Arquitecto técnico autor del informe de estado de la vivienda en C/ Luis Montoto 86.'
      )
      returning id into v_contact_perito_id;
    end if;

    select id into v_contact_empresa_social_id
    from public.contacts
    where user_id = v_user_id and full_name = 'Logística Andaluza Express S.L.'
    limit 1;

    if v_contact_empresa_social_id is null then
      insert into public.contacts (
        user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
      )
      values (
        v_user_id,
        'parte_contraria',
        'Logística Andaluza Express S.L.',
        'Empresa demandada en jurisdicción social',
        '',
        'B41839267',
        'rrhh@logisticaexpress.example.com',
        '954 780 120',
        'Sevilla',
        'Empleadora demandada en la reclamación de horas extraordinarias y diferencias salariales.'
      )
      returning id into v_contact_empresa_social_id;
    end if;
  end if;

  -- ===========================================================================
  -- 4. EXPEDIENTE 1 (CIVIL — EN TRÁMITE): Reclamación de fianza y daños (LAU)
  -- ===========================================================================
  select id into v_matter_civil_id
  from public.matters
  where user_id = v_user_id
    and client_id = v_client_id
    and title = 'Reclamación de fianza, devolución de obras y daños en vivienda C/ Luis Montoto'
  limit 1;

  if v_matter_civil_id is null then
    select coalesce(max(
      case
        when reference_number ~ ('^' || v_year || '/[0-9]+$')
        then substring(reference_number from '/([0-9]+)$')::int
        else 0
      end
    ), 0) + 1
    into v_next_seq
    from public.matters
    where user_id = v_user_id;

    v_ref := v_year || '/' || lpad(v_next_seq::text, 4, '0');

    insert into public.matters (
      user_id,
      client_id,
      reference_number,
      title,
      jurisdiction,
      status,
      court,
      case_number,
      nig,
      opposing_party,
      opposing_counsel,
      procurator,
      procedural_phase,
      description
    )
    values (
      v_user_id,
      v_client_id,
      v_ref,
      'Reclamación de fianza, devolución de obras y daños en vivienda C/ Luis Montoto',
      'civil',
      'en_tramite',
      'Juzgado de Primera Instancia n.º 9 de Sevilla',
      '612/2026',
      '4109142120260009124',
      'Arrendamientos Nervión Sur S.L.',
      'Javier Roldán Cáceres',
      'Beatriz Delgado Reina',
      'Juicio verbal señalado',
      'Reclamación de devolución de fianza (1.900 €), depósito adicional (950 €) y reparación urgente abonada por el inquilino (1.800 €) tras la finalización del contrato de arrendamiento urbano.'
    )
    returning id into v_matter_civil_id;

    if v_has_matter_ext then
      execute $q$
        update public.matters
        set
          subject_area = 'Arrendamientos urbanos y fianza (LAU)',
          procedure_type = 'Juicio Verbal',
          client_position = 'Demandante / Actor',
          claim_amount = 4650.00,
          opened_at = current_date - 24,
          fee_type = 'mixto',
          fee_amount = 1250.00,
          budgeted_hours = 12,
          engagement_status = 'enviada',
          responsible_name = 'Pedro Martínez',
          ai_facts = 'Contrato de arrendamiento extinguido con entrega de llaves firmada sin reservas. La arrendadora retiene 2.850 € entre fianza y garantía adicional, más 1.800 € de reparación de caldera urgente notificada por burofax.',
          ai_strategy = 'Reclamar principal de 4.650 € más interés legal del art. 36.4 LAU desde el mes siguiente a la entrega de llaves. Aportar acta de entrega, facturas abonadas e informe del perito Sergio Molina.',
          ai_instructions = 'Explicar a Adrián cada paso con lenguaje claro y directo; mantener rigor procesal civil (LEC y LAU) en los escritos judiciales.',
          custom_fields = jsonb_build_object(
            'aseguradora_expediente', 'Defensa Jurídica Hogar Plus',
            'riesgo_procesal', 'Bajo',
            'turnado_colaborador', false
          )
        where id = $1
      $q$ using v_matter_civil_id;
    end if;
  end if;

  -- ===========================================================================
  -- 5. EXPEDIENTE 2 (SOCIAL — ABIERTO): Reclamación de horas extra y salarios
  -- ===========================================================================
  select id into v_matter_social_id
  from public.matters
  where user_id = v_user_id
    and client_id = v_client_id
    and title = 'Reclamación de horas extraordinarias y diferencias salariales'
  limit 1;

  if v_matter_social_id is null then
    select coalesce(max(
      case
        when reference_number ~ ('^' || v_year || '/[0-9]+$')
        then substring(reference_number from '/([0-9]+)$')::int
        else 0
      end
    ), 0) + 1
    into v_next_seq
    from public.matters
    where user_id = v_user_id;

    v_ref := v_year || '/' || lpad(v_next_seq::text, 4, '0');

    insert into public.matters (
      user_id,
      client_id,
      reference_number,
      title,
      jurisdiction,
      status,
      court,
      case_number,
      nig,
      opposing_party,
      opposing_counsel,
      procurator,
      procedural_phase,
      description
    )
    values (
      v_user_id,
      v_client_id,
      v_ref,
      'Reclamación de horas extraordinarias y diferencias salariales',
      'social',
      'abierto',
      'Juzgado de lo Social n.º 4 de Sevilla',
      '295/2026',
      '4109144420260002951',
      'Logística Andaluza Express S.L.',
      'Marta Cuevas Prieto',
      '',
      'Conciliación previa CMAC señalada',
      'Reclamación de 3.820 € correspondientes a horas extraordinarias no abonadas de los últimos 12 meses, diferencias de convenio colectivo y 10 % de interés por mora (art. 29.3 ET).'
    )
    returning id into v_matter_social_id;

    if v_has_matter_ext then
      execute $q$
        update public.matters
        set
          subject_area = 'Reclamación de cantidad salarial (ET)',
          procedure_type = 'Procedimiento Ordinario Laboral',
          client_position = 'Demandante / Trabajador',
          claim_amount = 3820.00,
          opened_at = current_date - 10,
          fee_type = 'cuota_litis',
          fee_amount = 12.00,
          budgeted_hours = 8,
          engagement_status = 'firmada',
          responsible_name = 'Pedro Martínez',
          ai_facts = 'El trabajador conserva registros diarios de fichaje y cuadrantes de turnos que acreditan 168 horas extraordinarias impagadas y encuadramiento inferior al convenio provincial.',
          ai_strategy = 'Intentar acuerdo íntegro en el acto de conciliación ante el CMAC; en defecto de avenencia, interponer demanda de cantidad ante el Juzgado de lo Social con solicitud de exhibición de registros horarios (art. 34.9 ET).',
          ai_instructions = 'Vigilar prescripción anual del art. 59.1 ET y cuantificar siempre el 10 % de interés por mora salarial.',
          custom_fields = jsonb_build_object(
            'aseguradora_expediente', 'No aplica',
            'riesgo_procesal', 'Medio',
            'turnado_colaborador', false
          )
        where id = $1
      $q$ using v_matter_social_id;
    end if;
  end if;

  -- ===========================================================================
  -- 6. PARTES, INSTANCIAS, CARPETAS Y NOTAS DE EQUIPO (Migraciones 006 y 007)
  -- ===========================================================================
  if v_has_matter_parties then
    if not exists (select 1 from public.matter_parties where matter_id = v_matter_civil_id) then
      insert into public.matter_parties (user_id, matter_id, role, full_name, contact_id, external_reference, notes)
      values
        (v_user_id, v_matter_civil_id, 'parte_contraria', 'Arrendamientos Nervión Sur S.L.', v_contact_parte_id, 'CONTRATO-LM86', 'Arrendadora demandada.'),
        (v_user_id, v_matter_civil_id, 'abogado_contrario', 'Javier Roldán Cáceres', v_contact_letrado_id, 'ICAS-9142', 'Ha solicitado contacto para explorar acuerdo previo a vista.'),
        (v_user_id, v_matter_civil_id, 'procurador', 'Beatriz Delgado Reina', v_contact_procuradora_id, 'PROC-2026-612', 'Representación procesal ante Juzgado 1ª Instancia n.º 9.'),
        (v_user_id, v_matter_civil_id, 'perito', 'Sergio Molina Vázquez', v_contact_perito_id, 'INF-2026-091', 'Ratificación pericial solicitada para el día de la vista.');
    end if;

    if not exists (select 1 from public.matter_parties where matter_id = v_matter_social_id) then
      insert into public.matter_parties (user_id, matter_id, role, full_name, contact_id, external_reference, notes)
      values
        (v_user_id, v_matter_social_id, 'parte_contraria', 'Logística Andaluza Express S.L.', v_contact_empresa_social_id, 'CMAC-2026-4410', 'Empresa demandada en reclamación salarial.'),
        (v_user_id, v_matter_social_id, 'abogado_contrario', 'Marta Cuevas Prieto', null, '', 'Graduada social / letrada del departamento laboral de la empresa.');
    end if;
  end if;

  if v_has_matter_instances then
    if not exists (select 1 from public.matter_instances where matter_id = v_matter_civil_id) then
      insert into public.matter_instances (
        user_id, matter_id, stage_type, court, case_number, is_current, started_at, notes
      )
      values (
        v_user_id,
        v_matter_civil_id,
        'primera_instancia',
        'Juzgado de Primera Instancia n.º 9 de Sevilla',
        '612/2026',
        true,
        current_date - 20,
        'Demanda admitida a trámite por decreto; vista de juicio verbal señalada.'
      );
    end if;

    if not exists (select 1 from public.matter_instances where matter_id = v_matter_social_id) then
      insert into public.matter_instances (
        user_id, matter_id, stage_type, court, case_number, is_current, started_at, ended_at, outcome, notes
      )
      values
        (
          v_user_id,
          v_matter_social_id,
          'via_administrativa',
          'CMAC Sevilla — Consejería de Empleo',
          'CMAC-4410/2026',
          false,
          current_date - 10,
          current_date - 2,
          'Pendiente de celebración de acto de conciliación',
          'Papeleta de conciliación registrada telemáticamente.'
        ),
        (
          v_user_id,
          v_matter_social_id,
          'primera_instancia',
          'Juzgado de lo Social n.º 4 de Sevilla',
          '295/2026',
          true,
          current_date - 2,
          null,
          '',
          'Demanda preparada en borrador condicionada al resultado sin avenencia en CMAC.'
        );
    end if;
  end if;

  if v_has_doc_folders then
    if not exists (select 1 from public.document_folders where matter_id = v_matter_civil_id) then
      insert into public.document_folders (user_id, matter_id, parent_id, name, position)
      values
        (v_user_id, v_matter_civil_id, null, '01. Demanda y escritos', 1),
        (v_user_id, v_matter_civil_id, null, '02. Resoluciones judiciales', 2),
        (v_user_id, v_matter_civil_id, null, '03. Contrato, facturas y pericial', 3);
    end if;

    if not exists (select 1 from public.document_folders where matter_id = v_matter_social_id) then
      insert into public.document_folders (user_id, matter_id, parent_id, name, position)
      values
        (v_user_id, v_matter_social_id, null, '01. Nóminas y registros horarios', 1),
        (v_user_id, v_matter_social_id, null, '02. CMAC y escritos laborales', 2);
    end if;
  end if;

  if v_has_team_notes then
    if not exists (select 1 from public.matter_team_notes where matter_id = v_matter_civil_id) then
      insert into public.matter_team_notes (user_id, matter_id, author_name, body)
      values
        (
          v_user_id,
          v_matter_civil_id,
          'Pedro Martínez',
          'Nota interna del despacho (NO visible para Adrián): el letrado contrario insinuó pagar 3.500 € sin costas. Solo valorar acuerdo si cubren al menos el 90 % del principal y costas/gastos.'
        );
    end if;

    if not exists (select 1 from public.matter_team_notes where matter_id = v_matter_social_id) then
      insert into public.matter_team_notes (user_id, matter_id, author_name, body)
      values
        (
          v_user_id,
          v_matter_social_id,
          'Pedro Martínez',
          'Nota interna: llevar hoja de cálculo detallada mes a mes al CMAC y exigir copia del registro oficial de jornada de los últimos 12 meses.'
        );
    end if;
  end if;

  -- ===========================================================================
  -- 7. BITÁCORA DE ACTUACIONES (Visibles en Portal + Internas ocultas)
  -- ===========================================================================
  if not exists (select 1 from public.matter_activities where matter_id = v_matter_civil_id) then
    insert into public.matter_activities (
      user_id, matter_id, activity_type, title, body, created_by_ai, visible_to_client, occurred_at
    )
    values
      (
        v_user_id,
        v_matter_civil_id,
        'escrito',
        'Presentada demanda de juicio verbal por LexNET',
        'Hemos presentado la demanda reclamando la devolución íntegra de la fianza, garantía adicional y factura de reparación urgente (4.650 € más intereses legales).',
        false,
        true,
        now() - interval '18 days'
      ),
      (
        v_user_id,
        v_matter_civil_id,
        case when v_has_matter_ext then 'resolucion' else 'notificacion' end,
        'Decreto de admisión a trámite y traslado a la demandada',
        'El Juzgado de Primera Instancia n.º 9 de Sevilla ha admitido nuestra demanda y ha concedido 10 días hábiles a la arrendadora para contestar.',
        false,
        true,
        now() - interval '9 days'
      ),
      (
        v_user_id,
        v_matter_civil_id,
        'notificacion',
        'Señalamiento de vista de juicio verbal',
        'El Juzgado ha fijado la fecha de vista. Revisaremos contigo el interrogatorio y la ratificación del informe pericial la semana anterior.',
        false,
        true,
        now() - interval '3 days'
      ),
      (
        v_user_id,
        v_matter_civil_id,
        'nota',
        'Nota interna: preparar borrador de impugnación de documentos contrarios',
        'Revisar si la arrendadora aporta presupuestos sin factura real para justificar retención de fianza. No mostrar esta estrategia interna en el portal.',
        false,
        false,
        now() - interval '1 day'
      );

    if v_has_activity_duration then
      execute 'update public.matter_activities set duration_minutes = 90 where matter_id = $1 and activity_type = ''escrito'''
      using v_matter_civil_id;
      execute 'update public.matter_activities set duration_minutes = 35 where matter_id = $1 and activity_type = ''nota'''
      using v_matter_civil_id;
    end if;
  end if;

  if not exists (select 1 from public.matter_activities where matter_id = v_matter_social_id) then
    insert into public.matter_activities (
      user_id, matter_id, activity_type, title, body, created_by_ai, visible_to_client, occurred_at
    )
    values
      (
        v_user_id,
        v_matter_social_id,
        'escrito',
        'Presentada papeleta de conciliación ante el CMAC de Sevilla',
        'Registrada la reclamación previa de horas extraordinarias y diferencias salariales (3.820 € más 10 % de interés por mora).',
        false,
        true,
        now() - interval '8 days'
      ),
      (
        v_user_id,
        v_matter_social_id,
        'notificacion',
        'Recibida citación oficial para acto de conciliación',
        'Ya tenemos fecha y hora asignadas en el CMAC. Te indicaremos la documentación original que conviene llevar ese día.',
        false,
        true,
        now() - interval '2 days'
      ),
      (
        v_user_id,
        v_matter_social_id,
        'nota',
        'Nota interna: contrastar tablas salariales del convenio 2025/2026',
        'Recalcular plus de transporte y nocturnidad antes de cerrar la demanda definitiva ante el Juzgado de lo Social.',
        false,
        false,
        now() - interval '1 day'
      );
  end if;

  -- ===========================================================================
  -- 8. PLAZOS PROCESALES Y TAREAS (Visibles en Portal + Internos + Completado)
  -- ===========================================================================
  if not exists (select 1 from public.deadlines where matter_id = v_matter_civil_id) then
    insert into public.deadlines (
      user_id,
      matter_id,
      title,
      item_type,
      due_date,
      grace_date,
      jurisdiction,
      calculation_basis,
      priority,
      status,
      completed_at,
      notes,
      visible_to_client
    )
    values
      (
        v_user_id,
        v_matter_civil_id,
        'Proposición anticipada de prueba y citación de perito',
        'plazo',
        current_date + 5,
        current_date + 6,
        'civil',
        'Art. 440.1 y 135.5 LEC — 5 días previos a la vista (con día de gracia hasta 15:00 h)',
        'alta',
        'pendiente',
        null,
        'Solicitar citación judicial del testigo y confirmar asistencia del perito Sergio Molina.',
        true
      ),
      (
        v_user_id,
        v_matter_civil_id,
        'Vista de Juicio Verbal — Juzgado de 1.ª Instancia n.º 9 de Sevilla',
        'plazo',
        current_date + 14,
        null,
        'civil',
        'Señalamiento judicial confirmado por diligencia de ordenación',
        'urgente',
        'pendiente',
        null,
        'Acudir con DNI original 20 minutos antes a la Sala de Vistas n.º 4 (Edificio Viapol).',
        true
      ),
      (
        v_user_id,
        v_matter_civil_id,
        'Tarea interna: revisar jurisprudencia AP Sevilla sobre art. 36.4 LAU',
        'tarea',
        current_date + 2,
        null,
        'civil',
        'Preparación interna del despacho',
        'media',
        'pendiente',
        null,
        'No visible en el portal del cliente.',
        false
      ),
      (
        v_user_id,
        v_matter_civil_id,
        'Aportar poder apud acta electrónico en Sede Judicial',
        'plazo',
        current_date - 7,
        current_date - 6,
        'civil',
        'Art. 24 LEC — subsanación de representación procesal',
        'media',
        'completado',
        now() - interval '7 days',
        'Otorgado correctamente por sede judicial electrónica y unido a autos.',
        true
      );
  end if;

  if not exists (select 1 from public.deadlines where matter_id = v_matter_social_id) then
    insert into public.deadlines (
      user_id,
      matter_id,
      title,
      item_type,
      due_date,
      grace_date,
      jurisdiction,
      calculation_basis,
      priority,
      status,
      completed_at,
      notes,
      visible_to_client
    )
    values
      (
        v_user_id,
        v_matter_social_id,
        'Acto de conciliación en el CMAC de Sevilla',
        'plazo',
        current_date + 8,
        null,
        'social',
        'Art. 63 LRJS — intento obligatorio de conciliación previa',
        'alta',
        'pendiente',
        null,
        'Citación a las 10:15 h en C/ Santo Tomás. Llevar DNI y copia de nóminas del último año.',
        true
      ),
      (
        v_user_id,
        v_matter_social_id,
        'Tarea interna: cuadrar hoja Excel de horas extraordinarias por mes',
        'tarea',
        current_date + 4,
        null,
        'social',
        'Preparación interna del despacho',
        'media',
        'pendiente',
        null,
        'No visible en el portal del cliente.',
        false
      );
  end if;

  -- ===========================================================================
  -- 9. FACTURAS, PROVISIONES Y BORRADORES INTERNOS (Migraciones 006 y 008)
  -- ===========================================================================
  if v_has_matter_finance then
    if not exists (select 1 from public.matter_finance_entries where matter_id = v_matter_civil_id) then
      if v_has_finance_portal then
        insert into public.matter_finance_entries (
          user_id, matter_id, entry_type, concept, entry_date, minutes, hourly_rate, amount, billable, billed, invoice_ref, portal_status
        )
        values
          (
            v_user_id,
            v_matter_civil_id,
            'provision',
            'Provisión inicial de fondos para demanda de juicio verbal y suplidos',
            current_date - 20,
            0,
            0,
            450.00,
            true,
            true,
            'PROV-2026-088',
            'cobrada'
          ),
          (
            v_user_id,
            v_matter_civil_id,
            'tiempo',
            'Estudio contractual, requerimiento previo y redacción de demanda de juicio verbal (LAU)',
            current_date - 6,
            300,
            120.00,
            600.00,
            true,
            true,
            'FAC-2026-109',
            'emitida'
          ),
          (
            v_user_id,
            v_matter_civil_id,
            'gasto',
            'Suplido de envío de burofax certificado con acuse de recibo y certificación de texto',
            current_date - 6,
            0,
            0,
            42.50,
            true,
            true,
            'FAC-2026-109',
            'emitida'
          ),
          (
            v_user_id,
            v_matter_civil_id,
            'tiempo',
            'Borrador interno: preparación de interrogatorio y vista (NO debe verse en el portal)',
            current_date - 1,
            90,
            120.00,
            180.00,
            true,
            false,
            '',
            'borrador'
          );
      else
        insert into public.matter_finance_entries (
          user_id, matter_id, entry_type, concept, entry_date, minutes, hourly_rate, amount, billable, billed, invoice_ref
        )
        values
          (v_user_id, v_matter_civil_id, 'provision', 'Provisión inicial de fondos para demanda de juicio verbal y suplidos', current_date - 20, 0, 0, 450.00, true, true, 'PROV-2026-088'),
          (v_user_id, v_matter_civil_id, 'tiempo', 'Estudio contractual, requerimiento previo y redacción de demanda de juicio verbal (LAU)', current_date - 6, 300, 120.00, 600.00, true, true, 'FAC-2026-109'),
          (v_user_id, v_matter_civil_id, 'gasto', 'Suplido de envío de burofax certificado con acuse de recibo y certificación de texto', current_date - 6, 0, 0, 42.50, true, true, 'FAC-2026-109'),
          (v_user_id, v_matter_civil_id, 'tiempo', 'Borrador interno: preparación de interrogatorio y vista', current_date - 1, 90, 120.00, 180.00, true, false, '');
      end if;
    end if;

    if not exists (select 1 from public.matter_finance_entries where matter_id = v_matter_social_id) then
      if v_has_finance_portal then
        insert into public.matter_finance_entries (
          user_id, matter_id, entry_type, concept, entry_date, minutes, hourly_rate, amount, billable, billed, invoice_ref, portal_status
        )
        values
          (
            v_user_id,
            v_matter_social_id,
            'provision',
            'Provisión de fondos para tramitación CMAC y cálculo salarial',
            current_date - 5,
            0,
            0,
            250.00,
            true,
            false,
            'PROV-2026-091',
            'emitida'
          ),
          (
            v_user_id,
            v_matter_social_id,
            'tiempo',
            'Borrador interno: revisión de registros horarios y nóminas (NO debe verse en el portal)',
            current_date - 2,
            75,
            120.00,
            150.00,
            true,
            false,
            '',
            'borrador'
          );
      else
        insert into public.matter_finance_entries (
          user_id, matter_id, entry_type, concept, entry_date, minutes, hourly_rate, amount, billable, billed, invoice_ref
        )
        values
          (v_user_id, v_matter_social_id, 'provision', 'Provisión de fondos para tramitación CMAC y cálculo salarial', current_date - 5, 0, 0, 250.00, true, false, 'PROV-2026-091'),
          (v_user_id, v_matter_social_id, 'tiempo', 'Borrador interno: revisión de registros horarios y nóminas', current_date - 2, 75, 120.00, 150.00, true, false, '');
      end if;
    end if;
  end if;

  -- ===========================================================================
  -- 10. DOCUMENTOS PARA FIRMAR EN /portal/firmas Y /firmar/[token] (Migración 008)
  -- ===========================================================================
  if v_has_signatures then
    insert into public.signature_requests (
      user_id,
      client_id,
      matter_id,
      title,
      doc_type,
      content_text,
      amount_eur,
      status,
      public_token
    )
    values
      (
        v_user_id,
        v_client_id,
        v_matter_civil_id,
        'Hoja de encargo profesional — Reclamación de fianza y daños (LAU)',
        'hoja_encargo',
        E'HOJA DE ENCARGO PROFESIONAL\n\nCliente: Adrián Jiménez Morales (DNI 53418926T)\nDomicilio: C/ Luis Montoto 86, 3.º A, Sevilla\nCorreo electrónico: adrijjj2004@gmail.com\n\n1. OBJETO DEL ENCARGO\nDirección jurídica en procedimiento de juicio verbal ante el Juzgado de Primera Instancia n.º 9 de Sevilla frente a Arrendamientos Nervión Sur S.L. para la reclamación de fianza, depósito adicional y gastos urgentes acreditados (cuantía: 4.650,00 €).\n\n2. HONORARIOS PACTADOS\nHonorarios fijos de 1.250,00 € (IVA no incluido), descontando la provisión inicial de 450,00 € ya ingresada. Los suplidos de burofax, procuraduría y peritaje se abonarán aparte previa justificación.\n\n3. CONFIDENCIALIDAD Y PROTECCIÓN DE DATOS\nEl despacho tratará los datos conforme al RGPD y el Estatuto General de la Abogacía Española.',
        1250.00,
        'pendiente',
        'demo-firma-adrian-encargo-2026'
      ),
      (
        v_user_id,
        v_client_id,
        v_matter_civil_id,
        'Presupuesto de ratificación pericial — Arquitecto técnico Sergio Molina',
        'presupuesto',
        E'PRESUPUESTO DE ACTUACIÓN PERICIAL\n\nCliente: Adrián Jiménez Morales (DNI 53418926T)\nExpediente: Reclamación de fianza, devolución de obras y daños en vivienda C/ Luis Montoto\n\n1. ALCANCE\nComparecencia y ratificación del informe técnico de estado de vivienda y reparación de caldera en la vista de juicio verbal señalada ante el Juzgado de Primera Instancia n.º 9 de Sevilla.\n\n2. IMPORTE\n390,00 € (IVA no incluido), pagaderos en los 5 días anteriores a la fecha de la vista.',
        390.00,
        'pendiente',
        'demo-firma-adrian-pericial-2026'
      )
    on conflict (public_token) do nothing;

    insert into public.signature_requests (
      user_id,
      client_id,
      matter_id,
      title,
      doc_type,
      content_text,
      amount_eur,
      status,
      public_token,
      signer_name,
      signer_tax_id,
      signer_email,
      document_sha256,
      signed_at
    )
    values (
      v_user_id,
      v_client_id,
      v_matter_social_id,
      'Autorización para representación ante el CMAC de Sevilla',
      'autorizacion',
      E'AUTORIZACIÓN DE REPRESENTACIÓN ANTE EL CMAC\n\nD. Adrián Jiménez Morales (DNI 53418926T) autoriza al despacho a presentar papeleta de conciliación laboral y gestionar los trámites previos frente a Logística Andaluza Express S.L. ante el Centro de Mediación, Arbitraje y Conciliación de Sevilla.',
      null,
      'firmado',
      'demo-firma-adrian-autorizacion-2026',
      'Adrián Jiménez Morales',
      '53418926T',
      'adrijjj2004@gmail.com',
      'c9d4e7f2108a3b64e5f19023d7a8b4c12e6f901a3456789bcdef0123456789ab',
      now() - interval '9 days'
    )
    on conflict (public_token) do nothing;
  end if;

  -- ===========================================================================
  -- 11. HISTORIAL DE MENSAJES MULTICANAL (Email, WhatsApp, Nota y Portal)
  -- ===========================================================================
  if v_has_client_messages and not exists (
    select 1 from public.client_messages where client_id = v_client_id
  ) then
    insert into public.client_messages (
      user_id, client_id, matter_id, sender_role, channel, body, read_by_lawyer, read_by_client, created_at
    )
    values
      (
        v_user_id,
        v_client_id,
        v_matter_civil_id,
        'lawyer',
        'email',
        'Hola Adrián, te confirmo que hemos recibido el contrato de arrendamiento, el acta de entrega de llaves y la factura de la reparación urgente. Empezamos a preparar la demanda.',
        true,
        true,
        now() - interval '21 days'
      ),
      (
        v_user_id,
        v_client_id,
        v_matter_civil_id,
        'lawyer',
        'whatsapp',
        'Avisado por WhatsApp de que el Juzgado n.º 9 ya ha admitido a trámite la demanda y ha señalado fecha de vista.',
        true,
        true,
        now() - interval '8 days'
      ),
      (
        v_user_id,
        v_client_id,
        v_matter_social_id,
        'lawyer',
        'nota',
        'Llamada telefónica de 12 min: Adrián confirma disponibilidad para acudir al acto de conciliación del CMAC y aportará los fichajes de noviembre y diciembre.',
        true,
        true,
        now() - interval '4 days'
      ),
      (
        v_user_id,
        v_client_id,
        v_matter_civil_id,
        'lawyer',
        'portal',
        '¡Bienvenido a tu Portal del Cliente en Lexora, Adrián! Aquí podrás seguir al día el estado de tus dos asuntos (la reclamación de fianza y la conciliación laboral), consultar tus próximas citas, revisar tus facturas y firmar la hoja de encargo pendiente. Si tienes cualquier duda, respóndeme directamente por aquí.',
        true,
        false,
        now() - interval '3 hours'
      );
  end if;

  raise notice '[OK] Cliente "Adrián Jiménez Morales" (adrijjj2004@gmail.com) creado para pedro@example.com SIN acceso activo al portal. Entra como pedro@example.com en /app/clientes, abre su ficha y pulsa "Crear acceso" para generar y enviar el enlace de registro.';
end;
$$;
