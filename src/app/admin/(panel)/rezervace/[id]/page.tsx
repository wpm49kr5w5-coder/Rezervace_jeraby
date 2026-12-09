import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminNote } from "@/components/admin/admin-note";
import { EmailLogTable } from "@/components/admin/email-log-table";
import { PageHeader } from "@/components/admin/page-header";
import { ReservationForm } from "@/components/admin/reservation-form";
import { StatusActions } from "@/components/admin/status-actions";
import { WhatsAppSendButton } from "@/components/admin/whatsapp-send";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { STATUS_LABELS, type ReservationStatus } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";
import { formatDateLong, formatDateTime, rangeLabel, timeToHour } from "@/lib/time";
import type { AuditEntry, Crane, EmailLog, Reservation } from "@/lib/types";

export const metadata = { title: "Detail rezervace" };
export const maxDuration = 60;

export default async function ReservationDetailPage({ params }: PageProps<"/admin/rezervace/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: r }, { data: cranes }, { data: logs }, { data: audit }, { data: s }] = await Promise.all([
    supabase.from("reservations").select("*").eq("id", id).maybeSingle(),
    supabase.from("cranes").select("*").order("sort_order"),
    supabase.from("email_logs").select("*").eq("reservation_id", id).order("created_at", { ascending: false }),
    supabase.from("audit_log").select("*").eq("entity", "reservations").eq("entity_id", id).order("id", { ascending: false }).limit(50),
    supabase.from("app_settings").select("open_hour, close_hour").eq("id", true).single(),
  ]);
  if (!r) notFound();
  const res = r as Reservation;
  const crane = (cranes as Crane[]).find((c) => c.id === res.crane_id);
  const sh = timeToHour(res.start_time);
  const eh = timeToHour(res.end_time);

  const info: [string, React.ReactNode][] = [
    ["Číslo rezervace", <span key="n" className="font-mono">{res.reservation_number}</span>],
    ["Jeřáb", crane?.name],
    ["Datum", <span key="d" className="first-letter:uppercase">{formatDateLong(res.date)}</span>],
    ["Čas", `${rangeLabel(sh, eh)} (${eh - sh} h)`],
    [
      "Firma",
      res.company_id ? (
        <Link key="c" href={`/admin/firmy/${res.company_id}`} className="text-brand hover:underline">
          {res.company_name}
        </Link>
      ) : (
        <span key="c">
          {res.company_name}{" "}
          {res.company_request_id && (
            <Link href="/admin/firmy#navrhy" className="text-sm font-bold text-pending hover:underline">
              (návrh nové firmy – čeká na schválení)
            </Link>
          )}
        </span>
      ),
    ],
    ["Kontaktní osoba", res.contact_person],
    ["Telefon", <a key="p" href={`tel:${res.phone.replace(/\s/g, "")}`} className="hover:underline">{res.phone}</a>],
    ["E-mail", <a key="e" href={`mailto:${res.email}`} className="break-all hover:underline">{res.email}</a>],
    ["Poznámka zákazníka", res.customer_note || "—"],
    ["Zpráva zákazníkovi", res.decision_message || "—"],
    ["Zdroj", res.source === "admin" ? "Zadáno administrátorem" : "Veřejný formulář"],
    ["Vytvořeno", formatDateTime(res.created_at)],
    ["Rozhodnuto", res.decided_at ? formatDateTime(res.decided_at) : "—"],
  ];

  return (
    <>
      <PageHeader
        title={`Rezervace ${res.reservation_number}`}
        description={`${crane?.name ?? ""} · ${formatDateLong(res.date)} · ${rangeLabel(sh, eh)}`}
        actions={<Link href="/admin/rezervace" className="text-sm font-bold text-brand hover:underline">← Zpět na seznam</Link>}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <CardTitle>Detail</CardTitle>
                <StatusBadge status={res.status} />
              </div>
              <StatusActions id={res.id} status={res.status} />
            </CardHeader>
            <CardContent>
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[200px_1fr]">
                {info.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-sm text-muted">{k}</dt>
                    <dd className="font-medium whitespace-pre-line">{v}</dd>
                  </div>
                ))}
              </dl>
              {res.status === "approved" && (
                <div className="mt-5 flex justify-end">
                  <WhatsAppSendButton id={res.id} />
                </div>
              )}
            </CardContent>
          </Card>

          {(res.status === "pending" || res.status === "approved") && (
            <Card>
              <CardHeader>
                <CardTitle>Upravit rezervaci</CardTitle>
              </CardHeader>
              <CardContent>
                <ReservationForm
                  reservationId={res.id}
                  cranes={cranes as Crane[]}
                  openHour={s?.open_hour ?? 6}
                  closeHour={s?.close_hour ?? 22}
                  initial={{
                    crane_id: res.crane_id,
                    date: res.date,
                    start_hour: sh,
                    end_hour: eh,
                    company_id: res.company_id,
                    company_name: res.company_name,
                    contact_person: res.contact_person,
                    phone: res.phone,
                    email: res.email,
                    customer_note: res.customer_note,
                    admin_note: res.admin_note,
                  }}
                />
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Interní poznámka</CardTitle>
            </CardHeader>
            <CardContent>
              <AdminNote id={res.id} note={res.admin_note} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>E-maily</CardTitle>
            </CardHeader>
            <CardContent>
              <EmailLogTable logs={(logs ?? []) as EmailLog[]} reservationId={res.id} status={res.status} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Historie změn</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-3 text-sm">
                {((audit ?? []) as AuditEntry[]).map((a) => {
                  const os = a.old_data?.status as ReservationStatus | undefined;
                  const ns = a.new_data?.status as ReservationStatus | undefined;
                  return (
                    <li key={a.id} className="border-l-2 border-line pl-3">
                      <p className="font-bold">
                        {a.action === "insert" ? "Vytvořeno" : a.action === "update" ? (os !== ns && ns ? `Stav: ${STATUS_LABELS[os!]} → ${STATUS_LABELS[ns]}` : "Upraveno") : "Smazáno"}
                      </p>
                      <p className="text-muted">
                        {formatDateTime(a.created_at)} · {a.actor_email ?? (a.actor_id ? "administrátor" : "veřejný formulář / systém")}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
