-- =====================================================================
-- ONLINE REZERVACE JEŘÁBŮ – rezervační logika, triggery, RPC funkce
-- Chybové kódy (text výjimky) mapuje aplikace na české hlášky:
--   SLOT_UNAVAILABLE, SLOT_BLOCKED, OUTSIDE_OPERATING_HOURS, INVALID_TIME,
--   DATE_IN_PAST, DATE_TOO_FAR, CRANE_NOT_FOUND, COMPANY_NOT_FOUND,
--   COMPANY_REQUIRED, RESERVATION_CONFLICT, INVALID_TRANSITION,
--   NOT_FOUND, FORBIDDEN, RANGE_TOO_LARGE
-- =====================================================================

-- ---------------------------------------------------------------------
-- Pomocné funkce
-- ---------------------------------------------------------------------
create or replace function public.hour_to_time(p_hour integer)
returns time
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when p_hour = 24 then time '24:00' else make_time(p_hour, 0, 0) end;
$$;

-- Aktuální místní čas v Praze (správně řeší letní/zimní čas)
create or replace function public.prague_now()
returns timestamp
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Europe/Prague');
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admin_users a where a.id = auth.uid());
$$;

-- Zámek na kombinaci jeřáb + den. Serializuje souběžné kontroly
-- "rezervace vs. blokace" (mezi dvěma tabulkami nelze použít constraint).
create or replace function public.lock_crane_day(p_crane_id integer, p_date date)
returns void
language sql
volatile
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('crane-day:' || p_crane_id || ':' || p_date, 0));
$$;

-- ---------------------------------------------------------------------
-- Trigger: validace rezervace (provozní doba, blokace, aktivní jeřáb)
-- ---------------------------------------------------------------------
create or replace function public.reservations_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.app_settings%rowtype;
  v_active boolean;
  v_changed boolean;
begin
  new.updated_at := now();

  if new.status not in ('pending', 'approved') then
    return new;
  end if;

  v_changed := tg_op = 'INSERT'
    or old.status not in ('pending', 'approved')
    or new.crane_id is distinct from old.crane_id
    or new.date is distinct from old.date
    or new.start_time is distinct from old.start_time
    or new.end_time is distinct from old.end_time;

  if not v_changed then
    return new;
  end if;

  select * into s from public.app_settings where id;
  if new.start_time::interval < make_interval(hours => s.open_hour)
     or new.end_time::interval > make_interval(hours => s.close_hour) then
    raise exception 'OUTSIDE_OPERATING_HOURS' using errcode = 'P0001';
  end if;

  select c.active into v_active from public.cranes c where c.id = new.crane_id;
  if v_active is distinct from true then
    raise exception 'CRANE_NOT_FOUND' using errcode = 'P0001';
  end if;

  perform public.lock_crane_day(new.crane_id, new.date);

  if exists (
    select 1 from public.blocked_slots b
    where b.crane_id = new.crane_id
      and b.period && tsrange(new.date + new.start_time, new.date + new.end_time, '[)')
  ) then
    raise exception 'SLOT_BLOCKED' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger reservations_validate_trg
  before insert or update on public.reservations
  for each row execute function public.reservations_validate();

-- ---------------------------------------------------------------------
-- Trigger: blokace nesmí překrýt aktivní rezervaci
-- ---------------------------------------------------------------------
create or replace function public.blocked_slots_validate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_numbers text;
begin
  perform public.lock_crane_day(new.crane_id, new.date);

  select string_agg(r.reservation_number, ', ' order by r.start_time)
    into v_numbers
  from public.reservations r
  where r.crane_id = new.crane_id
    and r.status in ('pending', 'approved')
    and r.period && tsrange(new.date + new.start_time, new.date + new.end_time, '[)');

  if v_numbers is not null then
    raise exception 'RESERVATION_CONFLICT'
      using errcode = 'P0001', detail = v_numbers;
  end if;
  return new;
