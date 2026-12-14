# ONLINE REZERVACE JEŘÁBŮ

Webová aplikace pro rezervaci čtyř jeřábů: veřejný rezervační portál s interaktivním kalendářem,
ruční schvalování rezervací, evidence firem, blokace termínů, e-mailová upozornění a zabezpečená
administrace. Celá aplikace je v češtině, vizuální styl vychází z manuálu Metrostav CZ (červená
`#d60008`, bílá, černá, písmo Helvetica Neue / Arial).

**Technologie:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · komponenty ve stylu
shadcn/ui (Radix) · FullCalendar 7 · Supabase (PostgreSQL, Auth, RLS) · Resend · Vercel.

## Funkce

| Oblast | Co umí |
| --- | --- |
| Veřejný web | Úvod s přehledem jeřábů a dnešní dostupnosti, provozní doba, kontakty (editovatelné), tlačítko REZERVOVAT JEŘÁB |
| Kalendář | Měsíc / týden / den, přepínání jeřábů i všechny 4 najednou, barvy: zelená volno, oranžová čeká, červená schváleno, šedá blokováno; veřejnost u obsazených časů vidí název firmy, ale žádné kontaktní údaje |
| Rezervace | 1–16 po sobě jdoucích hodinových slotů 06:00–22:00, našeptávač firem, návrh nové firmy, validace, ochrana proti dvojímu odeslání, potvrzení přijetí |
| Schvalování | Čeká → Schváleno / Zamítnuto / Zrušeno, zpráva zákazníkovi, čekající rezervace blokují termín, zamítnutí a zrušení termín uvolní |
| Administrace | Dashboard, tabulka rezervací s filtry, detail s úpravou a interní poznámkou, kalendář s ruční rezervací a blokacemi (hodina / den / období / servis), firmy včetně historie a schvalování návrhů, nastavení, audit |
| E-maily | 5 českých responzivních šablon, log odeslání, opakované odeslání; selhání e-mailu nikdy neovlivní rezervaci |
| Bezpečnost | RLS na všech tabulkách, ověření admina na serveru v každé akci, validace vstupů, rate limiting, honeypot + podepsaný token formuláře, bezpečnostní hlavičky, audit |

## Rychlý start (lokálně)

```bash
npm install
cp .env.example .env.local        # doplňte hodnoty (viz docs/INSTALACE.md)
# aplikujte SQL migrace ze supabase/migrations do Supabase projektu
npm run admin:create -- admin@firma.cz   # nebo viz docs/ADMINISTRATOR.md
npm run dev                         # http://localhost:3000
```

## Dokumentace

- [docs/ARCHITEKTURA.md](docs/ARCHITEKTURA.md) – architektura, datový model, rezervační logika, zabezpečení
- [docs/INSTALACE.md](docs/INSTALACE.md) – instalace a lokální vývoj
- [docs/NASAZENI.md](docs/NASAZENI.md) – nasazení Supabase + Resend + Vercel + vlastní doména
- [docs/ADMINISTRATOR.md](docs/ADMINISTRATOR.md) – první administrátorský účet, změna nastavení, běžná práce
- [docs/ZALOHOVANI.md](docs/ZALOHOVANI.md) – zálohování a obnova databáze
- [docs/TESTOVANI.md](docs/TESTOVANI.md) – testy a pokrytí testovacích scénářů ze zadání

## Struktura

```
supabase/migrations/   SQL migrace (schéma, logika, RLS)
src/app/(public)/      veřejný web (úvod, rezervace, potvrzení)
src/app/admin/         administrace (přihlášení, sekce, server actions)
src/app/api/           API: dostupnost, našeptávač, odeslání žádosti, admin kalendář
src/components/        kalendář, formulář, UI komponenty, administrace
src/lib/               validace, čas (Europe/Prague), e-maily, Supabase klienti, auth
tests/                 unit, databázové a E2E testy
scripts/               vytvoření admina, testovací skripty
```

## Co vyžaduje konfiguraci

Aplikace je připravená, ale potřebuje vaše vlastní služby (klíče nejsou a nesmí být v kódu):

1. **Supabase projekt** – spustit migrace, vypnout veřejnou registraci, nastavit klíče.
2. **Resend** – ověřit odesílací doménu, vytvořit API klíč, nastavit `EMAIL_FROM`.
3. **Vercel** – importovat repozitář, nastavit proměnné prostředí, připojit doménu.
4. **První administrátor** – `npm run admin:create`.

Bez `RESEND_API_KEY` aplikace funguje, e-maily se jen zalogují jako neodeslané a lze je později odeslat znovu.
