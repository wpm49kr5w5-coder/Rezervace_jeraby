# Instalace a lokální vývoj

## Požadavky

- Node.js 20.9+ (doporučeno 22 LTS), npm
- Účet Supabase (zdarma stačí na začátek) – nebo Supabase CLI + Docker pro lokální stack
- Účet Resend (pro odesílání e-mailů; bez něj se e-maily jen zalogují)

## 1. Závislosti

```bash
npm install
```

## 2. Databáze (Supabase)

**Varianta A – hostovaný projekt (doporučeno):**

1. Na <https://supabase.com/dashboard> vytvořte projekt v regionu **Central EU (Frankfurt)**.
2. Otevřete **SQL Editor** a postupně spusťte obsah souborů:
   1. `supabase/migrations/20261208000001_schema.sql`
   2. `supabase/migrations/20261208000002_logic.sql`
   3. `supabase/migrations/20261208000003_security.sql`

   Nebo přes CLI: `npx supabase link --project-ref <ref>` a `npx supabase db push`.
3. **Authentication → Sign In / Providers → Email**: ponechte Email zapnutý, ale **vypněte
   „Allow new users to sign up"**. Administrátory zakládá jen správce.
4. **Project Settings → API Keys**: zkopírujte Project URL, *Publishable key* a *Secret key*.

**Varianta B – lokální Supabase (Docker):** `npx supabase start` (použije `supabase/config.toml`,
migrace i `seed.sql`). Klíče vypíše příkaz `npx supabase status`.

## 3. Proměnné prostředí

```bash
cp .env.example .env.local
```

Doplňte hodnoty podle komentářů v souboru. `FORM_SECRET` vygenerujte např. `openssl rand -base64 48`.

## 4. První administrátor

```bash
node --env-file=.env.local scripts/create-admin.mjs admin@vase-firma.cz
```

Podrobnosti a alternativa přes SQL: [ADMINISTRATOR.md](ADMINISTRATOR.md).

## 5. Spuštění

```bash
npm run dev          # vývoj na http://localhost:3000
npm run build && npm start   # produkční sestavení lokálně
```

- Veřejný web: `/`, rezervace: `/rezervace`
- Administrace: `/admin` (přihlášení `/admin/login`)

## Kontrola kvality

```bash
npm run lint
npm run typecheck
npm test            # unit testy
npm run test:db     # databázové testy (lokální PostgreSQL, viz TESTOVANI.md)
npm run test:e2e    # E2E testy v prohlížeči (viz TESTOVANI.md)
```
