-- =============================================================================
-- Lexora — Datos ficticios de ejemplo para el módulo ampliado de Clientes
-- (Contactos, Etiquetas, Campos propios, Filtros guardados y Mensajes del portal)
-- Requiere haber ejecutado antes: 005_clients_complete.sql y demo_data_pedro.sql
-- 100 % idempotente para el usuario pedro@example.com.
-- =============================================================================

do $$
declare
  v_user_id uuid;
  v_alba_id uuid;
  v_talleres_id uuid;
  v_lucia_id uuid;
begin
  select id into v_user_id
  from auth.users
  where lower(email) = 'pedro@example.com'
  limit 1;

  if v_user_id is null then
    raise exception 'No se encontró pedro@example.com en auth.users.';
  end if;

  -- 1. Campos propios del despacho (hasta 40)
  insert into public.client_custom_fields (user_id, field_key, label, field_type, options, position)
  values
    (v_user_id, 'modalidad_encargo', 'Modalidad de encargo', 'select', array['Hoja cerrada', 'Iguala mensual', 'Turno particular', 'Consulta previa'], 1),
    (v_user_id, 'aseguradora_defensa', 'Cobertura defensa jurídica', 'boolean', '{}', 2),
    (v_user_id, 'limite_poliza_eur', 'Límite póliza (€)', 'number', '{}', 3)
  on conflict (user_id, field_key) do nothing;

  -- 2. Enriquecer clientes existentes con etiquetas, «Cómo nos conoció» y campos propios
  update public.clients
  set
    referral_source = 'Recomendación de antiguo cliente',
    tags = array['VIP', 'Portal activo'],
    custom_fields = jsonb_build_object('modalidad_encargo', 'Hoja cerrada', 'aseguradora_defensa', true, 'limite_poliza_eur', 3000)
  where user_id = v_user_id and full_name = 'Alba Serrano Domínguez' and cardinality(tags) = 0;

  update public.clients
  set
    referral_source = 'Asesoría fiscal colaboradora',
    tags = array['Iguala mensual', 'VIP'],
    custom_fields = jsonb_build_object('modalidad_encargo', 'Iguala mensual', 'aseguradora_defensa', false)
  where user_id = v_user_id and full_name = 'Talleres Guadalquivir S.L.' and cardinality(tags) = 0;

  update public.clients
  set
    referral_source = 'Búsqueda web / Google',
    tags = array['Pendiente presupuesto'],
    custom_fields = jsonb_build_object('modalidad_encargo', 'Consulta previa')
  where user_id = v_user_id and status = 'potential' and referral_source = '';

  -- 3. Filtros guardados a un clic
  if not exists (select 1 from public.client_saved_filters where user_id = v_user_id) then
    insert into public.client_saved_filters (user_id, name, filter_payload)
    values
      (v_user_id, 'Clientes VIP', jsonb_build_object('tab', 'clients', 'tagFilter', 'VIP')),
      (v_user_id, 'Empresas sin RGPD', jsonb_build_object('tab', 'clients', 'typeFilter', 'company', 'rgpdFilter', 'unsigned'));
  end if;

  -- 4. Contactos del despacho (procuradores, peritos, contrarios, juzgados y notarios)
  if not exists (select 1 from public.contacts where user_id = v_user_id) then
    insert into public.contacts (user_id, contact_type, full_name, organization, bar_number, tax_id, email, phone, city, notes)
    values
      (v_user_id, 'procurador', 'Carmen Ortiz Luna', 'Procuraduría Ortiz & Asociados', 'ICPSE-1142', '28741039V', 'cortiz.procuradora@example.com', '610 228 941', 'Sevilla', 'Procuradora habitual en Civil, Familia y Contencioso en Sevilla.'),
      (v_user_id, 'procurador', 'Antonio Salas Gil', 'Despacho Salas Procuradores', 'ICPSE-0894', '31620498Q', 'asalas.procurador@example.com', '629 514 803', 'Sevilla', 'Procurador habitual en Mercantil y Córdoba.'),
      (v_user_id, 'perito', 'Fernando Molina Vázquez', 'Gabinete Pericial Arquitectónico Sur', 'COAS-3819', '45129083M', 'fmolina.perito@example.com', '654 118 390', 'Sevilla', 'Arquitecto perito judicial experto en patologías LOE y humedades.'),
      (v_user_id, 'perito', 'Dr. Luis Esteban Romero', 'Valoración Médica Corporal S.L.', 'ICOMSE-9412', 'B90241076', 'lesteban.peritomedico@example.com', '954 612 088', 'Sevilla', 'Perito médico valorador del daño corporal y baremo tráfico.'),
      (v_user_id, 'abogado_contrario', 'Roberto Castillo Vega', 'Castillo & Vega Abogados', 'ICASEV-6102', '', 'rcastillo.abogado@example.com', '954 219 730', 'Sevilla', 'Letrado de Hostelería Sol del Sur S.L. en exp. 2026/0011.'),
      (v_user_id, 'parte_contraria', 'Hostelería Sol del Sur S.L.', 'Arrendataria local C/ Betis', '', 'B91420380', '', '954 009 412', 'Sevilla', 'Parte demandada en juicio verbal de desahucio 2026/0011.'),
      (v_user_id, 'juzgado', 'Juzgado de Primera Instancia nº 6 de Sevilla', 'Ciudad de la Justicia — Prado de San Sebastián', '', '', 'instancia6.sevilla@example.com', '955 005 160', 'Sevilla', 'Horario de atención a profesionales de 09:00 a 14:00 h.'),
      (v_user_id, 'notario', 'Notaría D. Jaime Alarcón Mendoza', 'Ilustre Colegio Notarial de Andalucía', '', '', 'notaria.alarcon@example.com', '954 221 805', 'Sevilla', 'Poderes para pleitos, actas de presencia y protocolizaciones.');
  end if;

  -- 5. Historial de mensajes / Conversación del portal
  select id into v_alba_id from public.clients where user_id = v_user_id and full_name = 'Alba Serrano Domínguez' limit 1;
  select id into v_talleres_id from public.clients where user_id = v_user_id and full_name = 'Talleres Guadalquivir S.L.' limit 1;

  if v_alba_id is not null and not exists (select 1 from public.client_messages where client_id = v_alba_id) then
    insert into public.client_messages (user_id, client_id, sender_role, channel, body, read_by_lawyer, read_by_client, created_at)
    values
      (v_user_id, v_alba_id, 'lawyer', 'portal', 'Buenas tardes Alba, ya hemos remitido el borrador actualizado del convenio regulador a la letrada contraria. Te avisaré por aquí en cuanto recibamos su conformidad.', true, true, now() - interval '4 days'),
      (v_user_id, v_alba_id, 'client', 'portal', 'Muchas gracias Pedro. ¿Necesitas que te envíe los recibos del comedor escolar de este trimestre para adjuntarlos?', false, true, now() - interval '1 day'),
      (v_user_id, v_alba_id, 'lawyer', 'whatsapp', 'Confirmada por WhatsApp recepción del certificado de empadronamiento actualizado.', true, true, now() - interval '6 days');
  end if;

  if v_talleres_id is not null and not exists (select 1 from public.client_messages where client_id = v_talleres_id) then
    insert into public.client_messages (user_id, client_id, sender_role, channel, body, read_by_lawyer, read_by_client, created_at)
    values
      (v_user_id, v_talleres_id, 'lawyer', 'email', 'Enviado por correo listado de albaranes y facturas que necesitamos aportar junto con el dictamen pericial.', true, true, now() - interval '3 days');
  end if;

  raise notice '[OK] Datos del módulo ampliado de Clientes cargados para pedro@example.com.';
end;
$$;
