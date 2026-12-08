-- Ukázková data pro E2E test a snímky obrazovky (pouze testovací DB)
update app_settings set company_name='metrostav CZ', contact_email='rezervace@example.cz', contact_phone='+420 266 000 000',
  address='Koželužská 2450/4, 180 00 Praha 8', admin_email='admin@example.cz';
insert into companies (name, contact_person, phone, email) values
  ('Stavby Novák s.r.o.','Jan Novák','+420777111222','novak@example.cz'),
  ('Montáže Dvořák a.s.','Petr Dvořák','+420602333444','dvorak@example.cz'),
  ('Novotný Beton','Eva Novotná','+420603555666','beton@example.cz');
set role service_role;
select public.public_create_reservation(1, (now() at time zone 'Europe/Prague')::date+1, 8, 11, null, 'Stavby Novák s.r.o.', 'Jan Novák', '+420777111222', 'novak@example.cz', '', null);
select public.public_create_reservation(2, (now() at time zone 'Europe/Prague')::date+1, 13, 17, null, 'Montáže Dvořák a.s.', 'Petr Dvořák', '+420602333444', 'dvorak@example.cz', '', null);
select public.public_create_reservation(3, (now() at time zone 'Europe/Prague')::date+1, 6, 9, null, 'Novotný Beton', 'Eva', '+420603555666', 'beton@example.cz', '', null);
reset role;
update reservations set status='approved' where crane_id in (1,3);
insert into blocked_slots (crane_id, date, start_time, end_time, reason, block_type) values
  (4, (now() at time zone 'Europe/Prague')::date+1, '06:00','22:00','Servis','service'),
  (2, (now() at time zone 'Europe/Prague')::date+2, '10:00','12:00','Revize','manual');
-- testovací administrátor (heslo zná pouze testovací náhrada Auth: test-heslo-123)
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'admin@example.cz');
insert into admin_users (id, email, role) values ('00000000-0000-4000-8000-0000000000aa', 'admin@example.cz', 'owner');
-- běžný uživatel bez práv administrátora
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000bb', 'user@example.cz');
