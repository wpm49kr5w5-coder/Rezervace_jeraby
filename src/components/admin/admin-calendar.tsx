"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteBlockAction } from "@/app/admin/actions";
import { ReservationCalendar, type SlotSelection } from "@/components/calendar/reservation-calendar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { formatDateLong, rangeLabel } from "@/lib/time";
import type { CalendarItem, Crane } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BlockForm } from "./block-form";
import { ReservationForm } from "./reservation-form";

export function AdminCalendar({ cranes, openHour, closeHour }: { cranes: Crane[]; openHour: number; closeHour: number }) {
  const router = useRouter();
  const [selection, setSelection] = useState<SlotSelection | null>(null);
  const [dialog, setDialog] = useState<"create" | "block" | null>(null);
  const [block, setBlock] = useState<CalendarItem | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [pending, start] = useTransition();
  const crane = cranes.find((c) => c.id === selection?.crane_id);

  const finish = () => {
    setDialog(null);
    setSelection(null);
    setRefresh((x) => x + 1);
    router.refresh();
  };

  return (
    <>
      <ReservationCalendar
        mode="admin"
        cranes={cranes}
        openHour={openHour}
        closeHour={closeHour}
        selection={selection}
        onSelectionChange={setSelection}
        refreshKey={refresh}
        onItemClick={(it) => {
          if (it.kind === "blocked") setBlock(it);
          else if (it.id) router.push(`/admin/rezervace/${it.id}`);
        }}
      />

      {selection && (
        <div className="sticky bottom-0 z-30 mt-4 flex flex-col gap-3 border-t-4 border-ink bg-white p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between">
          <p className="font-bold">
            {crane?.name} · <span className="first-letter:uppercase">{formatDateLong(selection.date)}</span> ·{" "}
            {rangeLabel(selection.start_hour, selection.end_hour)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDialog("create")}>Vytvořit rezervaci</Button>
            <Button variant="dark" onClick={() => setDialog("block")}>Blokovat</Button>
            <Button variant="ghost" onClick={() => setSelection(null)}>Zrušit výběr</Button>
          </div>
        </div>
      )}

      <Dialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)}>
        {dialog && selection && (
          <DialogContent
            title={dialog === "create" ? "Nová rezervace" : "Blokovat termín"}
            className={cn("sm:max-w-2xl")}
          >
            {dialog === "create" ? (
              <ReservationForm
                cranes={cranes}
                openHour={openHour}
                closeHour={closeHour}
                onDone={finish}
                initial={{
                  crane_id: selection.crane_id,
                  date: selection.date,
                  start_hour: selection.start_hour,
                  end_hour: selection.end_hour,
                  company_id: null,
                  company_name: "",
                  contact_person: "",
                  phone: "",
                  email: "",
                  customer_note: "",
                  admin_note: "",
                }}
              />
            ) : (
              <BlockForm
                cranes={cranes}
                openHour={openHour}
                closeHour={closeHour}
                onDone={finish}
                initial={{ crane_ids: [selection.crane_id], date: selection.date, start_hour: selection.start_hour, end_hour: selection.end_hour }}
              />
            )}
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!block} onOpenChange={(o) => !o && setBlock(null)}>
        {block && (
          <DialogContent title="Blokovaný termín" description={`${cranes.find((c) => c.id === block.crane_id)?.name} · ${formatDateLong(block.date)} · ${rangeLabel(block.start_hour, block.end_hour)}`}>
            <p className="mb-4">{block.title}</p>
            <div className="flex flex-wrap justify-end gap-2">
              {[false, true].map((group) =>
                group && !block.group_id ? null : (
                  <Button
                    key={String(group)}
                    variant={group ? "default" : "outline"}
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const r = await deleteBlockAction(block.id!, group);
                        if (r.ok) {
                          toast.success(r.message);
                          setBlock(null);
                          setRefresh((x) => x + 1);
                          router.refresh();
                        } else toast.error(r.error);
                      })
                    }
                  >
                    {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                    {group ? "Odblokovat celou skupinu (období)" : "Odblokovat tento den"}
                  </Button>
                ),
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
