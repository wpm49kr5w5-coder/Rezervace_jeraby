# Nasazení do provozu (Supabase + Resend + Vercel)

## 1. Supabase

Postupujte podle [INSTALACE.md](INSTALACE.md#2-databáze-supabase) (projekt, migrace, vypnutá
registrace). Pro produkci navíc:

- **Authentication → URL Configuration**: *Site URL* = `https://rezervace.vase-domena.cz`.
- **Authentication → Rate Limits**: ponechte výchozí nebo zpřísněte.
- Doporučený tarif **Pro** – denní zálohy a Point-in-Time Recovery (viz [ZALOHOVANI.md](ZALOHOVANI.md)).
- **Database → Extensions**: `btree_gist` se zapne migrací (schéma `extensions`).

## 2. Resend (e-maily)

1. <https://resend.com> → **Domains → Add Domain** – zadejte doménu (např. `vase-domena.cz`).
2. Do DNS domény přidejte záznamy, které Resend zobrazí (SPF/MX pro `send`, DKIM `resend._domainkey`,
   doporučeně i DMARC). Počkejte na stav **Verified**.
3. **API Keys → Create API Key** s oprávněním *Sending access* (omezit na doménu).
4. E-maily: buď Gmail – nastavte `GMAIL_USER` (adresa Gmailu) a `GMAIL_APP_PASSWORD` (heslo aplikace z https://myaccount.google.com/apppasswords, vyžaduje zapnuté dvoufázové ověření; limit cca 500 e-mailů denně), nebo Resend – nastavte `RESEND_API_KEY` a `EMAIL_FROM="Rezervace jeřábů <rezervace@vase-domena.cz>"`.
5. V administraci → **Nastavení** vyplňte *E-mail administrátora* (kam chodí upozornění na nové rezervace).

Bez ověřené domény Resend dovolí posílat jen na vlastní e-mail účtu – pro test v pořádku, pro provoz ne.

## 3. Vercel

1. Nahrajte projekt do Git repozitáře (GitHub/GitLab/Bitbucket).
2. <https://vercel.com/new> → Import repozitáře. Framework se rozpozná automaticky (Next.js).
3. **Settings → Environment Variables** – nastavte pro *Production* (a případně *Preview*):

   | Proměnná | Tajná | Poznámka |
   | --- | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | ne | Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ne | publishable (nebo legacy anon) klíč |
   | `SUPABASE_SECRET_KEY` | **ano** | secret (nebo legacy service_role) klíč |
   | `FORM_SECRET` | **ano** | min. 32 náhodných znaků |
   | `NEXT_PUBLIC_SITE_URL` | ne | `https://rezervace.vase-domena.cz` |
   | `RESEND_API_KEY` | **ano** | |
   | `EMAIL_FROM` | ne | odesílatel z ověřené domény |
   | `EMAIL_REPLY_TO` | ne | volitelné |
   | `NEXT_PUBLIC_LOGO_URL` | ne | volitelné, např. `/logo.svg` |

4. **Deploy**. Region funkcí nastavte blízko databáze: *Settings → Functions → Region* = `fra1` (Frankfurt).

## 4. Vlastní doména

1. Vercel → **Settings → Domains → Add** – `rezervace.vase-domena.cz`.
2. U správce DNS přidejte záznam, který Vercel ukáže (obvykle `CNAME rezervace → cname.vercel-dns.com`).
3. HTTPS certifikát se vystaví automaticky.
4. Aktualizujte `NEXT_PUBLIC_SITE_URL` a v Supabase *Site URL* na novou doménu a znovu nasaďte.

## 5. Kontrolní seznam po nasazení

- [ ] `/` a `/rezervace` se načtou, kalendář ukazuje dostupnost
- [ ] Testovací žádost → potvrzení přijetí, e-mail zákazníkovi i administrátorovi dorazil
- [ ] `/admin` bez přihlášení přesměruje na přihlášení
- [ ] Přihlášení administrátora, schválení testovací rezervace → potvrzovací e-mail
- [ ] V detailu rezervace je u e-mailů stav **Odesláno**
- [ ] Testovací rezervaci zamítněte/zrušte a ověřte, že se termín uvolnil
- [ ] V **Nastavení** vyplněny skutečné kontakty a e-mail administrátora
- [ ] Zapnuté zálohy v Supabase

## Aktualizace aplikace

Nová verze = push do hlavní větve (Vercel nasadí automaticky). Nové SQL migrace přidávejte jako další
soubory do `supabase/migrations/` a spouštějte **před** nasazením kódu, který je potřebuje
(`npx supabase db push` nebo SQL Editor).

## WhatsApp upozornění (CallMeBot)

Při schválení rezervace aplikace pošle zprávu na WhatsApp jednoho čísla.

1. Uložte do telefonu kontakt **+34 610 39 84 97**.
2. Pošlete mu na WhatsApp zprávu `I allow callmebot to send me messages`.
3. Bot odpoví API klíčem.
4. Ve Vercelu (Settings → Environment Variables) přidejte `CALLMEBOT_PHONE` (např. `+420777123456`) a `CALLMEBOT_APIKEY` (jako Sensitive) a udělejte Redeploy.

Bez těchto proměnných se nic neposílá. CallMeBot neumí posílat do skupin.
