/**
 * Integrační testy databázové vrstvy (skutečný PostgreSQL + migrace).
 * Spuštění: npm run test:db   (vyžaduje lokální PostgreSQL, viz docs/TESTOVANI.md)
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import {
  asAdmin,
  asAnon,
  asService,
  asUser,
  expectDbError,
  pool,
  pragueDate,
  publicReserve,
  resetData,
} from "./helpers";

let D: string; // budoucí datum
beforeEach(async () => {
  await resetData();
  D = await pragueDate(10);
});
afterAll(async () => {
  await pool.end();
});

const availability = (from: string, to: string) =>
  asAnon((c) =>
    c
      .query("select * from public.get_public_availability($1, $2) order by crane_id, start_hour", [from, to])
      .then((r) => r.rows),
  );

describe("Rezervace – rozsahy časů", () => {
  it("1. rezervace jednoho hodinového slotu", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 9 }));
    expect(r.created).toBe(true);
    expect(r.status).toBe("pending");
    expect(r.reservation_number).toMatch(/^R\d{4}-\d{6}$/);
  });

  it("2. rezervace více hodin", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 9, end: 13 }));
    expect(r.created).toBe(true);
    const rows = await pool.query("select start_time, end_time from reservations where id = $1", [r.id]);
    expect(rows.rows[0]).toEqual({ start_time: "09:00:00", end_time: "13:00:00" });
  });

  it("3. rezervace všech 16 hodin (06–22)", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 6, end: 22 }));
    expect(r.created).toBe(true);
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 12, end: 13 })), "SLOT_UNAVAILABLE");
  });

  it("4. rezervace od 06:00 a 5. končící ve 22:00", async () => {
    const a = await asService((c) => publicReserve(c, { date: D, start: 6, end: 7 }));
    const b = await asService((c) => publicReserve(c, { date: D, start: 21, end: 22 }));
    expect(a.created && b.created).toBe(true);
  });

  it("6. pokus o rezervaci před 06:00 je odmítnut", async () => {
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 5, end: 7 })), "OUTSIDE_OPERATING_HOURS");
  });

  it("7. pokus o rezervaci po 22:00 je odmítnut", async () => {
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 21, end: 23 })), "OUTSIDE_OPERATING_HOURS");
  });

  it("neplatné časy (necelé hodiny, obrácené pořadí) jsou odmítnuty", async () => {
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 10, end: 10 })), "INVALID_TIME");
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 12, end: 10 })), "INVALID_TIME");
    await expectDbError(
      pool.query(
        `insert into reservations (crane_id, company_name, contact_person, phone, email, date, start_time, end_time)
         values (1, 'Firma', 'Jan', '+420777123456', 'a@b.cz', $1, '10:30', '11:00')`,
        [D],
      ),
      "reservations_whole_hours_chk",
    );
  });

  it("rezervace v minulosti a příliš daleko v budoucnu jsou odmítnuty", async () => {
    const past = await pragueDate(-1);
    await expectDbError(asService((c) => publicReserve(c, { date: past, start: 8, end: 9 })), "DATE_IN_PAST");
    const far = await pragueDate(400);
    await expectDbError(asService((c) => publicReserve(c, { date: far, start: 8, end: 9 })), "DATE_TOO_FAR");
  });
});

describe("Rezervace – kolize a souběh", () => {
  it("8. dvojitá rezervace stejného termínu je odmítnuta (i částečný překryv)", async () => {
    await asService((c) => publicReserve(c, { date: D, start: 8, end: 10 }));
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 8, end: 10 })), "SLOT_UNAVAILABLE");
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 9, end: 11 })), "SLOT_UNAVAILABLE");
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 6, end: 22 })), "SLOT_UNAVAILABLE");
    // navazující termín je v pořádku
    const ok = await asService((c) => publicReserve(c, { date: D, start: 10, end: 11 }));
    expect(ok.created).toBe(true);
  });

  it("9. souběžné rezervace stejného termínu – uspěje maximálně jedna", async () => {
    const attempts = Array.from({ length: 20 }, (_, i) =>
      asService((c) =>
        publicReserve(c, { date: D, start: 8 + (i % 3), end: 11, email: `zakaznik${i}@example.cz` }),
      ).then(
        () => "ok",
        (e: Error) => (e.message.includes("SLOT_UNAVAILABLE") ? "conflict" : e.message),
      ),
    );
    const results = await Promise.all(attempts);
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === "conflict")).toHaveLength(19);
    const active = await pool.query("select count(*)::int n from reservations where status in ('pending','approved')");
    expect(active.rows[0].n).toBe(1);
  });

  it("souběžná blokace a rezervace stejného termínu – nikdy nevzniknou obě", async () => {
    for (let round = 0; round < 10; round++) {
      await resetData();
      const [res, blk] = await Promise.allSettled([
        asService((c) => publicReserve(c, { date: D, start: 10, end: 12 })),
        asAdmin((c) =>
          c.query("select public.admin_block_slots(array[1], $1, $1, 11, 13, 'servis', 'service')", [D]),
        ),
      ]);
      const both = res.status === "fulfilled" && blk.status === "fulfilled";
      expect(both).toBe(false);
      expect(res.status === "fulfilled" || blk.status === "fulfilled").toBe(true);
    }
  });

  it("10. různé jeřáby ve stejný čas lze rezervovat", async () => {
    for (const crane of [1, 2, 3, 4]) {
      const r = await asService((c) => publicReserve(c, { crane, date: D, start: 8, end: 12 }));
      expect(r.created).toBe(true);
    }
  });

  it("ochrana proti opakovanému odeslání (idempotency key)", async () => {
    const key = randomUUID();
    const [a, b] = await Promise.all([
      asService((c) => publicReserve(c, { date: D, start: 14, end: 15, key })),
      asService((c) => publicReserve(c, { date: D, start: 14, end: 15, key })),
    ]);
    expect(a.id).toBe(b.id);
    expect([a.created, b.created].filter(Boolean)).toHaveLength(1);
    const c = await asService((c) => publicReserve(c, { date: D, start: 14, end: 15, key }));
    expect(c.created).toBe(false);
    expect(c.id).toBe(a.id);
  });

  it("neaktivní jeřáb nelze rezervovat", async () => {
    await pool.query("update cranes set active = false where id = 4");
    await expectDbError(asService((c) => publicReserve(c, { crane: 4, date: D, start: 8, end: 9 })), "CRANE_NOT_FOUND");
  });
});

describe("Schvalování", () => {
  it("11. schválení rezervace – termín zůstává blokovaný", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 10 }));
    const s = await asAdmin((c) =>
      c.query("select public.admin_set_reservation_status($1, 'approved', '') s", [r.id]).then((x) => x.rows[0].s),
    );
    expect(s).toMatchObject({ status: "approved", previous_status: "pending" });
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 9, end: 10 })), "SLOT_UNAVAILABLE");
    const av = await availability(D, D);
    expect(av).toEqual([
      { crane_id: 1, date: expect.anything(), start_hour: 8, end_hour: 10, kind: "approved", title: "Stavby Novák s.r.o." },
    ]);
  });

  it("12.+14. zamítnutí uvolní všechny hodinové sloty", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 14 }));
    await asAdmin((c) => c.query("select public.admin_set_reservation_status($1, 'rejected', 'Obsazeno servisem')", [r.id]));
    expect(await availability(D, D)).toEqual([]);
    for (const [s, e] of [[8, 9], [9, 11], [13, 14]]) {
      const x = await asService((c) => publicReserve(c, { date: D, start: s, end: e, email: `x${s}@example.cz` }));
      expect(x.created).toBe(true);
    }
  });

  it("13. zrušení schválené rezervace uvolní termín", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 15, end: 18 }));
    await asAdmin((c) => c.query("select public.admin_set_reservation_status($1, 'approved')", [r.id]));
    await asAdmin((c) => c.query("select public.admin_set_reservation_status($1, 'cancelled')", [r.id]));
    const x = await asService((c) => publicReserve(c, { date: D, start: 15, end: 18 }));
    expect(x.created).toBe(true);
  });

  it("nepovolené přechody stavů jsou odmítnuty", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 9 }));
    await asAdmin((c) => c.query("select public.admin_set_reservation_status($1, 'rejected')", [r.id]));
    await expectDbError(
      asAdmin((c) => c.query("select public.admin_set_reservation_status($1, 'approved')", [r.id])),
      "INVALID_TRANSITION",
    );
  });

  it("úprava rezervace kontroluje kolize", async () => {
    const a = await asService((c) => publicReserve(c, { date: D, start: 8, end: 10 }));
    await asService((c) => publicReserve(c, { date: D, start: 12, end: 14, email: "b@example.cz" }));
    const upd = (start: number, end: number) =>
      asAdmin((c) =>
        c.query(
          "select public.admin_update_reservation($1, 1, $2, $3, $4, null, 'Jan Novák', '+420777123456', 'jan@example.cz', '', 'interní poznámka')",
          [a.id, D, start, end],
        ),
      );
    await expectDbError(upd(9, 13), "SLOT_UNAVAILABLE");
    await upd(10, 12);
    const row = await pool.query("select start_time, end_time, admin_note from reservations where id = $1", [a.id]);
    expect(row.rows[0]).toEqual({ start_time: "10:00:00", end_time: "12:00:00", admin_note: "interní poznámka" });
  });

  it("administrátor může ručně vytvořit schválenou rezervaci (nová firma rovnou založena)", async () => {
    const r = await asAdmin((c) =>
      c
        .query(
          "select public.admin_create_reservation(2, $1, 6, 8, null, 'Nová Firma a.s.', 'Petr', '+420602000000', 'p@firma.cz', '', 'telefonicky', 'approved') r",
          [D],
        )
        .then((x) => x.rows[0].r),
    );
    expect(r.status).toBe("approved");
    const comp = await pool.query("select count(*)::int n from companies where name = 'Nová Firma a.s.'");
    expect(comp.rows[0].n).toBe(1);
  });
});

describe("Blokace", () => {
  it("15. blokovaný termín nelze rezervovat; blokace celého dne a období", async () => {
    const r = await asAdmin((c) =>
      c
        .query("select public.admin_block_slots(array[1,2], $1, ($1::date + 2), 6, 22, 'Servis', 'service') r", [D])
        .then((x) => x.rows[0].r),
    );
    expect(r.count).toBe(6);
    await expectDbError(asService((c) => publicReserve(c, { crane: 2, date: D, start: 10, end: 11 })), "SLOT_BLOCKED");
    const ok = await asService((c) => publicReserve(c, { crane: 3, date: D, start: 10, end: 11 }));
    expect(ok.created).toBe(true);
    const av = await availability(D, D);
    expect(av.filter((x) => x.kind === "blocked")).toHaveLength(2);
  });

  it("blokace jednotlivé hodiny a kolize s aktivní rezervací", async () => {
    await asAdmin((c) => c.query("select public.admin_block_slots(array[1], $1, $1, 12, 13, 'Oběd', 'manual')", [D]));
    await expectDbError(asService((c) => publicReserve(c, { date: D, start: 11, end: 13 })), "SLOT_BLOCKED");
    await asService((c) => publicReserve(c, { date: D, start: 8, end: 9 }));
    await expectDbError(
      asAdmin((c) => c.query("select public.admin_block_slots(array[1], $1, $1, 6, 22, 'x', 'full_day')", [D])),
      "RESERVATION_CONFLICT",
    );
  });
});

describe("Firmy", () => {
  it("16. návrh nové firmy se uloží jako požadavek, ne jako ověřená firma", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 9, companyName: "  Jeřáby   Plus s.r.o. " }));
    expect(r.company_request_created).toBe(true);
    const comp = await pool.query("select count(*)::int n from companies");
    expect(comp.rows[0].n).toBe(0);
    const req = await pool.query("select name, status from company_requests");
    expect(req.rows).toEqual([{ name: "Jeřáby   Plus s.r.o.", status: "pending" }]);
    // druhý návrh se stejným názvem (jiná velikost písmen) se připojí ke stejnému požadavku
    const r2 = await asService((c) =>
      publicReserve(c, { date: D, start: 9, end: 10, companyName: "jeřáby plus S.R.O.", email: "b@example.cz" }),
    );
    expect(r2.company_request_created).toBe(false);
    expect((await pool.query("select count(*)::int n from company_requests")).rows[0].n).toBe(1);
  });

  it("17. schválení nové firmy vytvoří firmu a připojí rezervace", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 9, companyName: "Montáže Dvořák" }));
    const req = await pool.query("select id from company_requests");
    const out = await asAdmin((c) =>
      c.query("select public.admin_approve_company_request($1) r", [req.rows[0].id]).then((x) => x.rows[0].r),
    );
    const res = await pool.query("select company_id, company_request_id, company_name from reservations where id = $1", [r.id]);
    expect(res.rows[0]).toEqual({ company_id: out.company_id, company_request_id: null, company_name: "Montáže Dvořák" });
    // další rezervace se stejným názvem už použije existující firmu
    const r3 = await asService((c) =>
      publicReserve(c, { date: D, start: 10, end: 11, companyName: "MONTÁŽE DVOŘÁK", email: "c@example.cz" }),
    );
    expect(r3.company_request_created).toBe(false);
    const linked = await pool.query("select company_id from reservations where id = $1", [r3.id]);
    expect(linked.rows[0].company_id).toBe(out.company_id);
  });

  it("zamezení duplicitním firmám podle názvu", async () => {
    await pool.query("insert into companies (name) values ('ACME s.r.o.')");
    await expectDbError(pool.query("insert into companies (name) values ('  acme   S.R.O. ')"), "companies_name_normalized_uidx");
  });

  it("18. vyhledávání firem (našeptávač vrací jen id a název)", async () => {
    await pool.query(
      "insert into companies (name, phone, email) values ('Stavby Novák', '+420111', 'tajne@x.cz'), ('Novotný a syn', '', ''), ('Beton 100%', '', '')",
    );
    const rows = await asService((c) => c.query("select * from public.search_companies('nov')").then((r) => r.rows));
    expect(rows.map((r) => r.name).sort()).toEqual(["Novotný a syn", "Stavby Novák"]);
    expect(Object.keys(rows[0]).sort()).toEqual(["id", "name"]);
    // zástupné znaky LIKE jsou escapovány
    const pct = await asService((c) => c.query("select * from public.search_companies('0%')").then((r) => r.rows));
    expect(pct.map((r) => r.name)).toEqual(["Beton 100%"]);
    const none = await asService((c) => c.query("select * from public.search_companies('%')").then((r) => r.rows));
    expect(none).toEqual([]);
  });
});

describe("Zabezpečení (RLS a oprávnění)", () => {
  it("21. nepřihlášený uživatel (anon) nemá přístup k interním tabulkám", async () => {
    await asService((c) => publicReserve(c, { date: D, start: 8, end: 9 }));
    for (const t of ["reservations", "companies", "company_requests", "email_logs", "audit_log", "admin_users", "app_settings", "blocked_slots"]) {
      await expectDbError(asAnon((c) => c.query(`select * from public.${t}`)), "permission denied");
    }
  });

  it("22. přihlášený uživatel, který není admin, nevidí žádná interní data", async () => {
    await asService((c) => publicReserve(c, { date: D, start: 8, end: 9 }));
    const rows = await asUser((c) => c.query("select * from public.reservations").then((r) => r.rows));
    expect(rows).toEqual([]);
    await expectDbError(asUser((c) => c.query("select public.admin_dashboard_stats()")), "FORBIDDEN");
    await expectDbError(
      asUser((c) => c.query("select public.admin_block_slots(array[1], $1, $1, 6, 7, '', 'manual')", [D])),
      "FORBIDDEN",
    );
    const upd = await asUser((c) => c.query("update public.reservations set status = 'approved'").then((r) => r.rowCount));
    expect(upd).toBe(0);
  });

  it("anon nemůže obejít server a volat vytvoření rezervace / našeptávač přímo", async () => {
    await expectDbError(asAnon((c) => publicReserve(c, { date: D, start: 8, end: 9 })), "permission denied");
    await expectDbError(asAnon((c) => c.query("select * from public.search_companies('abc')")), "permission denied");
    await expectDbError(asAnon((c) => c.query("select public.admin_dashboard_stats()")), "permission denied");
  });

  it("veřejná dostupnost neobsahuje kontaktní údaje ani neověřený název firmy", async () => {
    await asService((c) => publicReserve(c, { date: D, start: 8, end: 9, note: "tajná poznámka" }));
    const av = await availability(D, D);
    expect(Object.keys(av[0]).sort()).toEqual(["crane_id", "date", "end_hour", "kind", "start_hour", "title"]);
    // čekající rezervace nové (neschválené) firmy – název se veřejně nezobrazí
    expect(av[0].title).toBeNull();
    expect(JSON.stringify(av)).not.toMatch(/Novák|example\.cz|tajná|777/);
    const settings = await asAnon((c) => c.query("select public.get_public_settings() s").then((r) => r.rows[0].s));
    expect(settings).not.toHaveProperty("admin_email");
  });

  it("veřejná dostupnost: čekající rezervace firmy z adresáře ukazuje název firmy, blokace ne", async () => {
    const co = await pool.query("insert into companies (name) values ('Jeřáby Brno a.s.') returning id");
    await asService((c) => publicReserve(c, { date: D, start: 8, end: 9, companyId: co.rows[0].id }));
    await asAdmin((c) => c.query("select public.admin_block_slots(array[1], $1, $1, 12, 13, 'Interní důvod', 'manual')", [D]));
    const av = await availability(D, D);
    expect(av.map((x) => [x.kind, x.title])).toEqual([
      ["pending", "Jeřáby Brno a.s."],
      ["blocked", null],
    ]);
  });

  it("admin vidí data a operace se zapisují do auditu", async () => {
    const r = await asService((c) => publicReserve(c, { date: D, start: 8, end: 9 }));
    await asAdmin((c) => c.query("select public.admin_set_reservation_status($1, 'approved')", [r.id]));
    const rows = await asAdmin((c) => c.query("select id from public.reservations").then((x) => x.rows));
    expect(rows).toHaveLength(1);
    const audit = await pool.query(
      "select actor_id, action from audit_log where entity = 'reservations' and entity_id = $1 order by id",
      [r.id],
    );
    expect(audit.rows.map((a) => a.action)).toEqual(["insert", "update"]);
    expect(audit.rows[1].actor_id).toBe("00000000-0000-4000-8000-000000000001");
  });

  it("rate limiting veřejného formuláře", async () => {
    const hits = [];
    for (let i = 0; i < 6; i++) {
      hits.push(await asService((c) => c.query("select public.rate_limit_hit('ip:1.2.3.4', 5, 600) ok").then((r) => r.rows[0].ok)));
    }
    expect(hits).toEqual([true, true, true, true, true, false]);
  });
});

describe("Časová zóna Europe/Prague", () => {
  it("rezervace v den přechodu na letní a zimní čas mají správnou délku", async () => {
    // poslední neděle v březnu / říjnu příštího roku
    const y = new Date().getFullYear() + 1;
    const lastSunday = (month: number) => {
      const d = new Date(Date.UTC(y, month + 1, 0));
      d.setUTCDate(d.getUTCDate() - d.getUTCDay());
      return d.toISOString().slice(0, 10);
    };
    await pool.query("update app_settings set max_days_ahead = 1095");
    for (const day of [lastSunday(2), lastSunday(9)]) {
      const r = await asService((c) => publicReserve(c, { date: day, start: 6, end: 22, email: `dst${day}@example.cz` }));
      expect(r.created).toBe(true);
      const x = await pool.query(
        `select extract(epoch from ((date + end_time) at time zone 'Europe/Prague') - ((date + start_time) at time zone 'Europe/Prague'))/3600 h
         from reservations where id = $1`,
        [r.id],
      );
      expect(Number(x.rows[0].h)).toBe(16); // provozní hodiny nikdy nekříží přechod (02:00–03:00)
    }
  });
});
