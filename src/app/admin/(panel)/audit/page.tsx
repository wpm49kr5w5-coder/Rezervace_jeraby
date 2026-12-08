import { PageHeader } from "@/components/admin/page-header";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/time";
import type { AuditEntry } from "@/lib/types";

export const metadata = { title: "Audit" };

const ENTITY: Record<string, string> = {
  reservations: "Rezervace",
  companies: "Firma",
  company_requests: "Návrh firmy",
  blocked_slots: "Blokace",
  app_settings: "Nastavení",
  admin_users: "Administrátor",
  cranes: "Jeřáb",
};
const ACTION: Record<string, string> = { insert: "vytvořeno", update: "změněno", delete: "smazáno" };

function summary(a: AuditEntry): string {
  const d = (a.new_data ?? a.old_data ?? {}) as Record<string, unknown>;
  if (a.entity === "reservations") {
    const st = a.old_data?.status !== a.new_data?.status && a.new_data ? ` · stav ${a.old_data?.status ?? "–"} → ${a.new_data.status}` : "";
    return `${d.reservation_number ?? ""} · ${d.date ?? ""}${st}`;
  }
  if (a.entity === "blocked_slots") return `jeřáb ${d.crane_id} · ${d.date} ${String(d.start_time).slice(0, 5)}–${String(d.end_time).slice(0, 5)}`;
  return String(d.name ?? d.email ?? d.company_name ?? "");
}

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const sp = await searchParams;
  const entity = typeof sp.entita === "string" && sp.entita in ENTITY ? sp.entita : "";
  const supabase = await createClient();
  let q = supabase.from("audit_log").select("*").order("id", { ascending: false }).limit(200);
  if (entity) q = q.eq("entity", entity);
  const { data } = await q;
  const rows = (data ?? []) as AuditEntry[];
  return (
    <>
      <PageHeader title="Audit operací" description="Posledních 200 změn v systému (kdo, co a kdy změnil)." />
      <form className="mb-4 flex gap-2" method="get">
        <select name="entita" defaultValue={entity} className="h-11 border border-[#c9c9c9] bg-white px-3">
          <option value="">Vše</option>
          {Object.entries(ENTITY).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button className="h-11 bg-ink px-4 font-bold text-white">Filtrovat</button>
      </form>
      <div className="overflow-x-auto bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-ink text-xs tracking-wide text-white uppercase">
            <tr>
              <th className="px-3 py-3">Čas</th>
              <th className="px-3 py-3">Kdo</th>
              <th className="px-3 py-3">Objekt</th>
              <th className="px-3 py-3">Akce</th>
              <th className="px-3 py-3">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(a.created_at)}</td>
                <td className="px-3 py-2">{a.actor_email ?? (a.actor_id ? "administrátor" : "veřejnost / systém")}</td>
                <td className="px-3 py-2">{ENTITY[a.entity] ?? a.entity}</td>
                <td className="px-3 py-2">{ACTION[a.action] ?? a.action}</td>
                <td className="px-3 py-2 text-ink-soft">{summary(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
