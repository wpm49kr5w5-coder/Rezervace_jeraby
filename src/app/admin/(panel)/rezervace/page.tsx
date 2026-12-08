import { Plus } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StatusActions } from "@/components/admin/status-actions";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { STATUS_LABELS, type ReservationStatus } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatDate, isIsoDate, rangeLabel, timeToHour, weekdayShort } from "@/lib/time";
import type { Reservation } from "@/lib/types";

export const metadata = { title: "Rezervace" };
const PAGE_SIZE = 50;

type Row = Reservation & { cranes: { name: string } | null };

export default async function ReservationsPage({ searchParams }: PageProps<"/admin/rezervace">) {
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const f = {
    od: isIsoDate(get("od")) ? get("od") : "",
    do: isIsoDate(get("do")) ? get("do") : "",
    jerab: /^\d+$/.test(get("jerab")) ? get("jerab") : "",
    firma: get("firma").slice(0, 100),
    stav: get("stav") in STATUS_LABELS ? get("stav") : "",
    email: get("email") === "failed" ? "failed" : "",
  };
  const page = Math.max(1, Number(get("strana")) || 1);

  const supabase = await createClient();
  const { data: cranes } = await supabase.from("cranes").select("id, name").order("sort_order");

  let q = supabase
    .from("reservations")
    .select("*, cranes(name)", { count: "exact" })
    .order("date", { ascending: !!f.od })
    .order("start_time")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (f.od) q = q.gte("date", f.od);
  if (f.do) q = q.lte("date", f.do);
  if (f.jerab) q = q.eq("crane_id", Number(f.jerab));
  if (f.stav) q = q.eq("status", f.stav);
  if (f.firma) q = q.ilike("company_name", `%${f.firma.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
  if (f.email) {
    const { data: logs } = await supabase.from("email_logs").select("reservation_id").eq("status", "failed").limit(500);
    q = q.in("id", [...new Set((logs ?? []).map((l) => l.reservation_id).filter(Boolean))] as string[]);
  }
  const { data, count, error } = await q;
  const rows = (data ?? []) as Row[];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries({ ...f, strana: String(p) }).filter(([, v]) => v));
    return `?${u.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Rezervace"
        description={`Nalezeno: ${count ?? 0}`}
        actions={
          <Button asChild>
            <Link href="/admin/rezervace/nova">
              <Plus /> Nová rezervace
            </Link>
          </Button>
        }
      />

      <form className="mb-4 grid gap-3 bg-white p-4 sm:grid-cols-2 lg:grid-cols-6" method="get">
        <label className="text-sm font-bold">
          Datum od
          <Input type="date" name="od" defaultValue={f.od} className="mt-1" />
        </label>
        <label className="text-sm font-bold">
          Datum do
          <Input type="date" name="do" defaultValue={f.do} className="mt-1" />
        </label>
        <label className="text-sm font-bold">
          Jeřáb
          <Select name="jerab" defaultValue={f.jerab} className="mt-1">
            <option value="">Všechny</option>
            {cranes?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </label>
        <label className="text-sm font-bold">
          Firma
          <Input name="firma" defaultValue={f.firma} placeholder="Název firmy" className="mt-1" />
        </label>
        <label className="text-sm font-bold">
          Stav
          <Select name="stav" defaultValue={f.stav} className="mt-1">
            <option value="">Všechny</option>
            {(Object.keys(STATUS_LABELS) as ReservationStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
        </label>
        <div className="flex items-end gap-2">
          <Button type="submit" variant="dark" className="flex-1">
            Filtrovat
          </Button>
          <Button asChild variant="ghost">
            <Link href="/admin/rezervace">Zrušit</Link>
          </Button>
        </div>
        {f.email && <input type="hidden" name="email" value="failed" />}
      </form>
      {f.email && <p className="mb-3 text-sm font-bold text-brand">Zobrazeny pouze rezervace s neodeslaným e-mailem.</p>}
      {error && <p className="mb-3 text-brand">Chyba načítání: {error.message}</p>}

      {/* Tabulka – desktop */}
      <div className="hidden overflow-x-auto bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink text-xs tracking-wide text-white uppercase">
            <tr>
              {["Datum", "Jeřáb", "Čas", "Firma", "Kontaktní osoba", "Telefon", "E-mail", "Stav", "Akce"].map((h) => (
                <th key={h} className="px-3 py-3 font-bold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-surface">
                <td className="px-3 py-3 whitespace-nowrap">
                  <Link href={`/admin/rezervace/${r.id}`} className="font-bold hover:text-brand">
                    {weekdayShort(r.date)} {formatDate(r.date)}
                  </Link>
                  <div className="font-mono text-xs text-muted">{r.reservation_number}</div>
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{r.cranes?.name}</td>
                <td className="px-3 py-3 font-bold whitespace-nowrap">{rangeLabel(timeToHour(r.start_time), timeToHour(r.end_time))}</td>
                <td className="px-3 py-3">
                  {r.company_name}
                  {!r.company_id && r.company_request_id && <span className="ml-1 text-xs font-bold text-pending">(nová)</span>}
                </td>
                <td className="px-3 py-3">{r.contact_person}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  <a href={`tel:${r.phone.replace(/\s/g, "")}`} className="hover:underline">
                    {r.phone}
                  </a>
                </td>
                <td className="px-3 py-3">
                  <a href={`mailto:${r.email}`} className="break-all hover:underline">
                    {r.email}
                  </a>
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <StatusActions id={r.id} status={r.status} compact />
                    <Link href={`/admin/rezervace/${r.id}`} className="text-sm font-bold text-brand hover:underline">
                      Detail
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-muted">
                  Žádné rezervace neodpovídají filtru.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Karty – mobil */}
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div key={r.id} className="bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/admin/rezervace/${r.id}`} className="font-bold">
                {weekdayShort(r.date)} {formatDate(r.date)} · {rangeLabel(timeToHour(r.start_time), timeToHour(r.end_time))}
              </Link>
              <StatusBadge status={r.status} />
            </div>
            <p className="mt-1 text-sm">
              {r.cranes?.name} · {r.company_name}
            </p>
            <p className="text-sm text-ink-soft">
              {r.contact_person} · <a href={`tel:${r.phone.replace(/\s/g, "")}`}>{r.phone}</a>
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <StatusActions id={r.id} status={r.status} compact />
              <Link href={`/admin/rezervace/${r.id}`} className="text-sm font-bold text-brand">
                Detail →
              </Link>
            </div>
          </div>
        ))}
        {!rows.length && <p className="bg-white p-6 text-center text-muted">Žádné rezervace neodpovídají filtru.</p>}
      </div>

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-2" aria-label="Stránkování">
          {page > 1 && (
            <Link href={qs(page - 1)} className="border border-ink px-3 py-2 text-sm font-bold">
              ← Předchozí
            </Link>
          )}
          <span className="px-3 text-sm">
            Strana {page} z {pages}
          </span>
          {page < pages && (
            <Link href={qs(page + 1)} className="border border-ink px-3 py-2 text-sm font-bold">
              Další →
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
