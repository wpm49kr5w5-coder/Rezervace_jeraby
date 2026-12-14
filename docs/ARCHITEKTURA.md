# Architektura

## Přehled

```
Prohlížeč ──► Next.js (Vercel)
               ├─ Server Components (stránky, čtení dat)
               ├─ Route Handlers  /api/*  (veřejná dostupnost, našeptávač, odeslání žádosti)
               ├─ Server Actions  (všechny operace administrace, vždy s requireAdmin())
               └─ proxy.ts        (obnova session, přesměrování nepřihlášených z /admin)
                      │
                      ▼
               Supabase: PostgreSQL + Auth + Data API (PostgREST)
                      │   RLS na všech tabulkách, logika v SQL funkcích a triggerech
                      ▼
               Resend (odesílání e-mailů, volá pouze server)
```

- **Veřejnost** nemá přímý přístup k žádné tabulce s daty zákazníků. Čte jen přes
  `get_public_availability()` (jeřáb, datum, hodiny, typ obsazení, název firmy) a `get_public_settings()`.
- **Odeslání žádosti** jde přes `/api/reservations` → server zkontroluje vstupy, honeypot, podepsaný
  token, rate limit a zavolá `public_create_reservation()` se secret klíčem. Funkci nemůže zavolat
  nikdo jiný (EXECUTE má jen `service_role`), takže serverové kontroly nelze obejít.
- **Administrace** používá session přihlášeného uživatele, takže každý dotaz prochází RLS
  (`is_admin()`), a navíc každá stránka i akce ověřuje admina na serveru (`requireAdmin()`).

## Datový model

| Tabulka | Účel |
| --- | --- |
| `cranes` | 4 jeřáby (název, popis, aktivní) |
| `companies` | evidence firem – jen název, kontaktní osoba, telefon, e-mail, poznámka (žádné IČO ani adresa) |
| `company_requests` | návrhy nových firem od zákazníků (čeká / schváleno / zamítnuto) |
| `reservations` | rezervace; stav `pending/approved/rejected/cancelled`, snímek názvu firmy, interní poznámka, zpráva zákazníkovi |
| `blocked_slots` | blokace (ruční, celý den, servis, nedostupnost); `group_id` spojuje období |
| `admin_users` | administrátoři (napojení na `auth.users`), role `owner/admin` |
| `email_logs` | každý e-mail: příjemce, typ, stav, chyba, počet pokusů |
| `audit_log` | automatický audit změn (kdo, co, kdy, stará a nová data) |
| `app_settings` | jediný řádek nastavení (název, kontakty, e-mail admina, provozní doba, …) |
| `rate_limits` | počítadla pro rate limiting veřejných endpointů |

Klíčová omezení a indexy:

- `reservations_no_overlap_excl` – **EXCLUDE USING gist (crane_id WITH =, period WITH &&) WHERE status IN ('pending','approved')**
- `reservations_whole_hours_chk`, `reservations_time_order_chk` – jen celé hodiny, kladná délka
- kontroly formátu telefonu a e-mailu přímo v DB
- `companies_name_normalized_uidx` – unikátní normalizovaný název (velikost písmen a mezery nehrají roli)
- `company_requests_pending_name_uidx` – jeden čekající návrh na název
- `idempotency_key` unikátní – ochrana proti dvojímu odeslání
- indexy pro kalendář (`date, crane_id`), filtry (`status, date`), historii firmy, GiST pro blokace

## Rezervační logika (souběh a integrita)

1. **Rezervace × rezervace**: exclusion constraint v PostgreSQL. Dvě souběžné transakce nemohou
   vložit překrývající se aktivní rezervaci stejného jeřábu – druhá vždy skončí chybou
   `SLOT_UNAVAILABLE`. Platí i pro úpravy a ruční rezervace. Ověřeno testem s 20 souběžnými požadavky.
2. **Rezervace × blokace**: mezi dvěma tabulkami constraint nejde, proto triggery na obou tabulkách
   berou transakční advisory lock na dvojici (jeřáb, den) a teprve potom kontrolují druhou tabulku.
   Souběžná blokace a rezervace stejného termínu tedy nikdy neprojdou obě (ověřeno testem).
3. **Stavy**: čekající i schválené rezervace blokují termín; zamítnuté a zrušené ne – uvolnění je
   okamžité, protože constraint i kontroly se týkají jen `pending/approved`.
4. **Povolené přechody**: `pending → approved | rejected | cancelled`, `approved → cancelled`.
5. **Provozní doba** se kontroluje v triggeru podle `app_settings` (výchozí 06–22).
6. **Minulost a horizont**: veřejně nelze rezervovat probíhající ani minulou hodinu ani víc než
   `max_days_ahead` dní dopředu (počítáno v čase Europe/Prague).
7. **Dvojí odeslání**: klient posílá `idempotency_key` (UUID), opakované odeslání vrátí původní rezervaci.

### Časová zóna

Data a časy se ukládají jako místní čas Europe/Prague (`date` + `time`). Provozní doba 06–22 nikdy
nekříží přechod letního/zimního času (02:00–03:00), takže hodinové sloty jsou vždy přesně 60 minut.
„Teď" se vždy počítá jako `now() AT TIME ZONE 'Europe/Prague'` (DB) nebo přes `Intl` s časovou
zónou Europe/Prague (aplikace) – nezávisle na zóně serveru Vercelu či prohlížeče.

## Zabezpečení

| Požadavek | Řešení |
| --- | --- |
| Row Level Security | zapnuto na všech tabulkách; anon nemá granty k tabulkám s daty, admin přes `is_admin()` |
| Autentizace admina | Supabase Auth (e-mail + heslo), veřejná registrace vypnutá, `getUser()` ověřuje token na serveru |
| Ověření oprávnění na serveru | `requireAdmin()` v layoutu, každé stránce a každé server action + RLS + kontrola v SQL funkcích |
| Validace vstupů | Zod na serveru (a klientu pro UX) + CHECK constrainty v DB |
| SQL injection | pouze parametrizované dotazy (supabase-js / RPC), žádné skládání SQL z uživatelského vstupu |
| XSS | React escapuje výstup, e-mailové šablony escapují všechny hodnoty, CSP `frame-ancestors 'none'` |
| Rate limiting | veřejný formulář 8 / 10 min na IP a 15 / den na e-mail, našeptávač 60 / min, přihlášení 10 / 10 min |
| Anti-spam | honeypot pole, HMAC podepsaný token formuláře (min. 3 s, max. 6 h) |
| Tajné klíče | jen v proměnných prostředí serveru (`server-only` moduly), do prohlížeče jde jen URL a publishable klíč |
| Audit | trigger `audit_trigger()` na všech důležitých tabulkách, sekce Audit v administraci |
| Hlavičky | HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy, noindex pro /admin |

Veřejnost nikdy nedostane: kontakty jiných zákazníků, názvy firem v kalendáři, interní poznámky,
e-mailové logy, administrátorská data ani historii cizích rezervací. Našeptávač vrací pouze název a ID firmy.

## E-maily

`src/lib/email/send.ts` – rezervace se nejdřív uloží, teprve potom se odesílá e-mail (u veřejného
formuláře přes `after()` – odpověď zákazníkovi nečeká na Resend). Každý pokus se zapíše do
`email_logs`; chyba se zobrazí v detailu rezervace a na dashboardu a e-mail lze odeslat znovu.
Resend dostává `Idempotency-Key`, takže opakování nevytvoří duplicitní e-mail.
