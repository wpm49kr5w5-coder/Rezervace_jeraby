-- Veřejný kalendář: u obsazených časů zobrazit název firmy, která má rezervaci.
-- Schválené rezervace: název firmy (aktuální název z adresáře, jinak snímek z rezervace).
-- Čekající rezervace: název jen u firmy z adresáře (ověřené administrátorem); nová, dosud
-- neschválená firma zadaná zákazníkem se veřejně nezobrazí. Blokace: bez důvodu (interní).
-- Kontaktní údaje (osoba, telefon, e-mail, poznámky) se dál nevracejí.
drop function if exists public.get_public_availability(date, date);

create function public.get_public_availability(p_from date, p_to date)
returns table (crane_id integer, date date, start_hour integer, end_hour integer, kind text, title text)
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
           r.status::text,
           case
             when r.status = 'approved' then coalesce(co.name, r.company_name)
             when co.id is not null then co.name
           end
    from public.reservations r
    join public.cranes c on c.id = r.crane_id and c.active
    left join public.companies co on co.id = r.company_id
    where r.date between p_from and p_to and r.status in ('pending', 'approved')
    union all
    select b.crane_id, b.date,
           extract(hour from b.start_time)::int,
           case when b.end_time = time '24:00' then 24 else extract(hour from b.end_time)::int end,
           'blocked',
           null::text
    from public.blocked_slots b
    join public.cranes c on c.id = b.crane_id and c.active
    where b.date between p_from and p_to;
end;
$$;

revoke execute on function public.get_public_availability(date, date) from public;
grant execute on function public.get_public_availability(date, date) to anon, authenticated, service_role;