end;
$$;

create trigger blocked_slots_validate_trg
  before insert or update on public.blocked_slots
  for each row execute function public.blocked_slots_validate();

-- ---------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger companies_touch_trg before update on public.companies
  for each row execute function public.touch_updated_at();
create trigger app_settings_touch_trg before update on public.app_settings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Audit
-- ---------------------------------------------------------------------
create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return new;
  end if;
  insert into public.audit_log (actor_id, actor_email, action, entity, entity_id, old_data, new_data)
  values (
    auth.uid(),
    nullif(coalesce(auth.jwt() ->> 'email', ''), ''),
    lower(tg_op),
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id'),
    v_old,
    v_new
  );
  return coalesce(new, old);
end;
$$;

create trigger reservations_audit_trg after insert or update or delete on public.reservations
  for each row execute function public.audit_trigger();
create trigger companies_audit_trg after insert or update or delete on public.companies
  for each row execute function public.audit_trigger();
create trigger company_requests_audit_trg after insert or update or delete on public.company_requests
  for each row execute function public.audit_trigger();
create trigger blocked_slots_audit_trg after insert or update or delete on public.blocked_slots
  for each row execute function public.audit_trigger();
create trigger app_settings_audit_trg after update on public.app_settings
  for each row execute function public.audit_trigger();
create trigger admin_users_audit_trg after insert or update or delete on public.admin_users
  for each row execute function public.audit_trigger();
