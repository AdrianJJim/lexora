-- =============================================================================
-- Lexora — Cliente de ejemplo completo ("Sofía Mendoza Salgado") para pedro@example.com
-- Permite probar de golpe TODO el apartado de Clientes (y sus vínculos con
-- Expedientes, Conflictos de intereses, Contactos, Mensajes, Portal y Plantillas):
--   • Cliente activo completo con DNI válido (47832195S), RGPD firmado,
--     etiquetas, «Cómo nos conoció», 4 campos propios y acceso al Portal.
--   • Cliente potencial ("Construcciones Guadalete Sur S.L.", CIF B91845230)
--     para probar la pestaña «Potenciales» y «Convertir en cliente».
--   • Contactos relacionados y coincidencia de conflicto en 3 columnas.
--   • Expediente completo vinculado (con juzgado, autos, NIG, procurador,
--     parte contraria y memoria IA) + actuaciones + plazo pendiente.
--   • Conversación multicanal (portal sin leer, respuesta, WhatsApp, email y nota).
--   • Filtro guardado «Clientes VIP Sevilla».
--
-- 100 % datos ficticios e idempotente (puedes ejecutarlo varias veces sin duplicar).
-- Requisitos mínimos: migraciones 001–005 ejecutadas y cuenta pedro@example.com creada.
-- Ejecutar en Supabase → SQL Editor → Run.
-- =============================================================================

