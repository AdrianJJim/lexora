-- =============================================================================
-- Lexora — Datos ficticios de ejemplo para el módulo completo de Expedientes
-- (Materia, procedimiento, cuantía, honorarios, partes, instancias, horas/gastos/
-- provisiones, memoria IA, conversación del equipo y campos propios)
-- Requiere haber ejecutado antes: 005_clients_complete.sql y 006_matters_complete.sql
-- 100 % idempotente para el usuario pedro@example.com.
-- =============================================================================

do $$
declare
  v_user_id uuid;
  v_matter_11 uuid;
  v_matter_12 uuid;
  v_procuradora_id uuid;
  v_contrario_id uuid;
  v_letrado_id uuid;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = 'pedro@example.com'
  limit 1;

  if v_user_id is null then
    raise exception 'No se encontró pedro@example.com en auth.users.';
  end if;

  -- 1. Campos propios del despacho para expedientes
  insert into public.matter_custom_fields (user_id, field_key, label, field_type, options, position)
  values
    (v_user_id, 'aseguradora_expediente', 'Aseguradora implicada', 'text', '{}', 1),
    (v_user_id, 'riesgo_procesal', 'Riesgo procesal estimado', 'select', array['Bajo', 'Medio', 'Alto'], 2),
    (v_user_id, 'turnado_colaborador', 'Derivado de colaborador', 'boolean', '{}', 3)
  on conflict (user_id, field_key) do nothing;

  -- 2. Enriquecer expedientes principales existentes
  select id into v_matter_11
  from public.matters
  where user_id = v_user_id and reference_number = '2026/0011'
  limit 1;

  select id into v_matter_12
  from public.matters
  where user_id = v_user_id and reference_number = '2026/0012'
  limit 1;

  if v_matter_11 is not null then
    update public.matters
    set
      subject_area = 'Arrendamientos urbanos y desahucio',
      procedure_type = 'Juicio verbal de desahucio y reclamación de rentas',
      client_position = 'Demandante / Actor',
      claim_amount = 14850.00,
      fee_type = 'mixto',
      fee_amount = 1800.00,
      budgeted_hours = 18,
      engagement_status = 'firmada',
      responsible_name = 'Pedro Martínez',
      ai_facts = 'Local comercial arrendado en C/ Betis (Sevilla) con impago acumulado de 6 mensualidades y suministros asimilados. Requerimiento fehaciente enviado por burofax hace 45 días sin pago ni enervación.',
      ai_strategy = 'Oponerse a cualquier intento extemporáneo de enervación invocando el requerimiento previo del art. 22.4 LEC e interesar lanzamiento en la fecha ya señalada por decreto.',
      ai_instructions = 'Cita siempre el contrato de 14/03/2023 y mantén tono procesal conciso. Recuerda desglosar rentas vencidas más las que se devenguen hasta la entrega efectiva de llaves.',
      custom_fields = jsonb_build_object('aseguradora_expediente', 'Defensa Arrendador Sur', 'riesgo_procesal', 'Bajo', 'turnado_colaborador', false)
    where id = v_matter_11;

    select id into v_procuradora_id from public.contacts where user_id = v_user_id and full_name = 'Carmen Ortiz Luna' limit 1;
    select id into v_contrario_id from public.contacts where user_id = v_user_id and full_name = 'Hostelería Sol del Sur S.L.' limit 1;
    select id into v_letrado_id from public.contacts where user_id = v_user_id and full_name = 'Roberto Castillo Vega' limit 1;

    if not exists (select 1 from public.matter_parties where matter_id = v_matter_11) then
      insert into public.matter_parties (user_id, matter_id, role, full_name, contact_id, external_reference, notes)
      values
        (v_user_id, v_matter_11, 'procurador', 'Carmen Ortiz Luna', v_procuradora_id, 'PROC-2026-88', 'Representación procesal en Sevilla.'),
        (v_user_id, v_matter_11, 'parte_contraria', 'Hostelería Sol del Sur S.L.', v_contrario_id, 'LOCAL-BETIS-14', 'Arrendataria demandada.'),
        (v_user_id, v_matter_11, 'abogado_contrario', 'Roberto Castillo Vega', v_letrado_id, '', 'Contacto para posible entrega voluntaria de llaves.');
    end if;

    if not exists (select 1 from public.matter_instances where matter_id = v_matter_11) then
      insert into public.matter_instances (user_id, matter_id, stage_type, court, case_number, is_current, started_at, notes)
      values
        (v_user_id, v_matter_11, 'primera_instancia', 'Juzgado de Primera Instancia nº 6 de Sevilla', '412/2026', true, current_date - 35, 'Admitida a trámite por decreto.');
    end if;

    if not exists (select 1 from public.matter_finance_entries where matter_id = v_matter_11) then
      insert into public.matter_finance_entries (user_id, matter_id, entry_type, concept, entry_date, minutes, hourly_rate, amount, billable, billed, invoice_ref)
      values
        (v_user_id, v_matter_11, 'provision', 'Provisión inicial de fondos a cuenta de honorarios y suplidos', current_date - 34, 0, 0, 900.00, false, true, 'PROV-2026-011'),
        (v_user_id, v_matter_11, 'tiempo', 'Estudio de contrato, burofax previo y redacción de demanda de desahucio', current_date - 30, 210, 120.00, 420.00, true, false, ''),
        (v_user_id, v_matter_11, 'tiempo', 'Revisión de decreto de admisión y conferencia con procuradora', current_date - 12, 45, 120.00, 90.00, true, false, ''),
        (v_user_id, v_matter_11, 'gasto', 'Envío de burofax con certificación de texto y acuse de recibo', current_date - 45, 0, 0, 34.80, true, false, '');
    end if;

    if not exists (select 1 from public.matter_team_notes where matter_id = v_matter_11) then
      insert into public.matter_team_notes (user_id, matter_id, author_name, body)
      values
        (v_user_id, v_matter_11, 'Pedro Martínez', 'Confirmado con procuraduría que el servicio común ya tiene fecha de notificación positiva en el local. Vigilar si consignan antes del décimo día hábil.');
    end if;
  end if;

  if v_matter_12 is not null then
    update public.matters
    set
      subject_area = 'Despido disciplinario y cantidad',
      procedure_type = 'Procedimiento de despido',
      client_position = 'Demandante / Actor',
      claim_amount = 22400.00,
      fee_type = 'cuota_litis',
      fee_amount = 15.00,
      budgeted_hours = 14,
      engagement_status = 'firmada',
      responsible_name = 'Pedro Martínez',
      custom_fields = jsonb_build_object('riesgo_procesal', 'Medio', 'turnado_colaborador', true)
    where id = v_matter_12;
  end if;

  raise notice '[OK] Datos del módulo completo de Expedientes cargados para pedro@example.com.';
end;
$$;
