/**
 * E2E test administrace v reálném prohlížeči (Playwright + Chrome).
 * Předpoklad: běží aplikace (BASE_URL) a testovací DB je naplněna tests/e2e/seed.sql.
 */
import { chromium } from "playwright-core";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = process.env.SHOT_DIR ?? "/tmp/shots";
const db = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/crane_test" });
const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "✓" : "✗"} ${name}${info ? ` – ${info}` : ""}`);
};

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "cs-CZ" });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const _goto = page.goto.bind(page);
page.goto = async (u, o) => {
  const r = await _goto(u, o);
  await page.waitForLoadState("networkidle");
  return r;
};
const toast = async (re) => page.locator("[data-sonner-toast]", { hasText: re }).first().waitFor({ timeout: 10000 }).then(() => true, () => false);

// ---- přihlášení ----
await page.goto(`${BASE}/admin`);
await page.waitForURL(/admin\/login/, { waitUntil: "commit" });
await page.fill("#email", "user@example.cz");
await page.fill("#password", "test-heslo-123");
await page.click("button[type=submit]");
await page.getByText("nemá oprávnění administrátora").waitFor({ timeout: 10000 }).catch(() => {});
check("Účet bez role admin se nepřihlásí", (await page.getByText("nemá oprávnění administrátora").count()) > 0);
await page.fill("#email", "admin@example.cz");
await page.fill("#password", "spatne");
await page.click("button[type=submit]");
await page.waitForTimeout(800);
check("Špatné heslo je odmítnuto", (await page.getByText("Nesprávný e-mail nebo heslo.").count()) > 0);
await page.fill("#password", "test-heslo-123");
await page.click("button[type=submit]");
await page.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 15000 }).catch(async () => {
  console.log("DEBUG", page.url(), await page.locator("[role=alert]").allInnerTexts(), await page.inputValue("#email"), await page.inputValue("#password"));
});
check("Administrátor se přihlásí a vidí dashboard", await page.getByRole("heading", { name: "Dashboard" }).isVisible());
await page.waitForTimeout(500);
const dash = await page.locator("main").innerText();
check("Dashboard zobrazuje statistiky a obsazenost jeřábů", /Čeká na schválení\s*1/i.test(dash) && dash.includes("Obsazenost jeřábů dnes") && /Evidované firmy\s*3/i.test(dash), "");
await page.screenshot({ path: `${OUT}/10-admin-dashboard.png`, fullPage: true });

// ---- seznam rezervací + filtry ----
await page.goto(`${BASE}/admin/rezervace`);
check("Tabulka rezervací obsahuje 3 rezervace", (await page.locator("tbody tr").count()) === 3);
await page.goto(`${BASE}/admin/rezervace?stav=pending`);
check("Filtr podle stavu (čeká)", (await page.locator("tbody tr").count()) === 1);
await page.goto(`${BASE}/admin/rezervace?firma=novák`);
check("Filtr podle firmy", (await page.locator("tbody tr").count()) === 1 && (await page.locator("tbody").innerText()).includes("Stavby Novák"));
await page.goto(`${BASE}/admin/rezervace?jerab=3`);
check("Filtr podle jeřábu", (await page.locator("tbody tr").count()) === 1);
await page.goto(`${BASE}/admin/rezervace`);
await page.screenshot({ path: `${OUT}/11-admin-rezervace.png`, fullPage: true });

// ---- schválení čekající rezervace (Jeřáb 2) ----
const [pend] = await q("select id from reservations where status = 'pending'");
await page.goto(`${BASE}/admin/rezervace/${pend.id}`);
await page.getByRole("button", { name: "Schválit" }).first().click();
await page.fill("#msg", "Jeřábník bude na místě v 7:45.");
await page.getByRole("dialog").getByRole("button", { name: "Schválit" }).click();
check("Schválení rezervace – potvrzení v UI", await toast(/schválena/));
const [st1] = await q("select status, decision_message from reservations where id = $1", [pend.id]);
check("Schválení uloženo v DB včetně zprávy zákazníkovi", st1.status === "approved" && st1.decision_message.includes("7:45"));
const mail1 = await q("select status, error_message from email_logs where reservation_id = $1 and email_type = 'customer_approved'", [pend.id]);
check("Potvrzovací e-mail zalogován (bez Resend klíče jako chyba)", mail1.length === 1 && mail1[0].status === "failed");
await page.reload();
await page.screenshot({ path: `${OUT}/12-admin-detail.png`, fullPage: true });

// ---- opakované odeslání e-mailu ----
await page.getByRole("button", { name: "Odeslat znovu" }).first().click();
await page.waitForTimeout(1500);
const [att] = await q("select attempts from email_logs where reservation_id = $1 and email_type = 'customer_approved'", [pend.id]);
check("Opakované odeslání e-mailu zvýší počet pokusů", att.attempts === 2, `pokusů ${att.attempts}`);

// ---- interní poznámka ----
await page.getByPlaceholder("Interní poznámka – zákazník ji nevidí").fill("Zákazník volal, potvrzeno.");
await page.getByRole("button", { name: "Uložit poznámku" }).click();
check("Interní poznámka uložena", await toast(/poznámka uložena/i));

// ---- úprava rezervace (změna času) ----
await page.locator("#f-end").selectOption("18");
await page.getByRole("button", { name: "Uložit změny" }).click();
check("Úprava rezervace uložena", await toast(/Rezervace byla uložena/));
const [ed] = await q("select end_time, admin_note from reservations where id = $1", [pend.id]);
check("Úprava se propsala do DB", ed.end_time === "18:00:00" && ed.admin_note.includes("Zákazník volal"));

// ---- zrušení schválené rezervace ----
await page.getByRole("button", { name: "Zrušit rezervaci" }).first().click();
await page.getByRole("dialog").getByRole("button", { name: "Zrušit rezervaci" }).click();
check("Zrušení rezervace", await toast(/zrušena/));
const tomorrow = (await q("select to_char((now() at time zone 'Europe/Prague')::date + 1, 'YYYY-MM-DD') d"))[0].d;
const avail = await (await page.request.get(`${BASE}/api/availability?from=${tomorrow}&to=${tomorrow}`)).json();
check("Zrušený termín je uvolněn ve veřejné dostupnosti", !avail.items.some((i) => i.crane_id === 2));

// ---- zpětná rezervace administrátorem (mimo provozní dobu) ----
const lastWeek = (await q("select to_char((now() at time zone 'Europe/Prague')::date - 7, 'YYYY-MM-DD') d"))[0].d;
await page.goto(`${BASE}/admin/rezervace/nova?datum=${lastWeek}`);
await page.waitForLoadState("networkidle");
await page.locator("#f-start").selectOption("3");
await page.locator("#f-end").selectOption("5");
await page.locator("#f-company").fill("Zpětná Firma s.r.o.");
await page.waitForSelector("text=Navrhnout novou firmu");
await page.getByText("Navrhnout novou firmu").click();
await page.locator("#f-person").fill("Zpětný Test");
await page.locator("#f-phone").fill("+420777000111");
await page.locator("#f-email").fill("zpetne@example.cz");
await page.getByRole("button", { name: /Vytvořit rezervaci/ }).click();
await page.waitForTimeout(2000);
const back = await q("select status from reservations where date = $1 and start_time = '03:00'", [lastWeek]);
check("Administrátor vytvoří rezervaci zpětně a mimo provozní dobu", back.length === 1 && back[0].status === "approved");

// ---- kalendář: blokace a ruční rezervace ----
await page.goto(`${BASE}/admin/kalendar`);
await page.waitForLoadState("networkidle");
await page.getByRole("tab", { name: "Den", exact: true }).click();
await page.getByRole("button", { name: "Další" }).click();
await page.waitForTimeout(800);
check("Admin kalendář zobrazuje názvy firem", (await page.locator("main").innerText()).includes("Stavby Novák"));
await page.screenshot({ path: `${OUT}/13-admin-kalendar.png`, fullPage: true });
await page.getByRole("button", { name: "Jeřáb 2, 06:00–07:00: Volno" }).click();
await page.getByRole("button", { name: "Jeřáb 2, 07:00–08:00: Volno" }).click();
await page.getByRole("button", { name: "Blokovat", exact: true }).click();
await page.getByRole("dialog").locator("#b-reason").fill("Kontrola lan");
await page.getByRole("dialog").getByRole("button", { name: "Zablokovat termín" }).click();
check("Blokace hodin z kalendáře", await toast(/Vytvořeno blokací: 1/));
const blk = await q("select start_time, end_time from blocked_slots where crane_id = 2 and date = $1", [tomorrow]);
check("Blokace uložena 06:00–08:00", blk.length === 1 && blk[0].start_time === "06:00:00" && blk[0].end_time === "08:00:00");

await page.waitForTimeout(500);
await page.getByRole("button", { name: "Jeřáb 2, 09:00–10:00: Volno" }).click();
await page.getByRole("button", { name: "Vytvořit rezervaci" }).click();
const dlg = page.getByRole("dialog");
await dlg.locator("#f-company").fill("Montáže");
await page.waitForSelector('[role="option"]:has-text("Montáže Dvořák")');
await page.locator('[role="option"]:has-text("Montáže Dvořák")').click();
await dlg.locator("#f-person").fill("Petr Dvořák");
await dlg.locator("#f-phone").fill("+420 602 333 444");
await dlg.locator("#f-email").fill("dvorak@example.cz");
await dlg.getByRole("button", { name: "Vytvořit rezervaci" }).click();
check("Ruční vytvoření schválené rezervace", await toast(/byla vytvořena/));
const man = await q("select status, source from reservations where crane_id = 2 and date = $1 and start_time = '09:00'", [tomorrow]);
check("Ruční rezervace v DB (schválená, zdroj admin)", man[0]?.status === "approved" && man[0]?.source === "admin");

// blokace období přes formulář (Jeřáb 3, 3 dny)
const d5 = (await q("select to_char((now() at time zone 'Europe/Prague')::date + 5, 'YYYY-MM-DD') d"))[0].d;
const d7 = (await q("select to_char((now() at time zone 'Europe/Prague')::date + 7, 'YYYY-MM-DD') d"))[0].d;
const form = page.locator("form").filter({ has: page.locator("#b-from") }).last();
await form.getByRole("button", { name: "Jeřáb 3" }).click();
await form.locator("#b-from").fill(d5);
await form.locator("#b-to").fill(d7);
await form.locator("#b-type").selectOption("service");
await form.locator("#b-reason").fill("Servisní odstávka");
await form.getByRole("button", { name: "Zablokovat termín" }).click();
check("Servisní odstávka na období (3 dny)", await toast(/Vytvořeno blokací: 3/));

// pokus o blokaci přes existující rezervaci
await form.getByRole("button", { name: "Jeřáb 3" }).click(); // odznačit
await form.getByRole("button", { name: "Jeřáb 1" }).click();
await form.locator("#b-from").fill(tomorrow);
await form.locator("#b-to").fill(tomorrow);
await form.getByRole("button", { name: "Zablokovat termín" }).click();
check("Blokace přes aktivní rezervaci je odmítnuta s uvedením rezervace", await toast(/Konfliktní rezervace: R\d{4}/));

// ---- firmy ----
// vytvoř návrh firmy přes veřejné RPC (jako zákazník)
await db.query(`set role service_role; select public.public_create_reservation(1, (now() at time zone 'Europe/Prague')::date + 3, 10, 12, null, 'Jeřábnictví Svoboda', 'Jana Svobodová', '+420 731 000 111', 'svoboda@example.cz', '', null); reset role;`);
await page.goto(`${BASE}/admin/firmy`);
check("Návrh nové firmy je v seznamu ke schválení", (await page.locator("#navrhy input").inputValue()) === "Jeřábnictví Svoboda");
await page.locator("#navrhy").getByRole("button", { name: "Schválit" }).click();
check("Schválení návrhu firmy", await toast(/schválena/));
const [co] = await q("select c.id, (select count(*) from reservations r where r.company_id = c.id)::int n from companies c where name = 'Jeřábnictví Svoboda'");
check("Schválená firma je v evidenci a rezervace je k ní připojena", !!co && co.n === 1);
await page.fill('input[name="q"]', "svob");
await page.getByRole("button", { name: "Hledat" }).click();
await page.waitForURL(/q=svob/, { waitUntil: "commit" });
check("Vyhledávání firem", (await page.locator("tbody tr").count()) === 1);
await page.goto(`${BASE}/admin/firmy`);
await page.locator("#c-name-new").fill("Testovací Firma s.r.o.");
await page.locator("#c-person-new").fill("Tomáš Test");
await page.getByRole("button", { name: "Přidat firmu" }).click();
check("Přidání firmy", await toast(/Firma přidána/));
await page.locator("#c-name-new").fill("testovací   FIRMA s.r.o.");
await page.getByRole("button", { name: "Přidat firmu" }).click();
await page.waitForTimeout(800);
check("Duplicitní firma podle názvu je odmítnuta", (await page.getByText("Firma s tímto názvem již existuje.").count()) > 0);
await page.screenshot({ path: `${OUT}/14-admin-firmy.png`, fullPage: true });
await page.goto(`${BASE}/admin/firmy/${co.id}`);
check("Detail firmy s historií rezervací", (await page.locator("tbody tr").count()) === 1);

// ---- nastavení ----
await page.goto(`${BASE}/admin/nastaveni`);
await page.locator("#s-phone").fill("+420 266 111 222");
await page.getByRole("button", { name: "Uložit nastavení" }).click();
check("Uložení nastavení", await toast(/Nastavení uloženo/));
await page.goto(BASE);
check("Změněný telefon je vidět na veřejném webu", (await page.locator("body").innerText()).includes("+420 266 111 222"));

// ---- audit ----
await page.goto(`${BASE}/admin/audit`);
const audit = await page.locator("tbody").innerText();
check("Audit obsahuje operace administrátora", audit.includes("admin@example.cz") && audit.includes("Blokace") && audit.includes("Nastavení"));

// ---- vyúčtování (měsíční export) ----
{
  const { rows: ap } = await db.query("select to_char(date,'YYYY-MM') m, company_name, company_id from reservations where status='approved' order by date limit 1");
  check("Pro vyúčtování existuje schválená rezervace", ap.length === 1);
  const mo = ap[0].m;
  await page.goto(`${BASE}/admin/vyuctovani?mesic=${mo}`);
  const txt = await page.locator("main").innerText();
  check("Vyúčtování zobrazuje souhrn a firmu", /Souhrn/i.test(txt) && txt.includes(ap[0].company_name), mo);
  await page.screenshot({ path: `${OUT}/16-vyuctovani.png`, fullPage: true });
  const res = await page.request.get(`${BASE}/api/admin/export?mesic=${mo}`);
  const buf = await res.body();
  check("Export PDF (všechny firmy)", res.status() === 200 && res.headers()["content-type"] === "application/pdf" && buf.subarray(0, 4).toString() === "%PDF" && buf.length > 2000, `${res.status()} ${buf.length}`);
  (await import("node:fs")).writeFileSync(`${OUT}/vyuctovani.pdf`, buf);
  if (ap[0].company_id) {
    const r2 = await page.request.get(`${BASE}/api/admin/export?mesic=${mo}&firma=${ap[0].company_id}`);
    check("Export PDF filtrovaný na firmu", r2.status() === 200 && /filename="vyuctovani-jerabu-.*\.pdf"/.test(r2.headers()["content-disposition"] ?? ""), r2.headers()["content-disposition"]);
  }
}

// ---- odhlášení ----
await page.goto(`${BASE}/admin`);
await page.getByRole("button", { name: "Odhlásit" }).last().click();
await page.waitForURL(/admin\/login/, { waitUntil: "commit" });
await page.goto(`${BASE}/admin/firmy`);
check("Po odhlášení není administrace přístupná", page.url().includes("/admin/login"));
{
  const r = await page.request.get(`${BASE}/api/admin/export`);
  check("Export bez přihlášení odmítnut", r.status() === 401, String(r.status()));
}

// ---- mobil ----
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const mp = await m.newPage();
await mp.goto(`${BASE}/admin/login`);
await mp.waitForLoadState("networkidle");
await mp.fill("#email", "admin@example.cz");
await mp.fill("#password", "test-heslo-123");
await mp.click("button[type=submit]");
await mp.waitForURL(`${BASE}/admin`, { waitUntil: "commit" });
await mp.goto(`${BASE}/admin/rezervace`);
check("Administrace na mobilu – bez vodorovného přetečení stránky", !(await mp.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
await mp.screenshot({ path: `${OUT}/15-admin-mobil.png` });
await m.close();

check("Žádné chyby v konzoli prohlížeče", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
await db.end();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} kontrol prošlo`);
process.exit(failed.length ? 1 : 0);
