import { PageHeader } from "@/components/admin/page-header";
import { ReservationForm } from "@/components/admin/reservation-form";
import { createClient } from "@/lib/supabase/server";
import { isIsoDate, pragueNow } from "@/lib/time";
import type { Crane } from "@/lib/types";

export const metadata = { title: "Nová rezervace" };

export default async function NewReservationPage({ searchParams }: PageProps<"/admin/rezervace/nova">) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: cranes }, { data: s }] = await Promise.all([
    supabase.from("cranes").select("*").order("sort_order"),
    supabase.from("app_settings").select("open_hour, close_hour").eq("id", true).single(),
  ]);
  const open = s?.open_hour ?? 6;
  const close = s?.close_hour ?? 22;
  const date = typeof sp.datum === "string" && isIsoDate(sp.datum) ? sp.datum : pragueNow().date;
  const start = Math.min(Math.max(Number(sp.od) || open, open), close - 1);
  const end = Math.min(Math.max(Number(sp.do) || start + 1, start + 1), close);

  return (
    <>
      <PageHeader title="Nová rezervace" description="Ruční zadání rezervace (např. telefonická objednávka)." />
      <div className="max-w-3xl bg-white p-5 sm:p-6">
        <ReservationForm
          cranes={(cranes ?? []) as Crane[]}
          openHour={open}
          closeHour={close}
          initial={{
            crane_id: Number(sp.jerab) || (cranes?.[0]?.id ?? 1),
            date,
            start_hour: start,
            end_hour: end,
            company_id: null,
            company_name: "",
            contact_person: "",
            phone: "",
            email: "",
            customer_note: "",
            admin_note: "",
          }}
        />
      </div>
    </>
  );
}
