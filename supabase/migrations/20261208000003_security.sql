-- =====================================================================
-- ONLINE REZERVACE JEŘÁBŮ – Row Level Security a oprávnění
-- Princip: veřejnost (anon) nemá přímý přístup k žádné tabulce s daty
-- zákazníků. Veřejná data jdou pouze přes úzké SECURITY DEFINER funkce.
-- Administrátor = přihlášený uživatel s řádkem v admin_users.
-- =====================================================================

alter table public.app_settings     enable row level security;
alter table public.cranes           enable row level security;
alter table public.admin_users      enable row level security;
alter table public.companies        enable row level security;
alter table public.company_requests enable row level security;
alter table public.reservations     enable row level security;
alter table public.blocked_slots    enable row level security;
alter table public.email_logs       enable row level security;
alter table public.audit_log        enable row level security;
alter table public.rate_limits      enable row level security;

-- Tabulky: odebrat výchozí granty Supabase a přidat jen potřebné
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.cranes to anon, authenticated;
grant select, insert, update, delete on
  public.app_settings, public.cranes, public.companies, public.company_requests,
  public.reservations, public.blocked_slots, public.email_logs
  to authenticated;
grant select on public.admin_users, public.audit_log to authenticated;
grant usage on all sequences in schema public to authenticated;

-- Jeřáby: aktivní jeřáby jsou veřejné (jen název a popis)
create policy cranes_public_read on public.cranes
  for select to anon, authenticated using (active or public.is_admin());
create policy cranes_admin_write on public.cranes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Ostatní tabulky: pouze administrátor
create policy app_settings_admin on public.app_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy companies_admin on public.companies
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy company_requests_admin on public.company_requests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy reservations_admin on public.reservations
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy blocked_slots_admin on public.blocked_slots
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy email_logs_admin on public.email_logs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
-- Admin vidí seznam adminů a audit, ale nemůže je měnit přes API
create policy admin_users_admin_read on public.admin_users
  for select to authenticated using (public.is_admin());
create policy audit_log_admin_read on public.audit_log
  for select to authenticated using (public.is_admin());
-- rate_limits: žádná policy => přístup jen pro service_role (obchází RLS)

-- Funkce: nejdřív vše odebrat, pak povolit konkrétní
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.normalize_name(text) to anon, authenticated, service_role;
grant execute on function public.hour_to_time(integer) to anon, authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- veřejné čtení dostupnosti (bez osobních údajů)
grant execute on function public.get_public_availability(date, date) to anon, authenticated, service_role;
grant execute on function public.get_public_settings() to anon, authenticated, service_role;

-- pouze server (service_role) – kvůli rate limitingu a anti-spam kontrolám
grant execute on function public.public_create_reservation(integer, date, integer, integer, uuid, text, text, text, text, text, uuid) to service_role;
grant execute on function public.search_companies(text) to service_role;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- administrace (uvnitř navíc kontrola is_admin())
grant execute on function public.admin_create_reservation(integer, date, integer, integer, uuid, text, text, text, text, text, text, public.reservation_status) to authenticated;
grant execute on function public.admin_set_reservation_status(uuid, public.reservation_status, text) to authenticated;
grant execute on function public.admin_update_reservation(uuid, integer, date, integer, integer, uuid, text, text, text, text, text) to authenticated;
grant execute on function public.admin_block_slots(integer[], date, date, integer, integer, text, public.block_type) to authenticated;
grant execute on function public.admin_approve_company_request(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.admin_reject_company_request(uuid) to authenticated;
grant execute on function public.admin_dashboard_stats() to authenticated;

-- Nové funkce v budoucnu nebudou automaticky spustitelné pro anon/authenticated
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
