-- Administrátor smí zadat rezervaci na libovolný den a čas – i mimo provozní dobu a přes blokaci.
-- Veřejné rezervace (service_role, ne admin) dál kontrolují provozní dobu.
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
  if not (public.is_admin() or new.source = 'admin')
     and (new.start_time::interval < make_interval(hours => s.open_hour)
          or new.end_time::interval > make_interval(hours => s.close_hour)) then
    raise exception 'OUTSIDE_OPERATING_HOURS' using errcode = 'P0001';
  end if;

  select c.active into v_active from public.cranes c where c.id = new.crane_id;
  if v_active is distinct from true then
    raise exception 'CRANE_NOT_FOUND' using errcode = 'P0001';
  end if;

  perform public.lock_crane_day(new.crane_id, new.date);

  if not (public.is_admin() or new.source = 'admin') and exists (
    select 1 from public.blocked_slots b
    where b.crane_id = new.crane_id
      and b.period && tsrange(new.date + new.start_time, new.date + new.end_time, '[)')
  ) then
    raise exception 'SLOT_BLOCKED' using errcode = 'P0001';
  end if;

  return new;
end;
$$;
