import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StatusActions } from "@/components/admin/status-actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateLong, rangeLabel, timeToHour } from "@/lib/time";
import type { Reservation } from "@/lib/types";

export const metadata = { title: "Dashboard" };

interface Stats {
  today: string;
  week_start: string;
  week_end: string;
  hours_per_day: number;
  reservations_today: number;
  reservations_week: number;
  pending: number;
  approved: number;
  rejected: number;
  cancelled: number;
  companies: number;
  company_requests_pending: number;
  emails_failed: number;
  cranes: {
    id: number;
    name: string;
    active: boolean;
    approved_hours_today: number;
    pending_hours_today: number;
    blocked_hours_today: number;
    booked_hours_week: number;
  }[];
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const [{ data: stats, error }, { data: pendingList }] = await Promise.all([
    supabase.rpc("admin_dashboard_stats"),
    supabase
      .from("reservations")
      .select("*, cranes(name)")
      .eq("status", "pending")
      .order("date")
      .order("start_time")
      .limit(10),
  ]);
  if (error || !stats) return <p className="text-brand">Statistiky se nepodařilo načíst: {error?.message}</p>;
  const s = stats as Stats;
  const H = s.hours_per_day;

  const cards = [
    { label: "Rezervace dnes", value: s.reservations_today, href: `/admin/rezervace?od=${s.today}&do=${s.today}` },
    { label: "Rezervace tento týden", value: s.reservations_week, href: `/admin/rezervace?od=${s.week_start}&do=${s.week_end}` },
    { label: "Čeká na schválení", value: s.pending, href: "/admin/rezervace?stav=pending", accent: "border-pending" },
    { label: "Schválené", value: s.approved, href: "/admin/rezervace?stav=approved", accent: "border-approved" },
    { label: "Zamítnuté", value: s.rejected, href: "/admin/rezervace?stav=rejected" },
    { label: "Evidované firmy", value: s.companies, href: "/admin/firmy" },
  ];

  return (
    <>
      <PageHeader title="Dashboard" description={`Dnes je ${formatDateLong(s.today)}`} />

      {(s.company_requests_pending > 0 || s.emails_failed > 0) && (
        <div className="mb-6 space-y-2">
          {s.company_requests_pending > 0 && (
            <Link href="/admin/firmy#navrhy" className="flex items-center gap-3 border-l-4 border-pending bg-white px-4 py-3 text-sm font-bold hover:bg-pending-bg">
              <AlertTriangle className="size-4 text-pending" /> Návrhy nových firem čekající na schválení: {s.company_requests_pending}
            </Link>
          )}
          {s.emails_failed > 0 && (
            <Link href="/admin/rezervace?email=failed" className="flex items-center gap-3 border-l-4 border-brand bg-white px-4 py-3 text-sm font-bold hover:bg-approved-bg">
              <AlertTriangle className="size-4 text-brand" /> Neodeslané e-maily: {s.emails_failed} (lze odeslat znovu v detailu rezervace)
            </Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <Link key={c.label} href={c.href} className={`border-t-4 bg-white p-4 hover:shadow-sm ${c.accent ?? "border-ink"}`}>
            <p className="text-xs font-bold tracking-wide text-muted uppercase">{c.label}</p>
            <p className="mt-2 text-3xl font-bold">{c.value}</p>
          </Link>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Obsazenost jeřábů dnes</CardTitle>
            <Link href="/admin/kalendar" className="text-sm font-bold text-brand hover:underline">
              Kalendář →
            </Link>
          </CardHeader>
          <CardContent className="space-y-5">
            {s.cranes.map((c) => {
              const used = c.approved_hours_today + c.pending_hours_today + c.blocked_hours_today;
              const pct = H ? Math.round((used / H) * 100) : 0;
              return (
                <div key={c.id}>
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-bold">
                      {c.name} {!c.active && <span className="text-muted">(neaktivní)</span>}
                    </span>
                    <span className="text-muted">
                      {used} / {H} h · {pct} % · týden {c.booked_hours_week} h
                    </span>
                  </div>
                  <div className="mt-1.5 flex h-3 bg-free-bg">
                    <span style={{ width: `${(c.approved_hours_today / H) * 100}%` }} className="bg-approved" title="Schváleno" />
                    <span style={{ width: `${(c.pending_hours_today / H) * 100}%` }} className="bg-pending" title="Čeká" />
                    <span style={{ width: `${(c.blocked_hours_today / H) * 100}%` }} className="bg-blocked" title="Blokováno" />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Čekající rezervace</CardTitle>
            <Link href="/admin/rezervace?stav=pending" className="text-sm font-bold text-brand hover:underline">
              Všechny →
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-line p-0">
            {!pendingList?.length && <p className="px-5 py-6 text-muted">Žádné rezervace nečekají na schválení.</p>}
            {(pendingList as (Reservation & { cranes: { name: string } | null })[] | null)?.map((r) => (
              <div key={r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <Link href={`/admin/rezervace/${r.id}`} className="min-w-0 hover:underline">
                  <p className="font-bold">
                    {r.cranes?.name} · {formatDate(r.date)} · {rangeLabel(timeToHour(r.start_time), timeToHour(r.end_time))}
                  </p>
                  <p className="truncate text-sm text-ink-soft">
                    {r.company_name} · {r.contact_person} · {r.reservation_number}
                  </p>
                </Link>
                <StatusActions id={r.id} status={r.status} compact />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
