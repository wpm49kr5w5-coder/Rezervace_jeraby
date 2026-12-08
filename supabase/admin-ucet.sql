-- Udělení práv administrátora.
-- 1) Supabase → Authentication → Users → Add user → Create new user
--    (zadejte svůj e-mail a heslo, zaškrtněte "Auto Confirm User").
-- 2) Níže nahraďte e-mail svým a spusťte v SQL Editoru.
insert into public.admin_users (id, email, role)
select id, email, 'owner' from auth.users where email = 'VAS@EMAIL.CZ'
on conflict (id) do update set role = 'owner';
