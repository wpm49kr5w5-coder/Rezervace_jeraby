import Link from "next/link";
import { CompanyForm } from "@/components/admin/company-form";
import { CompanyRequests } from "@/components/admin/company-requests";
import { PageHeader } from "@/components/admin/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/server";
import type { Company, CompanyRequest } from "@/lib/types";

export const metadata = { title: "Firmy" };

export default async function CompaniesPage({ searchParams }: PageProps<"/admin/firmy">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const supabase = await createClient();
  let cq = supabase.from("companies").select("*, reservations(count)").order("name").limit(500);
  if (q) {
    // znaky se speciálním významem v PostgREST filtru odstraníme, zástupné znaky LIKE escapujeme
    const like = `%${q.replace(/[,()"\\:]/g, " ").replace(/[%_*]/g, (m) => `\\${m}`)}%`;
    cq = cq.or(`name.ilike.${like},contact_person.ilike.${like},email.ilike.${like},phone.ilike.${like}`);
  }
  const [{ data: companies, error }, { data: requests }] = await Promise.all([
    cq,
    supabase.from("company_requests").select("*, reservations(count)").eq("status", "pending").order("created_at"),
  ]);
  type Row = Company & { reservations: { count: number }[] };
  const rows = (companies ?? []) as Row[];
  const reqs = ((requests ?? []) as (CompanyRequest & { reservations: { count: number }[] })[]).map((r) => ({
    ...r,
    reservations: r.reservations?.[0]?.count ?? 0,
  }));

  return (
    <>
      <PageHeader title="Evidence firem" description={`Evidováno firem: ${rows.length}${q ? " (filtrováno)" : ""}`} />

      <Card id="navrhy" className="mb-6 border-t-4 border-t-pending">
        <CardHeader>
          <CardTitle>Návrhy nových firem ke schválení ({reqs.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <CompanyRequests requests={reqs} />
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <Card>
          <CardHeader>
            <form className="flex w-full gap-2" method="get">
              <Input name="q" defaultValue={q} placeholder="Hledat název, kontakt, e-mail, telefon…" aria-label="Hledat firmy" />
              <Button type="submit" variant="dark">
                Hledat
              </Button>
              {q && (
                <Button asChild variant="ghost">
                  <Link href="/admin/firmy">Zrušit</Link>
                </Button>
              )}
            </form>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {error && <p className="p-4 text-brand">{error.message}</p>}
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-xs tracking-wide uppercase">
                <tr>
                  <th className="px-4 py-3">Název</th>
                  <th className="px-4 py-3">Kontaktní osoba</th>
                  <th className="hidden px-4 py-3 md:table-cell">Telefon</th>
                  <th className="hidden px-4 py-3 lg:table-cell">E-mail</th>
                  <th className="px-4 py-3 text-right">Rezervací</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-surface">
                    <td className="px-4 py-3">
                      <Link href={`/admin/firmy/${c.id}`} className="font-bold hover:text-brand">
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{c.contact_person}</td>
                    <td className="hidden px-4 py-3 md:table-cell">{c.phone}</td>
                    <td className="hidden px-4 py-3 break-all lg:table-cell">{c.email}</td>
                    <td className="px-4 py-3 text-right">{c.reservations?.[0]?.count ?? 0}</td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      Žádné firmy.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Přidat firmu</CardTitle>
          </CardHeader>
          <CardContent>
            <CompanyForm />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