do $$
declare
  v_user_id uuid;
  v_sofia_id uuid;
  v_potential_id uuid;
  v_matter_id uuid;
  v_ref text;
  v_next_seq int;
  v_year text := to_char(now(), 'YYYY');
  v_has_portal_email boolean := false;
  v_has_matter_ext boolean := false;
  v_has_finance_portal boolean := false;
  v_has_signatures boolean := false;
  v_portal_uid uuid;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = 'pedro@example.com'
  limit 1;

  if v_user_id is null then
    raise exception 'No se encontró pedro@example.com en auth.users. Crea primero el usuario en Supabase Auth.';
  end if;

  -- Comprobar columnas/tablas opcionales (006 y 008) para máxima compatibilidad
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
    where table_schema = 'public' and table_name = 'matter_finance_entries' and column_name = 'portal_status'
  ) into v_has_finance_portal;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'signature_requests'
  ) into v_has_signatures;

  -- ===========================================================================
  -- 1. CAMPOS PROPIOS DEL DESPACHO (Client Custom Fields)
  -- ===========================================================================
  insert into public.client_custom_fields (user_id, field_key, label, field_type, options, position)
  values
    (v_user_id, 'modalidad_encargo', 'Modalidad de encargo', 'select', array['Hoja cerrada', 'Iguala mensual', 'Turno particular', 'Consulta previa'], 1),
    (v_user_id, 'aseguradora_defensa', 'Cobertura defensa jurídica', 'boolean', '{}', 2),
    (v_user_id, 'limite_poliza_eur', 'Límite póliza (€)', 'number', '{}', 3),
    (v_user_id, 'fecha_alta_iguala', 'Fecha alta cliente', 'date', '{}', 4)
  on conflict (user_id, field_key) do nothing;

  -- ===========================================================================
  -- 2. CLIENTE PRINCIPAL DE EJEMPLO: Sofía Mendoza Salgado (Activo, completo)
  -- ===========================================================================
  select id into v_sofia_id
  from public.clients
  where user_id = v_user_id
    and (upper(tax_id) = '47832195S' or full_name = 'Sofía Mendoza Salgado')
  limit 1;

  if v_sofia_id is null then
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
      referral_source,
      tags,
      custom_fields,
      portal_enabled,
      portal_invite_code,
      portal_invite_expires_at
    )
    values (
      v_user_id,
      'Sofía Mendoza Salgado',
      'individual',
      '47832195S',
      'sofia.mendoza@example.com',
      '642 819 305',
      'Avda. de la Buhaira 24, 4.º B',
      'Sevilla',
      'active',
      true,
      'Cliente de prueba integral para revisar todo el módulo de Clientes: datos fiscales válidos, RGPD firmado, etiquetas, campos propios, mensajes multicanal, expediente vinculado, conflicto de intereses y portal del cliente.',
      'Recomendación de cliente',
      array['VIP', 'Portal activo', 'Prioritario'],
      jsonb_build_object(
        'modalidad_encargo', 'Hoja cerrada',
        'aseguradora_defensa', true,
        'limite_poliza_eur', 4500,
        'fecha_alta_iguala', to_char(current_date - 15, 'YYYY-MM-DD')
      ),
      true,
      'SOFIA-2026',
      now() + interval '30 days'
    )
    returning id into v_sofia_id;
  else
    update public.clients
    set
      deleted_at = null,
      status = 'active',
      rgpd_consent = true,
      referral_source = 'Recomendación de cliente',
      tags = array['VIP', 'Portal activo', 'Prioritario'],
      custom_fields = jsonb_build_object(
        'modalidad_encargo', 'Hoja cerrada',
        'aseguradora_defensa', true,
        'limite_poliza_eur', 4500,
        'fecha_alta_iguala', to_char(current_date - 15, 'YYYY-MM-DD')
      ),
      portal_enabled = true,
      portal_invite_code = coalesce(nullif(portal_invite_code, ''), 'SOFIA-2026'),
      portal_invite_expires_at = greatest(coalesce(portal_invite_expires_at, now()), now() + interval '30 days')
    where id = v_sofia_id;
  end if;

  if v_has_portal_email then
    execute 'update public.clients set portal_email = $1 where id = $2 and coalesce(trim(portal_email), '''') = '''''
    using 'sofia.mendoza@example.com', v_sofia_id;
  end if;

  -- ===========================================================================
  -- 3. CLIENTE POTENCIAL DE EJEMPLO (Pestaña Potenciales + Conversión + Conflictos)
  -- ===========================================================================
  select id into v_potential_id
  from public.clients
  where user_id = v_user_id
    and (upper(tax_id) = 'B91845230' or full_name = 'Construcciones Guadalete Sur S.L.')
  limit 1;

  if v_potential_id is null then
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
      referral_source,
      tags,
      custom_fields
    )
    values (
      v_user_id,
      'Construcciones Guadalete Sur S.L.',
      'company',
      'B91845230',
      'administracion@guadaletesur.example.com',
      '954 802 190',
      'Pol. Ind. Calonge, C/ Metalurgia 11',
      'Sevilla',
      'potential',
      false,
      'Consulta inicial sobre reclamación de certificaciones de obra pendientes (28.400 €). Pendiente firma de RGPD y aceptación de hoja de encargo.',
      'Búsqueda web / Google',
      array['Pendiente presupuesto', 'Empresa'],
      jsonb_build_object(
        'modalidad_encargo', 'Consulta previa',
        'aseguradora_defensa', false
      )
    )
    returning id into v_potential_id;
  end if;

  -- ===========================================================================
  -- 4. FILTRO GUARDADO A UN CLIC
  -- ===========================================================================
  if not exists (
    select 1 from public.client_saved_filters
    where user_id = v_user_id and name = 'Clientes VIP'
  ) then
    insert into public.client_saved_filters (user_id, name, filter_payload)
    values (
      v_user_id,
      'Clientes VIP',
      jsonb_build_object('tab', 'clients', 'tagFilter', 'VIP')
    );
  end if;

  -- ===========================================================================
  -- 5. CONTACTOS PROFESIONALES RELACIONADOS (para Contactos + Conflicto 3 columnas)
  -- ===========================================================================
  if not exists (
    select 1 from public.contacts
    where user_id = v_user_id and full_name = 'Promotora Bahía Sur S.A.'
  ) then
    insert into public.contacts (
      user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
    )
    values (
      v_user_id,
      'parte_contraria',
      'Promotora Bahía Sur S.A.',
      'Promotora inmobiliaria',
      '',
      'A41908214',
      'juridico@bahiasur.example.com',
      '954 310 440',
      'Sevilla',
      'Parte demandada en el asunto de vicios constructivos de Sofía Mendoza Salgado. Útil para probar el comprobador de conflicto de intereses.'
    );
  end if;

  if not exists (
    select 1 from public.contacts
    where user_id = v_user_id and full_name = 'Isabel Navarro Quintero'
  ) then
    insert into public.contacts (
      user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes
    )
    values (
      v_user_id,
      'procurador',
      'Isabel Navarro Quintero',
      'Navarro Procuradores Sevilla',
      'ICPSE-1408',
      '',
      'inavarro.procuradora@example.com',
      '619 402 881',
      'Sevilla',
      'Procuradora designada en el procedimiento ordinario de Sofía Mendoza Salgado.'
    );
  end if;

  -- ===========================================================================
  -- 6. EXPEDIENTE COMPLETO VINCULADO A SOFÍA MENDOZA SALGADO
  -- ===========================================================================
  select id into v_matter_id
  from public.matters
  where user_id = v_user_id
    and client_id = v_sofia_id
    and title = 'Reclamación por vicios constructivos vivienda Avda. Buhaira'
  limit 1;

  if v_matter_id is null then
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
      v_sofia_id,
      v_ref,
      'Reclamación por vicios constructivos vivienda Avda. Buhaira',
      'civil',
      'en_tramite',
      'Juzgado de Primera Instancia n.º 14 de Sevilla',
      '584/2026',
      '4109142120260008841',
      'Promotora Bahía Sur S.A.',
      'D. Ignacio Morales Pardo',
      'Isabel Navarro Quintero',
      'Audiencia previa señalada',
      'Reclamación de reparación e indemnización (19.850 €) por filtraciones en cubierta y defectos de aislamiento acústico al amparo del art. 17 LOE.'
    )
    returning id into v_matter_id;

    if v_has_matter_ext then
      execute $q$
        update public.matters
        set
          subject_area = 'Defectos constructivos (LOE)',
          procedure_type = 'Juicio Ordinario',
          client_position = 'Demandante / Actor',
          claim_amount = 19850,
          fee_type = 'fijo',
          fee_amount = 2400,
          engagement_status = 'firmada',
          ai_facts = 'Vivienda entregada en junio de 2024. Informe pericial del arquitecto Fernando Molina acredita filtraciones en terraza comunitaria y puente térmico valorados en 19.850 €.',
          ai_strategy = 'Sostener responsabilidad solidaria de promotora y constructora ex art. 17.3 LOE; solicitar ratificación pericial en juicio y costas.',
          ai_instructions = 'Tono claro y tranquilizador al comunicar novedades a Sofía; precisión técnica procesal en escritos al Juzgado.'
        where id = $1
      $q$ using v_matter_id;
    end if;
  end if;

  -- ===========================================================================
  -- 7. ACTUACIONES Y PLAZO DEL EXPEDIENTE
  -- ===========================================================================
  if v_matter_id is not null and not exists (
    select 1 from public.matter_activities where matter_id = v_matter_id
  ) then
    insert into public.matter_activities (
      user_id, matter_id, activity_type, title, body, created_by_ai, visible_to_client, occurred_at
    )
    values
      (
        v_user_id,
        v_matter_id,
        'escrito',
        'Presentada demanda de juicio ordinario por LexNET',
        'Se aporta informe pericial arquitectónico, requerimiento burofax previo y presupuestos de reparación.',
        false,
        true,
        now() - interval '12 days'
      ),
      (
        v_user_id,
        v_matter_id,
        'resolucion',
        'Decreto de admisión a trámite y emplazamiento',
        'El Juzgado admite la demanda y concede 20 días hábiles a Promotora Bahía Sur S.A. para contestar.',
        false,
        true,
        now() - interval '5 days'
      ),
      (
        v_user_id,
        v_matter_id,
        'nota',
        'Nota interna: preparar minuta de prueba para audiencia previa',
        'Recordar proponer interrogatorio del administrador de la promotora y ratificación del perito Fernando Molina.',
        false,
        false,
        now() - interval '2 days'
      );
  end if;

  if v_matter_id is not null and not exists (
    select 1 from public.deadlines where matter_id = v_matter_id
  ) then
    insert into public.deadlines (
      user_id, matter_id, title, item_type, due_date, priority, status, notes, visible_to_client
    )
    values (
      v_user_id,
      v_matter_id,
      'Presentar nota de prueba previa a Audiencia Previa',
      'plazo',
      current_date + 6,
      'alta',
      'pendiente',
      'Coordinar con la procuradora Isabel Navarro y el perito antes del señalamiento.',
      true
    );
  end if;

  -- ===========================================================================
  -- 8. HISTORIAL DE MENSAJES MULTICANAL (Portal, WhatsApp, Email y Nota)
  -- ===========================================================================
  if not exists (
    select 1 from public.client_messages where client_id = v_sofia_id
  ) then
    insert into public.client_messages (
      user_id, client_id, matter_id, sender_role, channel, body, read_by_lawyer, read_by_client, created_at
    )
    values
      (
        v_user_id,
        v_sofia_id,
        v_matter_id,
        'lawyer',
        'email',
        'Buenos días Sofía, te confirmamos la recepción de la escritura de compraventa y las facturas de reparación provisional.',
        true,
        true,
        now() - interval '9 days'
      ),
      (
        v_user_id,
        v_sofia_id,
        v_matter_id,
        'lawyer',
        'whatsapp',
        'Avisada por WhatsApp de que el Juzgado ya ha dictado el decreto de admisión a trámite.',
        true,
        true,
        now() - interval '4 days'
      ),
      (
        v_user_id,
        v_sofia_id,
        v_matter_id,
        'lawyer',
        'portal',
        'Hola Sofía, hemos subido el estado actualizado de tu expediente al portal. En cuanto recibamos la contestación de la promotora te avisaremos para revisarla juntos.',
        true,
        true,
        now() - interval '3 days'
      ),
      (
        v_user_id,
        v_sofia_id,
        v_matter_id,
        'client',
        'portal',
        '¡Muchas gracias Pedro! Hoy han vuelto a salir manchas de humedad en el techo del salón tras la lluvia. ¿Subo las fotos nuevas aquí o te las mando por correo?',
        false,
        true,
        now() - interval '5 hours'
      ),
      (
        v_user_id,
        v_sofia_id,
        v_matter_id,
        'lawyer',
        'nota',
        'Llamada telefónica de 10 min: se le explica cómo aportar fotos fechadas para ampliar el anexo pericial.',
        true,
        true,
        now() - interval '2 hours'
      );
  end if;

  -- ===========================================================================
  -- 9. FACTURAS Y PROVISIONES VISIBLES EN /portal/facturas (requiere migración 006+008)
  -- ===========================================================================
  if v_matter_id is not null and v_has_finance_portal then
    if not exists (
      select 1 from public.matter_finance_entries where matter_id = v_matter_id
    ) then
      insert into public.matter_finance_entries (
        user_id, matter_id, entry_type, concept, entry_date, minutes, hourly_rate, amount, billable, billed, invoice_ref, portal_status
      )
      values
        (
          v_user_id,
          v_matter_id,
          'provision',
          'Provisión de fondos inicial para interposición de demanda ordinaria',
          current_date - 14,
          0,
          0,
          800.00,
          true,
          true,
          'PROV-2026-014',
          'cobrada'
        ),
        (
          v_user_id,
          v_matter_id,
          'tiempo',
          'Estudio de viabilidad, burofax previo y redacción de demanda de juicio ordinario (art. 17 LOE)',
          current_date - 5,
          480,
          125.00,
          1000.00,
          true,
          true,
          'FAC-2026-042',
          'emitida'
        ),
        (
          v_user_id,
          v_matter_id,
          'gasto',
          'Suplido de copia compulsada y diligencias de requerimiento fehaciente',
          current_date - 5,
          0,
          0,
          200.00,
          true,
          true,
          'FAC-2026-042',
          'emitida'
        ),
        (
          v_user_id,
          v_matter_id,
          'tiempo',
          'Borrador interno: preparación audiencia previa (NO debe verse en el portal)',
          current_date - 1,
          90,
          125.00,
          187.50,
          true,
          false,
          '',
          'borrador'
        );
    end if;
  end if;

  -- ===========================================================================
  -- 10. DOCUMENTOS PARA FIRMAR EN /portal/firmas Y /firmar/[token] (migración 008)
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
    values (
      v_user_id,
      v_sofia_id,
      v_matter_id,
      'Hoja de encargo profesional — Reclamación vicios constructivos',
      'hoja_encargo',
      E'HOJA DE ENCARGO PROFESIONAL\n\nCliente: Sofía Mendoza Salgado (DNI 47832195S)\nDomicilio: Avda. de la Buhaira 24, 4.º B, Sevilla\n\n1. OBJETO DEL ENCARGO\nDirección jurídica en procedimiento ordinario frente a Promotora Bahía Sur S.A. por defectos constructivos y filtraciones al amparo del artículo 17 de la Ley de Ordenación de la Edificación (cuantía: 19.850 €).\n\n2. HONORARIOS PACTADOS\nHonorarios fijos de 2.400,00 € (IVA no incluido), a descontar la provisión inicial de 800,00 € ya ingresada.\n\n3. PROTECCIÓN DE DATOS Y SECRETO PROFESIONAL\nTratamiento conforme al RGPD y al Estatuto General de la Abogacía Española.',
      2400.00,
      'pendiente',
      'demo-firma-sofia-2026'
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
      v_sofia_id,
      v_matter_id,
      'Autorización de representación y consentimiento RGPD',
      'autorizacion',
      E'AUTORIZACIÓN Y CONSENTIMIENTO INFORMADO (RGPD)\n\nD.ª Sofía Mendoza Salgado (DNI 47832195S) autoriza al despacho para el tratamiento de sus datos personales y la gestión telemática de su expediente en el Portal del Cliente de Lexora.',
      null,
      'firmado',
      'demo-rgpd-sofia-2026',
      'Sofía Mendoza Salgado',
      '47832195S',
      'sofia.mendoza@example.com',
      'a8f5f167f44f4964e6c998dee827110c4b2f8d3c9a120b7e6d543210abcdef12',
      now() - interval '14 days'
    )
    on conflict (public_token) do nothing;
  end if;

  -- ===========================================================================
  -- 11. VINCULACIÓN AUTOMÁTICA SI YA EXISTE sofia.mendoza@example.com EN AUTH
  -- ===========================================================================
  select id into v_portal_uid
  from auth.users
  where lower(email) = 'sofia.mendoza@example.com'
  limit 1;

  if v_portal_uid is not null then
    update public.profiles
    set
      role = 'client',
      first_name = 'Sofía',
      last_name = 'Mendoza Salgado',
      full_name = 'Sofía Mendoza Salgado'
    where id = v_portal_uid;

    update public.clients
    set
      portal_user_id = v_portal_uid,
      portal_enabled = true,
      portal_activated_at = coalesce(portal_activated_at, now())
    where id = v_sofia_id;

    raise notice '[OK] Cuenta auth sofia.mendoza@example.com vinculada automáticamente al Portal del Cliente de pedro@example.com.';
  else
    raise notice '[OK] Ficha de "Sofía Mendoza Salgado" lista. Para entrar a /portal, actívala en /login (pestaña Cliente) con el código SOFIA-2026, o crea sofia.mendoza@example.com en Supabase Auth y vuelve a ejecutar este SQL.';
  end if;
end;
$$;
