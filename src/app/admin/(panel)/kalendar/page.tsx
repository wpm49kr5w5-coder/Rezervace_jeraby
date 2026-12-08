import { AdminCalendar } from "@/components/admin/admin-calendar";
import { BlockForm } from "@/components/admin/block-form";
import { BlockList } from "@/components/admin/block-list";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { pragueNow } from "@/lib/time";
import type { BlockedSlot, Crane } from "@/lib/types";

export const metadata = { title: "Kalendář" };

export default async function AdminCalendarPage() {
  const supabase = await createClient();
  const [{ data: cranes }, { data: s }, { data: blocks }] = await Promise.all([
    supabase.from("cranes").select("*").order("sort_order"),
    supabase.from("app_settings").select("open_hour, close_hour").eq("id", true).single(),
    supabase.from("blocked_slots").select("*").gte("date", pragueNow().date).order("date").order("start_time").limit(500),
  ]);
  const open = s?.open_hour ?? 6;
  const close = s?.close_hour ?? 22;
  const list = (cranes ?? []) as Crane[];
  return (
    <>
      <PageHeader
        title="Správa kalendáře"
        description="Kliknutím na volné hodiny vytvoříte rezervaci nebo blokaci. Kliknutím na rezervaci otevřete detail."
      />
      <div className="bg-white p-4 sm:p-5">
        <AdminCalendar cranes={list} openHour={open} closeHour={close} />
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Blokace / servisní odstávka / období nedostupnosti</CardTitle>
          </CardHeader>
          <CardContent>
            <BlockForm cranes={list} openHour={open} closeHour={close} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Nadcházející blokace</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <BlockList blocks={(blocks ?? []) as BlockedSlot[]} cranes={list} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
