# Administrátor – první účet, nastavení a běžná práce

## Vytvoření prvního administrátorského účtu

### Varianta 1 – skript (doporučeno)

```bash
node --env-file=.env.local scripts/create-admin.mjs admin@vase-firma.cz
```

Skript se zeptá na heslo (min. 12 znaků, nezobrazuje se), vytvoří uživatele v Supabase Auth
s potvrzeným e-mailem a přidá ho do tabulky `admin_users` s rolí `owner`. Pokud uživatel už
existuje, jen mu přidá oprávnění. Další administrátory přidáte stejně (role `admin`):

```bash
node --env-file=.env.local scripts/create-admin.mjs kolega@vase-firma.cz admin
```

### Varianta 2 – Supabase Dashboard + SQL

1. **Authentication → Users → Add user → Create new user** – e-mail, heslo, zaškrtněte *Auto Confirm User*.
2. **SQL Editor**:

   ```sql
   insert into public.admin_users (id, email, role)
   select id, email, 'owner' from auth.users where email = 'admin@vase-firma.cz';
   ```

### Odebrání administrátora

```sql
delete from public.admin_users where email = 'byvaly@vase-firma.cz';
```

Uživatel se může dál přihlásit do Auth, ale do administrace se nedostane (ověřuje se při každém požadavku).

### Změna / zapomenuté heslo

Supabase Dashboard → **Authentication → Users** → uživatel → *Send password recovery* nebo *Reset password*.

## Změna nastavení

Administrace → **Nastavení**:

- **Název společnosti, kontaktní e-mail, telefon, adresa** – zobrazují se na webu a v e-mailech.
- **E-mail administrátora** – kam chodí upozornění na nové rezervace (více adres oddělte čárkou).
- **Provozní doba** – výchozí 06:00–22:00. Změna platí pro nové rezervace a úpravy.
- **Rezervace nejdéle dopředu** – kolik dní dopředu mohou zákazníci rezervovat (výchozí 365).
- **Oznámení na webu** – lišta na všech veřejných stránkách (např. „O svátcích omezený provoz").
- **Jeřáby** – název, veřejný popis (nosnost, dosah…), aktivní / neaktivní (neaktivní jeřáb nelze rezervovat a zmizí z webu).

Technická nastavení (klíče, odesílatel e-mailů, doména) se mění v proměnných prostředí na Vercelu
a projeví se po novém nasazení (*Deployments → Redeploy*).

Logo: soubor vložte do `public/logo.svg` a nastavte `NEXT_PUBLIC_LOGO_URL=/logo.svg`.

## Běžná práce

- **Dashboard** – dnešní a týdenní počty, čekající rezervace s rychlým schválením, obsazenost jeřábů,
  upozornění na návrhy firem a neodeslané e-maily.
- **Rezervace** – filtry (datum, jeřáb, firma, stav), detail, schválení / zamítnutí / zrušení se zprávou
  zákazníkovi, úprava termínu a kontaktů, interní poznámka, e-maily (opakované odeslání), historie změn.
- **Kalendář** – klik na volné hodiny → *Vytvořit rezervaci* (telefonické objednávky) nebo *Blokovat*;
  klik na rezervaci → detail; klik na blokaci → odblokovat. Formulář pod kalendářem blokuje celé dny,
  období a servisní odstávky pro vybrané jeřáby.
- **Firmy** – vyhledávání, přidání, úprava, odstranění, historie rezervací; nahoře návrhy nových firem
  od zákazníků (před schválením lze opravit název). Duplicitní názvy systém nepovolí.
- **Audit** – kdo a kdy co změnil.

Blokaci nelze vytvořit přes aktivní rezervaci – systém vypíše čísla konfliktních rezervací, které je
třeba nejdřív zrušit nebo zamítnout.
