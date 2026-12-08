import "server-only";
import { createClient } from "@/lib/supabase/server";
import { endOfMonth, formatDate, rangeLabel, timeToHour } from "@/lib/time";

/** Jedna řádka výkazu (pouze schválené rezervace). */
export interface BillingRow {
  id: string;
  number: string;
  date: string;
  crane: string;
  craneId: number;
  start: number;
  end: number;
  hours: number;
  company: string;
  companyId: string | null;
  note: string;
}

export interface BillingCompany {
  key: string;
  company: string;
  rows: BillingRow[];
  hours: number;
  /** hodiny po jeřábech, seřazeno podle id jeřábu */
  byCrane: { crane: string; craneId: number; hours: number }[];
}

export interface BillingReport {
  month: string; // YYYY-MM
  from: string;
  to: string;
  companyFilter: string | null;
  companies: BillingCompany[];
  totalHours: number;
  totalRows: number;
}

const MONTHS_GEN = [
  "leden", "únor", "březen", "duben", "květen", "červen",
  "červenec", "srpen", "září", "říjen", "listopad", "prosinec",
];

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS_GEN[m - 1]} ${y}`;
}

export function isMonth(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

/** Sestaví výkaz využití jeřábů za měsíc (volitelně jen pro jednu firmu). Volat jen po ověření admina. */
export async function getBillingReport(month: string, companyId: string | null): Promise<BillingReport> {
  const from = `${month}-01`;
  const to = endOfMonth(from);
  const supabase = await createClient();
  let q = supabase
    .from("reservations")
    .select("id, reservation_number, date, start_time, end_time, crane_id, company_id, company_name, customer_note, cranes(name)")
    .eq("status", "approved")
    .gte("date", from)
    .lte("date", to)
    .order("date")
    .order("start_time")
    .limit(5000);
  if (companyId) q = q.eq("company_id", companyId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);

  const map = new Map<string, BillingCompany>();
  for (const r of data ?? []) {
    const start = timeToHour(r.start_time);
    const end = timeToHour(r.end_time);
    const crane = (r.cranes as unknown as { name: string } | null)?.name ?? `J${r.crane_id}`;
    const row: BillingRow = {
      id: r.id,
      number: r.reservation_number,
      date: r.date,
      crane,
      craneId: r.crane_id,
      start,
      end,
      hours: end - start,
      company: r.company_name,
      companyId: r.company_id,
      note: (r.customer_note ?? "").trim(),
    };
    const key = r.company_id ?? `name:${r.company_name.toLowerCase()}`;
    let c = map.get(key);
    if (!c) {
      c = { key, company: r.company_name, rows: [], hours: 0, byCrane: [] };
      map.set(key, c);
    }
    c.rows.push(row);
    c.hours += row.hours;
    const bc = c.byCrane.find((x) => x.craneId === row.craneId);
    if (bc) bc.hours += row.hours;
    else c.byCrane.push({ crane, craneId: row.craneId, hours: row.hours });
  }
  const companies = [...map.values()].sort((a, b) => a.company.localeCompare(b.company, "cs"));
  for (const c of companies) c.byCrane.sort((a, b) => a.craneId - b.craneId);
  return {
    month,
    from,
    to,
    companyFilter: companyId,
    companies,
    totalHours: companies.reduce((s, c) => s + c.hours, 0),
    totalRows: companies.reduce((s, c) => s + c.rows.length, 0),
  };
}

export const billingCells = (r: BillingRow) => ({
  date: formatDate(r.date),
  time: rangeLabel(r.start, r.end),
});

/** 1 rezervace, 2–4 rezervace, 5+ rezervací */
export function reservationsLabel(n: number): string {
  return `${n} ${n >= 2 && n <= 4 ? "rezervace" : n === 1 ? "rezervace" : "rezervací"}`;
}