create trigger cranes_audit_trg after insert or update or delete on public.cranes
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------
-- Interní: vyřešení firmy (existující / návrh nové)
-- ---------------------------------------------------------------------
create or replace function public._resolve_company(
  p_company_id uuid,
  p_company_name text,
  p_contact_person text,
  p_phone text,
  p_email text,
  p_create_directly boolean,
  out company_id uuid,
  out company_request_id uuid,
  out company_name text,
  out request_created boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm text;
begin
  request_created := false;

  if p_company_id is not null then
    select c.id, c.name into company_id, company_name from public.companies c where c.id = p_company_id;
    if company_id is null then
      raise exception 'COMPANY_NOT_FOUND' using errcode = 'P0001';
    end if;
    return;
  end if;

  v_norm := public.normalize_name(p_company_name);
  if char_length(v_norm) < 2 then
    raise exception 'COMPANY_REQUIRED' using errcode = 'P0001';
  end if;

  -- existuje firma se stejným názvem -> použij ji (zabrání duplicitám)
  select c.id, c.name into company_id, company_name from public.companies c where c.name_normalized = v_norm;
  if company_id is not null then
    return;
  end if;

  if p_create_directly then
    insert into public.companies (name, contact_person, phone, email)
    values (btrim(p_company_name), coalesce(p_contact_person, ''), coalesce(p_phone, ''), coalesce(p_email, ''))
    on conflict (name_normalized) do nothing
    returning id, name into company_id, company_name;
    if company_id is null then
      select c.id, c.name into company_id, company_name from public.companies c where c.name_normalized = v_norm;
    end if;
    return;
  end if;

  -- existuje čekající návrh se stejným názvem -> připoj se k němu
  insert into public.company_requests (name, contact_person, phone, email)
  values (btrim(p_company_name), coalesce(p_contact_person, ''), coalesce(p_phone, ''), coalesce(p_email, ''))
  on conflict (name_normalized) where status = 'pending' do nothing
  returning id, name into company_request_id, company_name;

  if company_request_id is not null then
    request_created := true;
  else
    select r.id, r.name into company_request_id, company_name
    from public.company_requests r
    where r.name_normalized = v_norm and r.status = 'pending';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Interní: vytvoření rezervace (jedna transakce)
-- ---------------------------------------------------------------------
create or replace function public._insert_reservation(
  p_crane_id integer,
  p_date date,
  p_start_hour integer,
  p_end_hour integer,
  p_company_id uuid,
  p_company_name text,
  p_contact_person text,
  p_phone text,
  p_email text,
  p_customer_note text,
  p_idempotency_key uuid,
  p_source text,
  p_status public.reservation_status,
  p_admin_note text,
  p_actor uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.reservations%rowtype;
  v_row public.reservations%rowtype;
  v_company record;
begin
  if p_start_hour is null or p_end_hour is null
     or p_start_hour < 0 or p_end_hour > 24 or p_start_hour >= p_end_hour then
    raise exception 'INVALID_TIME' using errcode = 'P0001';
  end if;

  -- ochrana proti opakovanému odeslání formuláře
  if p_idempotency_key is not null then
    select * into v_existing from public.reservations where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'id', v_existing.id, 'reservation_number', v_existing.reservation_number,
        'status', v_existing.status, 'created', false, 'company_request_created', false);
    end if;
  end if;

  select * into v_company from public._resolve_company(
    p_company_id, p_company_name, p_contact_person, p_phone, p_email, p_source = 'admin');

  begin
    insert into public.reservations (
      crane_id, company_id, company_request_id, company_name, contact_person, phone, email,
      date, start_time, end_time, status, customer_note, admin_note, source, idempotency_key,
      created_by, decided_at)
    values (
      p_crane_id, v_company.company_id, v_company.company_request_id, v_company.company_name,
      btrim(p_contact_person), btrim(p_phone), lower(btrim(p_email)),
      p_date, public.hour_to_time(p_start_hour), public.hour_to_time(p_end_hour), p_status,
      coalesce(p_customer_note, ''), coalesce(p_admin_note, ''), p_source, p_idempotency_key,
      p_actor, case when p_status = 'approved' then now() end)
    returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'SLOT_UNAVAILABLE' using errcode = 'P0001';
    when unique_violation then
      -- souběžné dvojí odeslání se stejným klíčem
      select * into v_existing from public.reservations where idempotency_key = p_idempotency_key;
      if found then
        return jsonb_build_object(
          'id', v_existing.id, 'reservation_number', v_existing.reservation_number,
          'status', v_existing.status, 'created', false, 'company_request_created', false);
      end if;
      raise;
    when foreign_key_violation then
      raise exception 'CRANE_NOT_FOUND' using errcode = 'P0001';
  end;

  return jsonb_build_object(
    'id', v_row.id, 'reservation_number', v_row.reservation_number, 'status', v_row.status,
    'created', true, 'company_request_created', coalesce(v_company.request_created, false));
end;
$$;

-- ---------------------------------------------------------------------
-- VEŘEJNÉ: vytvoření žádosti o rezervaci (volá pouze server – service_role)
-- ---------------------------------------------------------------------
create or replace function public.public_create_reservation(
  p_crane_id integer,
  p_date date,
  p_start_hour integer,
  p_end_hour integer,
  p_company_id uuid,
  p_company_name text,
  p_contact_person text,
  p_phone text,
  p_email text,
  p_customer_note text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public.prague_now();
  v_max integer;
begin
  select max_days_ahead into v_max from public.app_settings where id;

  if p_date < v_now::date
     or (p_date = v_now::date and p_start_hour <= extract(hour from v_now)::int) then
    raise exception 'DATE_IN_PAST' using errcode = 'P0001';
  end if;
  if p_date > v_now::date + v_max then
    raise exception 'DATE_TOO_FAR' using errcode = 'P0001';
  end if;

  return public._insert_reservation(
    p_crane_id, p_date, p_start_hour, p_end_hour, p_company_id, p_company_name,
    p_contact_person, p_phone, p_email, p_customer_note, p_idempotency_key,
    'public', 'pending', '', null);
end;
$$;

-- ---------------------------------------------------------------------
-- ADMIN: ruční vytvoření rezervace
-- ---------------------------------------------------------------------
create or replace function public.admin_create_reservation(
  p_crane_id integer,
  p_date date,
  p_start_hour integer,
  p_end_hour integer,
  p_company_id uuid,
  p_company_name text,
  p_contact_person text,
  p_phone text,
  p_email text,
  p_customer_note text,
  p_admin_note text,
  p_status public.reservation_status
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'approved') then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;
  return public._insert_reservation(
    p_crane_id, p_date, p_start_hour, p_end_hour, p_company_id, p_company_name,
    p_contact_person, p_phone, p_email, p_customer_note, null,
    'admin', p_status, p_admin_note, auth.uid());
end;
$$;

-- ---------------------------------------------------------------------
-- ADMIN: změna stavu (schválit / zamítnout / zrušit)
-- Zamítnuté a zrušené rezervace automaticky uvolní sloty, protože
-- exclusion constraint i kontroly se týkají jen pending/approved.
-- ---------------------------------------------------------------------
create or replace function public.admin_set_reservation_status(
  p_id uuid,
  p_status public.reservation_status,
  p_message text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.reservations%rowtype;
  v_prev public.reservation_status;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_row from public.reservations where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  v_prev := v_row.status;

  if not (
    (v_prev = 'pending'  and p_status in ('approved', 'rejected', 'cancelled')) or
    (v_prev = 'approved' and p_status in ('cancelled'))
  ) then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;

  update public.reservations
     set status = p_status,
         decision_message = coalesce(nullif(btrim(p_message), ''), decision_message),
         decided_at = now()
   where id = p_id
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'previous_status', v_prev);
end;
$$;

-- ---------------------------------------------------------------------
-- ADMIN: úprava rezervace (termín, kontakty, poznámky)
-- ---------------------------------------------------------------------
create or replace function public.admin_update_reservation(
  p_id uuid,
  p_crane_id integer,
  p_date date,
  p_start_hour integer,
  p_end_hour integer,
  p_company_id uuid,
  p_contact_person text,
  p_phone text,
  p_email text,
  p_customer_note text,
  p_admin_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.reservations%rowtype;
  v_company_name text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_start_hour is null or p_end_hour is null
     or p_start_hour < 0 or p_end_hour > 24 or p_start_hour >= p_end_hour then
    raise exception 'INVALID_TIME' using errcode = 'P0001';
  end if;

  select * into v_row from public.reservations where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;

  if p_company_id is not null then
    select name into v_company_name from public.companies where id = p_company_id;
    if v_company_name is null then
      raise exception 'COMPANY_NOT_FOUND' using errcode = 'P0001';
    end if;
  end if;

  begin
    update public.reservations set
      crane_id       = p_crane_id,
      date           = p_date,
      start_time     = public.hour_to_time(p_start_hour),
      end_time       = public.hour_to_time(p_end_hour),
      company_id     = coalesce(p_company_id, company_id),
      company_request_id = case when p_company_id is not null then null else company_request_id end,
      company_name   = coalesce(v_company_name, company_name),
      contact_person = btrim(p_contact_person),
      phone          = btrim(p_phone),
      email          = lower(btrim(p_email)),
      customer_note  = coalesce(p_customer_note, customer_note),
      admin_note     = coalesce(p_admin_note, admin_note)   -- null = beze změny
    where id = p_id
    returning * into v_row;
  exception
    when exclusion_violation then
      raise exception 'SLOT_UNAVAILABLE' using errcode = 'P0001';
  end;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status);
end;
$$;

-- ---------------------------------------------------------------------
-- ADMIN: blokace hodin / dne / období / servisní odstávky
-- ---------------------------------------------------------------------
create or replace function public.admin_block_slots(
  p_crane_ids integer[],
  p_date_from date,
  p_date_to date,
  p_start_hour integer,
  p_end_hour integer,
  p_reason text,
  p_block_type public.block_type
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid := gen_random_uuid();
  v_count integer := 0;
  v_crane integer;
  v_day date;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_start_hour is null or p_end_hour is null
     or p_start_hour < 0 or p_end_hour > 24 or p_start_hour >= p_end_hour then
    raise exception 'INVALID_TIME' using errcode = 'P0001';
  end if;
  if p_date_to < p_date_from or p_date_to - p_date_from > 366 then
    raise exception 'RANGE_TOO_LARGE' using errcode = 'P0001';
  end if;
  if coalesce(array_length(p_crane_ids, 1), 0) = 0 then
    raise exception 'CRANE_NOT_FOUND' using errcode = 'P0001';
  end if;

  -- pevné pořadí zamykání (jeřáb, den) => žádné deadlocky
  for v_crane in select distinct unnest(p_crane_ids) order by 1 loop
    for v_day in select d::date from generate_series(p_date_from, p_date_to, interval '1 day') d loop
      insert into public.blocked_slots (crane_id, date, start_time, end_time, reason, block_type, group_id, created_by)
      values (v_crane, v_day, public.hour_to_time(p_start_hour), public.hour_to_time(p_end_hour),
              coalesce(p_reason, ''), p_block_type, v_group, auth.uid());
      v_count := v_count + 1;
    end loop;
  end loop;

  return jsonb_build_object('group_id', v_group, 'count', v_count);
end;
$$;

-- ---------------------------------------------------------------------
-- ADMIN: schválení / zamítnutí návrhu firmy
-- ---------------------------------------------------------------------
create or replace function public.admin_approve_company_request(
  p_id uuid,
  p_name text default null,
  p_contact_person text default null,
  p_phone text default null,
  p_email text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.company_requests%rowtype;
  v_company_id uuid;
  v_company_name text;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_req from public.company_requests where id = p_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;

  v_name := btrim(coalesce(nullif(btrim(p_name), ''), v_req.name));

  select id, name into v_company_id, v_company_name
  from public.companies where name_normalized = public.normalize_name(v_name);

  if v_company_id is null then
    insert into public.companies (name, contact_person, phone, email, note)
    values (v_name,
            coalesce(p_contact_person, v_req.contact_person),
            coalesce(p_phone, v_req.phone),
            coalesce(p_email, v_req.email),
            coalesce(p_note, v_req.note))
    returning id, name into v_company_id, v_company_name;
  end if;

  update public.company_requests
     set status = 'approved', resolved_company_id = v_company_id, resolved_at = now()
   where id = p_id;

  update public.reservations
     set company_id = v_company_id, company_name = v_company_name, company_request_id = null
   where company_request_id = p_id;

  return jsonb_build_object('company_id', v_company_id, 'company_name', v_company_name);
end;
$$;

create or replace function public.admin_reject_company_request(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.company_requests
     set status = 'rejected', resolved_at = now()
   where id = p_id and status = 'pending';
  if not found then
    raise exception 'INVALID_TRANSITION' using errcode = 'P0001';
  end if;
  return jsonb_build_object('id', p_id, 'status', 'rejected');
end;
$$;

-- ---------------------------------------------------------------------
-- ADMIN: statistiky pro dashboard
-- ---------------------------------------------------------------------
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.prague_now()::date;
  v_week_start date := date_trunc('week', public.prague_now())::date; -- pondělí
  v_week_end date := v_week_start + 6;
  v_hours integer;
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select close_hour - open_hour into v_hours from public.app_settings where id;

  select jsonb_build_object(
    'today', v_today,
    'week_start', v_week_start,
    'week_end', v_week_end,
    'hours_per_day', v_hours,
    'reservations_today', (select count(*) from public.reservations
                            where date = v_today and status in ('pending', 'approved')),
    'reservations_week', (select count(*) from public.reservations
                           where date between v_week_start and v_week_end and status in ('pending', 'approved')),
    'pending', (select count(*) from public.reservations where status = 'pending'),
    'approved', (select count(*) from public.reservations where status = 'approved'),
    'rejected', (select count(*) from public.reservations where status = 'rejected'),
    'cancelled', (select count(*) from public.reservations where status = 'cancelled'),
    'companies', (select count(*) from public.companies),
    'company_requests_pending', (select count(*) from public.company_requests where status = 'pending'),
    'emails_failed', (select count(*) from public.email_logs where status = 'failed'),
    'cranes', (
      select coalesce(jsonb_agg(x order by x.sort_order), '[]'::jsonb) from (
        select c.id, c.name, c.sort_order, c.active,
          coalesce((select sum(extract(epoch from (r.end_time - r.start_time)) / 3600)
                    from public.reservations r
                    where r.crane_id = c.id and r.date = v_today and r.status = 'approved'), 0)::int as approved_hours_today,
          coalesce((select sum(extract(epoch from (r.end_time - r.start_time)) / 3600)
                    from public.reservations r
                    where r.crane_id = c.id and r.date = v_today and r.status = 'pending'), 0)::int as pending_hours_today,
          coalesce((select sum(extract(epoch from (b.end_time - b.start_time)) / 3600)
                    from public.blocked_slots b
                    where b.crane_id = c.id and b.date = v_today), 0)::int as blocked_hours_today,
          coalesce((select sum(extract(epoch from (r.end_time - r.start_time)) / 3600)
                    from public.reservations r
                    where r.crane_id = c.id and r.date between v_week_start and v_week_end
                      and r.status in ('pending', 'approved')), 0)::int as booked_hours_week
        from public.cranes c
      ) x
    )
  ) into v_result;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------
-- VEŘEJNÉ: dostupnost (pouze časy a typ obsazení – žádné osobní údaje)
-- ---------------------------------------------------------------------
create or replace function public.get_public_availability(p_from date, p_to date)
returns table (crane_id integer, date date, start_hour integer, end_hour integer, kind text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_to < p_from or p_to - p_from > 93 then
    raise exception 'RANGE_TOO_LARGE' using errcode = 'P0001';
  end if;
  return query
    select r.crane_id, r.date,
           extract(hour from r.start_time)::int,
           case when r.end_time = time '24:00' then 24 else extract(hour from r.end_time)::int end,
           r.status::text
    from public.reservations r
    join public.cranes c on c.id = r.crane_id and c.active
    where r.date between p_from and p_to and r.status in ('pending', 'approved')
    union all
    select b.crane_id, b.date,
           extract(hour from b.start_time)::int,
           case when b.end_time = time '24:00' then 24 else extract(hour from b.end_time)::int end,
           'blocked'
    from public.blocked_slots b
    join public.cranes c on c.id = b.crane_id and c.active
    where b.date between p_from and p_to;
end;
$$;

create or replace function public.get_public_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'company_name', s.company_name,
    'contact_email', s.contact_email,
    'contact_phone', s.contact_phone,
    'address', s.address,
    'open_hour', s.open_hour,
    'close_hour', s.close_hour,
    'max_days_ahead', s.max_days_ahead,
    'public_notice', s.public_notice,
    'today', public.prague_now()::date,
    'current_hour', extract(hour from public.prague_now())::int
  ) from public.app_settings s where s.id;
$$;

-- Našeptávač firem: vrací pouze ID a název (žádné kontakty)
create or replace function public.search_companies(p_query text)
returns table (id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name
  from public.companies c
  where char_length(public.normalize_name(p_query)) >= 2
    and c.name_normalized like '%' ||
        replace(replace(replace(public.normalize_name(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
  order by (c.name_normalized like replace(replace(replace(public.normalize_name(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%') desc,
           c.name
  limit 10;
$$;

-- ---------------------------------------------------------------------
-- Rate limiting (fixní okno); vrací true = požadavek povolen
-- ---------------------------------------------------------------------
create or replace function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limits (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;

  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_hits <= p_limit;
end;
$$;
