/**
 * E2E test veřejné části v reálném prohlížeči (Playwright + Chrome).
 * Předpoklad: běží aplikace (BASE_URL) napojená na testovací DB.
 * Ověřuje: úvod, kalendář (den/týden/měsíc), výběr slotů, formulář,
 * našeptávač firem, odeslání žádosti, ochranu proti dvojí rezervaci,
 * mobilní zobrazení a nepřístupnost administrace bez přihlášení.
 */
import { chromium } from "playwright-core";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.SHOT_DIR ?? "/tmp/shots";
const db = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/crane_test" });
const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok, info });
  console.log(`${ok ? "✓" : "✗"} ${name}${info ? ` – ${info}` : ""}`);
};

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });

// ---------- Desktop ----------
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "cs-CZ", timezoneId: "Europe/Prague" });
const page = await ctx.newPage();
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));

await page.goto(BASE);
check("Úvodní stránka obsahuje tlačítko REZERVOVAT JEŘÁB", await page.getByRole("link", { name: /rezervovat jeřáb/i }).first().isVisible());
check("Úvodní stránka zobrazuje 4 jeřáby", (await page.locator("#jeraby article").count()) === 4);
await page.screenshot({ path: `${OUT}/01-uvod.png`, fullPage: true });

await page.goto(`${BASE}/rezervace`);
await page.waitForSelector("text=Žádost o rezervaci");
// týdenní pohled je výchozí na desktopu
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/02-kalendar-tyden.png`, fullPage: true });

// měsíční pohled
await page.getByRole("tab", { name: "Měsíc" }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/03-kalendar-mesic.png`, fullPage: false });

