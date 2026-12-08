import { FileDown } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { billingCells, getBillingReport, isMonth, monthLabel, reservationsLabel } from "@/lib/billing";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addMonths, pragueNow } from "@/lib/time";

export const metadata = { title: "Vyúčtování" };

export default async function BillingPage({ searchParams }: PageProps<"/admin/vyuctovani">) {
  await requireAdmin();
  const sp = await searchParams;
  const today = pragueNow().date;
  const month = isMonth(sp.mesic) ? sp.mesic : today.slice(0, 7);
  const firma = typeof sp.firma === "string" && /^[0-9a-f-]{36}$/i.test(sp.firma) ? sp.firma : null;

  const supabase = await createClient();
  const [{ data: companies }, rep] = await Promise.all([
    supabase.from("companies").select("id, name").order("name"),
    getBillingReport(month, firma),
  ]);

  // posledních 12 měsíců + příští měsíc
  const months = Array.from({ length: 14 }, (_, i) => addMonths(`${today.slice(0, 7)}-01`, 1 - i).slice(0, 7));
  if (!months.includes(month)) months.push(month);
  const qs = new URLSearchParams({ mesic: month, ...(firma ? { firma } : {}) }).toString();
  const craneNames = [...new Map(rep.companies.flatMap((c) => c.byCrane).map((b) => [b.craneId, b.crane])).entries()].sort((a, b) => a[0] - b[0]);
  const sel = "h-11 border border-[#c9c9c9] bg-white px-3 text-[16px]";

  return (
    <>
      <PageHeader
        title="Vyúčtování"
        description="Měsíční výkaz schválených rezervací – podklad pro fakturaci. Hodiny podle firem a jeřábů."
        actions={
          <a href={`/api/admin/export?${qs}`} className="inline-flex h-11 items-center gap-2 bg-brand px-5 font-bold text-white hover:bg-brand-dark">
            <FileDown className="size-4" aria-hidden /> Stáhnout PDF
          </a>
        }
      />
      <form className="mb-6 flex flex-wrap items-end gap-3" method="get">
        <label className="text-sm font-bold">
          <span className="mb-1.5 block">Měsíc</span>
          <select name="mesic" defaultValue={month} className={sel}>
            {months.sort().reverse().map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          <span className="mb-1.5 block">Firma</span>
          <select name="firma" defaultValue={firma ?? ""} className={`${sel} max-w-[80vw]`}>
            <option value="">Všechny firmy</option>
            {(companies ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button className="h-11 bg-ink px-5 font-bold text-white">Zobrazit</button>
      </form>

      <section className="mb-8 bg-white">
        <h2 className="border-b border-line px-4 py-3 text-lg font-bold">
          Souhrn – {monthLabel(month)} · celkem {rep.totalHours} h
        </h2>
        {rep.companies.length === 0 ? (
          <p className="px-4 py-6 text-ink-soft">V tomto období nejsou žádné schválené rezervace.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-ink text-xs tracking-wide text-white uppercase">
                <tr>
                  <th className="px-3 py-3">Firma</th>
                  {craneNames.map(([id, n]) => (
                    <th key={id} className="px-3 py-3 text-right">{n}</th>
                  ))}
                  <th className="px-3 py-3 text-right">Celkem h</th>
                </tr>
              </thead>
              <tbody>
                {rep.companies.map((c) => (
                  <tr key={c.key} className="border-b border-line">
                    <td className="px-3 py-2.5 font-bold">{c.company}</td>
                    {craneNames.map(([id]) => (
                      <td key={id} className="px-3 py-2.5 text-right tabular-nums">{c.byCrane.find((b) => b.craneId === id)?.hours ?? "–"}</td>
                    ))}
                    <td className="px-3 py-2.5 text-right font-bold tabular-nums">{c.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {rep.companies.map((c) => (
        <section key={c.key} className="mb-6 bg-white">
          <h3 className="border-b border-line px-4 py-3 font-bold">
            {c.company} <span className="font-normal text-ink-soft">· {reservationsLabel(c.rows.length)} · {c.hours} h</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  <th className="px-3 py-2">Datum</th>
                  <th className="px-3 py-2">Jeřáb</th>
                  <th className="px-3 py-2">Čas</th>
                  <th className="px-3 py-2 text-right">Hodin</th>
                  <th className="px-3 py-2">Poznámka</th>
                </tr>
              </thead>
              <tbody>
                {c.rows.map((r) => {
                  const cells = billingCells(r);
                  return (
                    <tr key={r.id} className="border-b border-line align-top">
                      <td className="px-3 py-2 whitespace-nowrap">{cells.date}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.crane}</td>
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums">{cells.time}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.hours}</td>
                      <td className="px-3 py-2 break-words">{r.note || "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}
