# Zálohování a obnova databáze

Všechna data (rezervace, firmy, blokace, nastavení, logy, audit) jsou v PostgreSQL databázi Supabase.
Aplikace na Vercelu žádná data neukládá – stačí zálohovat databázi.

## 1. Automatické zálohy Supabase

- **Free tarif**: bez stahovatelných záloh – pro ostrý provoz nedoporučeno.
- **Pro tarif**: denní zálohy (7 dní), obnova v *Database → Backups*.
- **Doplněk PITR (Point-in-Time Recovery)**: obnova k libovolné sekundě – doporučeno pro rezervační systém.

## 2. Vlastní záloha (doporučeno navíc, např. 1× denně)

Připojovací řetězec najdete v *Project Settings → Database → Connection string* (použijte
**Session pooler** nebo přímé připojení, ne transaction pooler).

```bash
export DB_URL="postgresql://postgres.[ref]:[HESLO]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"

# kompletní záloha schématu public (data + struktura), komprimovaný formát
pg_dump "$DB_URL" --schema=public --format=custom --no-owner --no-privileges \
  --file="zaloha-$(date +%F).dump"

# volitelně uživatelé Auth (administrátoři)
pg_dump "$DB_URL" --schema=auth --data-only --table=auth.users --format=custom \
  --file="zaloha-auth-$(date +%F).dump"
```

Alternativa přes Supabase CLI: `npx supabase db dump --data-only -f data.sql` a `npx supabase db dump -f schema.sql`.

Zálohy ukládejte mimo Supabase (šifrované úložiště, jiná lokalita) a uchovávejte např. 30 dní.
Soubory obsahují osobní údaje zákazníků – zacházejte s nimi podle GDPR.

### Automatizace (příklad cron na serveru / NAS)

```cron
15 2 * * * pg_dump "$DB_URL" --schema=public -Fc --no-owner -f /zalohy/jeraby-$(date +\%F).dump && find /zalohy -name 'jeraby-*.dump' -mtime +30 -delete
```

## 3. Obnova

**Ze zálohy Supabase:** *Database → Backups* → vybrat zálohu → *Restore*.

**Z vlastní zálohy do nového / prázdného projektu:**

```bash
# 1) v novém projektu nejdřív spusťte migrace (supabase/migrations) – vytvoří strukturu, RLS a funkce
# 2) obnovte data (bez struktury)
pg_restore --dbname="$NEW_DB_URL" --data-only --disable-triggers --no-owner zaloha-2026-12-08.dump
```

`--disable-triggers` zabrání tomu, aby se při obnově znovu zapisoval audit. Po obnově ověřte
počty záznamů (`select count(*) from reservations;`) a přihlášení administrátora.

## 4. Test obnovy

Alespoň jednou za čtvrtletí obnovte zálohu do testovacího projektu a ověřte, že se aplikace
s testovací databází spustí a data odpovídají.