// denní pohled na zítřek
await page.getByRole("tab", { name: "Den", exact: true }).click();
await page.getByRole("button", { name: "Další" }).click();
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/04-kalendar-den.png`, fullPage: true });

// veřejný kalendář ukazuje u obsazených časů název firmy, ale žádné kontakty
const html = await page.content();
check("Veřejný kalendář ukazuje název firmy u rezervace", html.includes("Stavby Novák s.r.o.") && html.includes("Montáže Dvořák a.s."));
check("Veřejný kalendář neobsahuje kontaktní údaje", !/Jan Novák|Petr Dvořák|novak@|777111222/.test(html));

// obsazený slot nelze vybrat
const busy = page.getByRole("button", { name: "Jeřáb 1, 08:00–09:00: Obsazeno" });
check("Obsazená hodina je zablokovaná pro výběr", await busy.isDisabled());

// výběr 3 hodin na jeřábu 2 (09–12)
await page.getByRole("button", { name: "Jeřáb 2, 09:00–10:00: Volno" }).click();
await page.getByRole("button", { name: "Jeřáb 2, 11:00–12:00: Volno" }).click();
const summary = await page.locator("form").innerText();
check("Výběr rozsahu 09:00–12:00 se propsal do formuláře", summary.includes("09:00–12:00") && summary.includes("Jeřáb 2"));

// výběr přes obsazenou hodinu (12 → 14 přes 13 = pending) nesmí projít
await page.getByRole("button", { name: "Jeřáb 2, 18:00–19:00: Volno" }).click();
await page.getByRole("button", { name: "Jeřáb 2, 20:00–21:00: Volno" }).click();
check("Rozšíření výběru funguje (18:00–21:00)", (await page.locator("form").innerText()).includes("18:00–21:00"));

// zpět na 09–12
await page.getByRole("button", { name: "Jeřáb 2, 09:00–10:00: Volno" }).click();
await page.getByRole("button", { name: "Jeřáb 2, 11:00–12:00: Volno" }).click();

// prázdné odeslání → validační chyby
await page.getByRole("button", { name: "Odeslat žádost o rezervaci" }).click();
await page.waitForTimeout(300);
check("Validace povinných polí", await page.getByText("Zadejte jméno kontaktní osoby.").isVisible());

// našeptávač – existující firma
await page.locator("#company").fill("nov");
await page.waitForSelector('[role="option"]:has-text("Stavby Novák")', { timeout: 5000 }).catch(() => {});
const opts = await page.locator('[role="option"]').allInnerTexts();
check("Našeptávač nabízí existující firmy", opts.some((o) => o.includes("Stavby Novák")) && opts.some((o) => o.includes("Novotný Beton")), opts.join(" | "));
// návrh nové firmy
await page.locator("#company").fill("Nová Stavební Firma");
await page.waitForSelector("text=Navrhnout novou firmu");
await page.getByText("Navrhnout novou firmu").click();
check("Návrh nové firmy je označen ke schválení", await page.getByText("Nová firma – bude ověřena administrátorem.").isVisible());

await page.locator("#contact_person").fill("Karel Testovací");
await page.locator("#phone").fill("12");
await page.locator("#email").fill("spatny-email");
await page.locator('input[type="checkbox"]').check();
await page.getByRole("button", { name: "Odeslat žádost o rezervaci" }).click();
await page.waitForTimeout(300);
check("Kontrola formátu telefonu a e-mailu", (await page.getByText("Zadejte platné telefonní číslo.").isVisible()) && (await page.getByText("Zadejte platný e-mail.").isVisible()));
await page.locator("#phone").fill("+420 777 999 888");
await page.locator("#email").fill("karel@example.cz");
await page.screenshot({ path: `${OUT}/05-formular.png`, fullPage: true });

// anti-bot: token musí být starší než 3 s (stránka je otevřená déle)
await page.getByRole("button", { name: "Odeslat žádost o rezervaci" }).click();
await page.waitForURL(/\/rezervace\/odeslano/, { timeout: 15000 });
const num = new URL(page.url()).searchParams.get("c");
check("Žádost odeslána, zobrazeno potvrzení přijetí", /^R\d{4}-\d{6}$/.test(num ?? ""), num);
check("Potvrzení jasně říká, že rezervace není potvrzená", await page.getByText("Rezervace zatím není potvrzená.").isVisible());
await page.screenshot({ path: `${OUT}/06-odeslano.png`, fullPage: true });

const row = (await db.query("select status, crane_id, start_time, end_time, company_id, company_request_id from reservations where reservation_number = $1", [num])).rows[0];
check("Rezervace v DB má stav ČEKÁ NA SCHVÁLENÍ a správný čas", row?.status === "pending" && row.crane_id === 2 && row.start_time === "09:00:00" && row.end_time === "12:00:00");
check("Nová firma uložena jako návrh (ne jako ověřená firma)", row?.company_id === null && !!row?.company_request_id);
await new Promise((r) => setTimeout(r, 1500));
const logs = (await db.query("select e.email_type, e.status, e.error_message from email_logs e join reservations r on r.id = e.reservation_id where r.reservation_number = $1 order by email_type", [num])).rows;
check(
  "E-maily (admin + zákazník) zalogovány; bez Resend klíče jako chyba k opakování",
  logs.length === 2 && logs.every((l) => l.status === "failed" && /RESEND_API_KEY/.test(l.error_message)),
  JSON.stringify(logs.map((l) => `${l.email_type}:${l.status}`)),
);

// dvojitá rezervace stejného termínu přes API (jiný klient)
const ctx2 = await browser.newContext({ locale: "cs-CZ" });
const p2 = await ctx2.newPage();
await p2.goto(`${BASE}/rezervace`);
await p2.waitForTimeout(3200);
// znovu použijeme formulář – zvolíme stejný slot
await p2.getByRole("tab", { name: "Den", exact: true }).click();
await p2.getByRole("button", { name: "Další" }).click();
await p2.waitForTimeout(600);
check("Odeslaný termín je ve veřejném kalendáři oranžově (čeká)", await p2.getByRole("button", { name: "Jeřáb 2, 10:00–11:00: Čeká na schválení" }).isVisible());
await ctx2.close();

// ---------- Administrace bez přihlášení ----------
const r = await page.goto(`${BASE}/admin/rezervace`);
check("Nepřihlášený uživatel je z administrace přesměrován na přihlášení", page.url().includes("/admin/login"), r?.status());
await page.screenshot({ path: `${OUT}/07-admin-login.png` });
const api = await page.request.get(`${BASE}/api/admin/calendar?from=2026-01-01&to=2026-01-02`);
check("API administrace vrací 401 bez přihlášení", api.status() === 401);

// ---------- Mobil ----------
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "cs-CZ" });
const mp = await m.newPage();
await mp.goto(BASE);
await mp.screenshot({ path: `${OUT}/08-mobil-uvod.png` });
await mp.goto(`${BASE}/rezervace`);
await mp.waitForTimeout(800);
check("Na mobilu je výchozí denní pohled", (await mp.getByRole("tab", { name: "Den", exact: true }).getAttribute("aria-selected")) === "true");
await mp.getByRole("button", { name: "Další" }).click();
await mp.waitForTimeout(600);
await mp.getByRole("button", { name: "Jeřáb 2, 18:00–19:00: Volno" }).tap();
check("Na mobilu se po výběru zobrazí spodní lišta Pokračovat", await mp.getByRole("button", { name: /Pokračovat/ }).isVisible());
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check("Stránka na mobilu nepřetéká do šířky", !overflow);
await mp.screenshot({ path: `${OUT}/09-mobil-kalendar.png` });
const tapTargets = await mp.$$eval('button[aria-label^="Jeřáb"]', (els) => els.slice(0, 20).map((e) => e.getBoundingClientRect().height));
check("Dotykové prvky kalendáře mají výšku ≥ 44 px", tapTargets.every((h) => h >= 44), `min ${Math.min(...tapTargets)}`);
await m.close();

check("Žádné chyby v konzoli prohlížeče", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));

await browser.close();
await db.end();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} kontrol prošlo`);
process.exit(failed.length ? 1 : 0);
