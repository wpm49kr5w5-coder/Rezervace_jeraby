import Link from "next/link";
import { notFound } from "next/navigation";
import { CompanyForm } from "@/components/admin/company-form";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { formatDate, rangeLabel, timeToHour } from "@/lib/time";
import type { Company, Reservation } from "@/lib/types";

export const metadata = { title: "Detail firmy" };

export default async function CompanyDetailPage({ params }: PageProps<"/admin/firmy/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [{ data: c }, { data: res }] = await Promise.all([
    supabase.from("companies").select("*").eq("id", id).maybeSingle(),
    supabase.from("reservations").select("*, cranes(name)").eq("company_id", id).order("date", { ascending: false }).order("start_time").limit(500),
  ]);
  if (!c) notFound();
  const company = c as Company;
  const rows = (res ?? []) as (Reservation & { cranes: { name: string } | null })[];

  return (
    <>
      <PageHeader
        title={company.name}
        description={[company.contact_person, company.phone, company.email].filter(Boolean).join(" · ")}
        actions={<Link href="/admin/firmy" className="text-sm font-bold text-brand hover:underline">← Zpět na firmy</Link>}
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Card>
          <CardHeader>
            <CardTitle>Historie rezervací ({rows.length})</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-xs tracking-wide uppercase">
                <tr>
                  <th className="px-4 py-3">Datum</th>
                  <th className="px-4 py-3">Jeřáb</th>
                  <th className="px-4 py-3">Čas</th>
                  <th className="px-4 py-3">Kontakt</th>
                  <th className="px-4 py-3">Stav</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface">
                    <td className="px-4 py-3">
                      <Link href={`/admin/rezervace/${r.id}`} className="font-bold hover:text-brand">
                        {formatDate(r.date)}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{r.cranes?.name}</td>
                    <td className="px-4 py-3">{rangeLabel(timeToHour(r.start_time), timeToHour(r.end_time))}</td>
                    <td className="px-4 py-3">{r.contact_person}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      Firma zatím nemá žádné rezervace.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Údaje firmy</CardTitle>
          </CardHeader>
          <CardContent>
            <CompanyForm
              id={company.id}
              reservationCount={rows.length}
              initial={{
                name: company.name,
                contact_person: company.contact_person,
                phone: company.phone,
                email: company.email,
                note: company.note,
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
