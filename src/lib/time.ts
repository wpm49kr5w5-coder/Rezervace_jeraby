/**
 * Práce s datem a časem. Všechna data jsou řetězce "YYYY-MM-DD" v místním
 * čase Europe/Prague, hodiny jsou celá čísla 0–24. Aritmetika nad daty
 * probíhá v UTC, takže ji neovlivní letní/zimní čas prohlížeče ani serveru.
 */
import { TIME_ZONE } from "./constants";
import type { CalendarItem } from "./types";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Aktuální datum a hodina v Praze. */
export function pragueNow(at: Date = new Date()): { date: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

function toUtc(d: string): Date {
  return new Date(`${d}T00:00:00Z`);
}
function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtc(x);
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}

/** Pondělí týdne, do kterého datum patří. */
export function startOfWeek(d: string): string {
  const dow = (toUtc(d).getUTCDay() + 6) % 7; // 0 = pondělí
  return addDays(d, -dow);
}

export function startOfMonth(d: string): string {
  return `${d.slice(0, 7)}-01`;
}

export function endOfMonth(d: string): string {
  const x = toUtc(startOfMonth(d));
  x.setUTCMonth(x.getUTCMonth() + 1);
  x.setUTCDate(0);
  return fromUtc(x);
}

export function addMonths(d: string, n: number): string {
  const x = toUtc(startOfMonth(d));
  x.setUTCMonth(x.getUTCMonth() + n);
  return fromUtc(x);
}

export function dayOfWeek(d: string): number {
  return (toUtc(d).getUTCDay() + 6) % 7;
}

const WEEKDAYS = ["pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota", "neděle"];
const WEEKDAYS_SHORT = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
const MONTHS = [
  "leden", "únor", "březen", "duben", "květen", "červen",
  "červenec", "srpen", "září", "říjen", "listopad", "prosinec",
];

export function weekdayName(d: string): string {
  return WEEKDAYS[dayOfWeek(d)];
}
export function weekdayShort(d: string): string {
  return WEEKDAYS_SHORT[dayOfWeek(d)];
}
export function monthName(d: string): string {
  return MONTHS[Number(d.slice(5, 7)) - 1];
}

/** 8. 12. 2026 */
export function formatDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  return `${day}. ${m}. ${y}`;
}

/** pondělí 8. 12. 2026 */
export function formatDateLong(d: string): string {
  return `${weekdayName(d)} ${formatDate(d)}`;
}

export function hourLabel(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

export function rangeLabel(start: number, end: number): string {
  return `${hourLabel(start)}–${hourLabel(end)}`;
}

/** "08:00:00" -> 8, "24:00:00" -> 24 */
export function timeToHour(t: string): number {
  return Number(t.slice(0, 2));
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("cs-CZ", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function hoursRange(open: number, close: number): number[] {
  return Array.from({ length: close - open }, (_, i) => open + i);
}

export type CellKind = "free" | "pending" | "approved" | "blocked" | "past";

/** Minimální předstih veřejné rezervace ve dnech (rezervovat lze nejdříve na zítřek). */
export const MIN_DAYS_AHEAD = 1;

/** Nejbližší den, na který lze veřejně rezervovat. */
export function firstBookableDate(today: string): string {
  return addDays(today, MIN_DAYS_AHEAD);
}

/**
 * Nelze slot (date, hour) veřejně rezervovat kvůli času? Minulost, dnešek
 * i probíhající hodina – rezervovat lze nejdříve 1 den předem.
 * (Parametr hour je zachován kvůli administraci, která předává fiktivní "now".)
 */
export function isPastSlot(date: string, hour: number, now: { date: string; hour: number }): boolean {
  if (now.date === "0000-00-00") return false;
  return date < firstBookableDate(now.date) || (date === now.date && hour <= now.hour);
}

/** Stav každé hodiny jednoho jeřábu v jednom dni. Priorita: blokace > schváleno > čeká. */
export function daySlots(
  items: CalendarItem[],
  craneId: number,
  date: string,
  open: number,
  close: number,
  now: { date: string; hour: number },
): { hour: number; kind: CellKind; item?: CalendarItem }[] {
  const rank = { blocked: 3, approved: 2, pending: 1 } as const;
  return hoursRange(open, close).map((hour) => {
    let best: CalendarItem | undefined;
    for (const it of items) {
      if (it.crane_id !== craneId || it.date !== date) continue;
      if (hour < it.start_hour || hour >= it.end_hour) continue;
      if (!best || rank[it.kind] > rank[best.kind]) best = it;
    }
    if (best) return { hour, kind: best.kind, item: best };
    return { hour, kind: isPastSlot(date, hour, now) ? "past" : "free" };
  });
}

/** Lze rezervovat souvislý rozsah [start, end)? */
export function isRangeFree(
  items: CalendarItem[],
  craneId: number,
  date: string,
  start: number,
  end: number,
  now: { date: string; hour: number },
): boolean {
  if (start >= end) return false;
  for (let h = start; h < end; h++) if (isPastSlot(date, h, now)) return false;
  return !items.some(
    (it) => it.crane_id === craneId && it.date === date && it.start_hour < end && it.end_hour > start,
  );
}
