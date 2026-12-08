-- Volitelná ukázková data pro lokální vývoj (supabase db reset).
-- Jeřáby a výchozí nastavení vytváří už migrace. Produkční databázi neplňte.
insert into public.companies (name, contact_person, phone, email)
values ('Ukázková firma s.r.o.', 'Jan Novák', '+420 777 000 000', 'jan.novak@example.cz')
on conflict do nothing;
