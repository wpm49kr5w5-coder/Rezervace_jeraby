# Testování

## Typy testů

| Příkaz | Co testuje | Prostředí |
| --- | --- | --- |
| `npm test` | čas a DST, sloty, validace, e-mailové šablony, chybové hlášky, podepsaný token | Node |
| `npm run test:db` | SQL migrace, constrainty, triggery, RPC, RLS, souběh, časová zóna | lokální PostgreSQL 15+ |
| `npm run test:e2e` | celá aplikace v prohlížeči (veřejná část + administrace, desktop + mobil) | PostgreSQL + Chrome + sestavená aplikace |

### Databázové testy

Potřebují lokální PostgreSQL s rozšířením `btree_gist` (balík `postgresql-contrib`). Skript
`scripts/test-db-reset.sh` vytvoří databázi `crane_test`, nahraje napodobeninu prostředí Supabase
(`supabase/tests/supabase_stub.sql` – role `anon/authenticated/service_role`, `auth.uid()`) a migrace.
Připojení lze změnit proměnnými `TEST_DB_ADMIN_URL` a `TEST_DATABASE_URL`.

### E2E testy

`tests/e2e/fake-supabase.mjs` je **pouze testovací** náhrada Supabase API: překládá požadavky aplikace
na SQL nad skutečnou testovací databází pod stejnými rolemi a JWT claims, takže se testují skutečné
RLS politiky a funkce. Postup:

```bash
cp .env.e2e.example .env.local     # NEPOUŽÍVAT s produkčními klíči
npm run build && npm start &        # aplikace na :3000
npm run test:e2e                    # reset DB, seed, náhrada API, Playwright (Chrome)
```

Snímky obrazovky se ukládají do `/tmp/shots` (proměnná `SHOT_DIR`).

## Pokrytí scénářů ze zadání (bod 17)

| # | Scénář | Test |
| --- | --- | --- |
| 1 | Rezervace jednoho hodinového slotu | DB „1. rezervace jednoho hodinového slotu" |
| 2 | Rezervace více hodin | DB „2." · E2E výběr 09–12 a odeslání |
| 3 | Rezervace všech 16 hodin | DB „3." · DB DST test (06–22) |
| 4 | Rezervace od 06:00 | DB „4.+5." |
| 5 | Rezervace končící ve 22:00 | DB „4.+5." |
| 6 | Pokus před 06:00 | DB „6." → `OUTSIDE_OPERATING_HOURS` |
| 7 | Pokus po 22:00 | DB „7." → `OUTSIDE_OPERATING_HOURS` |
| 8 | Dvojitá rezervace | DB „8." (shoda i částečný překryv) · E2E obsazený slot nelze vybrat |
| 9 | Souběžné rezervace stejného termínu | DB „9." – 20 paralelních požadavků, uspěje právě 1 · souběh blokace × rezervace (10 kol) |
| 10 | Různé jeřáby ve stejný čas | DB „10." |
| 11 | Schválení | DB „11." · E2E admin schválení + e-mail |
| 12 | Zamítnutí | DB „12.+14." |
| 13 | Zrušení | DB „13." · E2E admin zrušení |
| 14 | Uvolnění zamítnutého termínu | DB „12.+14." · E2E uvolnění po zrušení ve veřejné dostupnosti |
| 15 | Blokování termínu | DB „15." + kolize s rezervací · E2E blokace hodin, období, odmítnutí přes rezervaci |
| 16 | Přidání nové firmy | DB „16." · E2E návrh firmy zákazníkem, přidání adminem |
| 17 | Schválení nové firmy | DB „17." · E2E schválení návrhu a připojení rezervace |
| 18 | Vyhledávání firem | DB „18." (včetně escapování `%`) · E2E našeptávač a hledání v administraci |
| 19 | Odeslání e-mailů | Unit šablony a předměty · E2E zápis do `email_logs`, opakované odeslání |
| 20 | Zobrazení na mobilu | E2E 390 px: výchozí denní pohled, bez přetečení, dotykové prvky ≥ 44 px |
| 21 | Nepřihlášený do administrace | DB „21." (RLS) · E2E přesměrování a 401 z API |
| 22 | Ochrana interních údajů | DB „22." + veřejná dostupnost bez kontaktních údajů · E2E kalendář s názvy firem, bez kontaktů |

Navíc: idempotence (dvojí odeslání), minulost a horizont rezervace, přechody stavů, úprava rezervace
s kontrolou kolizí, audit, rate limiting, odmítnutí účtu bez role admin, duplicitní firmy, DST.

## Poslední výsledky (8. 12. 2026)

- Unit: 13/13
- Databáze: 33/33
- E2E veřejná část: 23/23
- E2E administrace: 37/37
- `eslint`, `tsc --noEmit`, `next build`: bez chyb

**Co se lokálně otestovat nedalo:** skutečné doručení e-mailů přes Resend (chybí API klíč – ověřeno
zalogování a opakované odeslání) a skutečný Supabase Auth/PostgREST (nahrazeno testovací náhradou
nad skutečnou databází). Obojí ověřte podle kontrolního seznamu v [NASAZENI.md](NASAZENI.md).
