import { describe, expect, it, beforeAll } from "vitest";
import { renderEmail, escapeHtml } from "@/lib/email/templates";
import { dbErrorMessage } from "@/lib/errors";
import {
  addDays,
  addMonths,
  daySlots,
  endOfMonth,
  formatDateLong,
  isIsoDate,
  isRangeFree,
  pragueNow,
  rangeLabel,
  startOfWeek,
  timeToHour,
} from "@/lib/time";
import { publicReservationSchema } from "@/lib/validation";

describe("Práce s datem – Europe/Prague", () => {
  it("pragueNow respektuje letní i zimní čas", () => {
    // 2026-07-01 10:30 UTC = 12:30 SELČ; 2026-12-01 10:30 UTC = 11:30 SEČ
    expect(pragueNow(new Date("2026-07-01T10:30:00Z"))).toMatchObject({ date: "2026-07-01", hour: 12 });
    expect(pragueNow(new Date("2026-12-01T10:30:00Z"))).toMatchObject({ date: "2026-12-01", hour: 11 });
    // půlnoc přes den: 2026-12-31 23:30 UTC = 1. 1. 2027 00:30 v Praze
    expect(pragueNow(new Date("2026-12-31T23:30:00Z"))).toMatchObject({ date: "2027-01-01", hour: 0 });
  });
  it("aritmetika dat přes přechod času nevynechá ani nezdvojí den", () => {
    expect(addDays("2026-03-28", 1)).toBe("2026-03-29");
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-10-24", 2)).toBe("2026-10-26");
    expect(startOfWeek("2026-12-13")).toBe("2026-12-07"); // neděle -> pondělí
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(addMonths("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("validace a formátování", () => {
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(rangeLabel(6, 22)).toBe("06:00–22:00");
    expect(timeToHour("24:00:00")).toBe(24);
    expect(formatDateLong("2026-12-08")).toBe("úterý 8. 12. 2026");
  });
});

describe("Sloty", () => {
  const items = [
    { crane_id: 1, date: "2030-01-10", start_hour: 8, end_hour: 10, kind: "approved" as const },
    { crane_id: 1, date: "2030-01-10", start_hour: 12, end_hour: 13, kind: "blocked" as const },
    { crane_id: 2, date: "2030-01-10", start_hour: 8, end_hour: 9, kind: "pending" as const },
  ];
  const now = { date: "2030-01-01", hour: 9 };
  it("16 slotů denně se správnými stavy", () => {
    const s = daySlots(items, 1, "2030-01-10", 6, 22, now);
    expect(s).toHaveLength(16);
    expect(s.find((x) => x.hour === 8)?.kind).toBe("approved");
    expect(s.find((x) => x.hour === 10)?.kind).toBe("free");
    expect(s.find((x) => x.hour === 12)?.kind).toBe("blocked");
  });
  it("kontrola volného rozsahu včetně minulosti", () => {
    expect(isRangeFree(items, 1, "2030-01-10", 10, 12, now)).toBe(true);
    expect(isRangeFree(items, 1, "2030-01-10", 9, 11, now)).toBe(false);
    expect(isRangeFree(items, 1, "2030-01-10", 11, 13, now)).toBe(false);
    expect(isRangeFree(items, 3, "2030-01-10", 6, 22, now)).toBe(true);
    expect(isRangeFree([], 1, "2030-01-01", 9, 10, now)).toBe(false); // právě probíhající hodina
  });
});

describe("Validace formuláře", () => {
  const base = {
    crane_id: 1,
    date: "2030-01-10",
    start_hour: 8,
    end_hour: 10,
    company_id: null,
    company_name: "Firma s.r.o.",
    contact_person: "Jan Novák",
    phone: "+420 777 123 456",
    email: "Jan@Example.cz",
    consent: true,
    idempotency_key: "4f8e6f9c-3a51-4b1e-9d1c-0a8b7c6d5e4f",
    form_token: "1234567890.abcdef",
  };
  it("platný vstup projde a e-mail se normalizuje", () => {
    const r = publicReservationSchema.safeParse(base);
    expect(r.success).toBe(true);
    expect(r.success && r.data.email).toBe("jan@example.cz");
  });
  it("neplatné hodnoty jsou odmítnuty", () => {
    for (const patch of [
      { end_hour: 8 },
      { start_hour: 7.5 },
      { phone: "123" },
      { email: "neplatny" },
      { consent: false },
      { company_name: "" },
      { website: "http://spam" },
      { date: "2030-13-01" },
    ]) {
      expect(publicReservationSchema.safeParse({ ...base, ...patch }).success, JSON.stringify(patch)).toBe(false);
    }
  });
});

describe("E-mailové šablony", () => {
  const data = {
    reservation_number: "R2026-000001",
    crane_name: "Jeřáb 1",
    date: "2026-12-10",
    start_hour: 6,
    end_hour: 22,
    company_name: '<script>alert("x")</script>',
    contact_person: "Jan",
    phone: "+420 777 123 456",
    email: "jan@example.cz",
    customer_note: "a & b",
    decision_message: "",
    company_pending: false,
  };
  const ctx = { operatorName: "metrostav CZ", operatorEmail: "info@x.cz", operatorPhone: "+420", siteUrl: "https://rezervace.cz", adminUrl: "https://rezervace.cz/admin/rezervace/1" };
  it("předměty dle zadání", () => {
    expect(renderEmail("admin_new_reservation", data, ctx).subject).toBe("NOVÁ REZERVACE JEŘÁBU – ČEKÁ NA SCHVÁLENÍ");
    expect(renderEmail("customer_received", data, ctx).subject).toBe("Vaše žádost o rezervaci byla přijata");
    expect(renderEmail("customer_approved", data, ctx).subject).toBe("Vaše rezervace je potvrzena");
    expect(renderEmail("customer_rejected", data, ctx).subject).toBe("Informace o vaší rezervaci");
    expect(renderEmail("customer_cancelled", data, ctx).subject).toContain("zrušena");
  });
  it("obsah admin e-mailu a escapování HTML", () => {
    const m = renderEmail("admin_new_reservation", data, ctx);
    expect(m.html).toContain("R2026-000001");
    expect(m.html).toContain("06:00–22:00");
    expect(m.html).toContain(ctx.adminUrl);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.text).toContain("Telefon: +420 777 123 456");
  });
  it("přijetí žádosti zdůrazňuje, že rezervace není potvrzená", () => {
    expect(renderEmail("customer_received", data, ctx).text).toContain("NENÍ potvrzená");
  });
  it("escapeHtml", () => expect(escapeHtml(`"'<>&`)).toBe("&quot;&#39;&lt;&gt;&amp;"));
});

describe("Chybové hlášky", () => {
  it("mapují kódy z DB na češtinu", () => {
    expect(dbErrorMessage({ message: "SLOT_UNAVAILABLE" })).toMatch(/obsazen/);
    expect(dbErrorMessage({ message: "RESERVATION_CONFLICT", details: "R2026-000001" })).toContain("R2026-000001");
    expect(dbErrorMessage({ message: "něco jiného" })).toMatch(/nepodařilo/);
  });
});

describe("Podepsaný token formuláře", () => {
  let mod: typeof import("@/lib/request");
  beforeAll(async () => {
    process.env.FORM_SECRET = "unit-test-secret-0123456789abcdefghij";
    mod = await import("@/lib/request");
  });
  it("odmítne příliš rychlé, podvržené i staré tokeny", () => {
    const now = Date.now();
    const t = mod.createFormToken(now - 10_000);
    expect(mod.verifyFormToken(t, now)).toBe("ok");
    expect(mod.verifyFormToken(mod.createFormToken(now - 1000), now)).toBe("too_fast");
    expect(mod.verifyFormToken(mod.createFormToken(now - 7 * 3600_000), now)).toBe("expired");
    expect(mod.verifyFormToken(t.replace(/.$/, "x"), now)).toBe("invalid");
    expect(mod.verifyFormToken(`${now - 10_000}.podpis`, now)).toBe("invalid");
  });
});

describe("minimální předstih 1 den", () => {
  const now = { date: "2026-12-08", hour: 9 };
  it("dnešek ani minulost nelze rezervovat, zítřek ano", async () => {
    const { isPastSlot, firstBookableDate, isRangeFree } = await import("@/lib/time");
    expect(firstBookableDate("2026-12-08")).toBe("2026-12-09");
    expect(isPastSlot("2026-12-08", 20, now)).toBe(true);
    expect(isPastSlot("2026-12-07", 10, now)).toBe(true);
    expect(isPastSlot("2026-12-09", 6, now)).toBe(false);
    expect(isRangeFree([], 1, "2026-12-08", 18, 20, now)).toBe(false);
    expect(isRangeFree([], 1, "2026-12-09", 6, 8, now)).toBe(true);
    // administrace (fiktivní "now") omezena není
    expect(isPastSlot("2026-12-08", 7, { date: "0000-00-00", hour: 0 })).toBe(false);
  });
});
