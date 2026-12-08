"use client";

import { Ban, Check, Loader2, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setReservationStatusAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import type { ReservationStatus } from "@/lib/constants";

type Target = "approved" | "rejected" | "cancelled";

const META: Record<Target, { title: string; button: string; variant: "success" | "dark" | "outline"; desc: string; placeholder: string }> = {
  approved: {
    title: "Schválit rezervaci",
    button: "Schválit",
    variant: "success",
    desc: "Zákazník obdrží potvrzovací e-mail. Termín zůstane obsazen.",
    placeholder: "Nepovinná zpráva pro zákazníka (např. kontakt na jeřábníka)…",
  },
  rejected: {
    title: "Zamítnout rezervaci",
    button: "Zamítnout",
    variant: "dark",
    desc: "Všechny hodiny rezervace budou ihned uvolněny. Zákazník obdrží informační e-mail.",
    placeholder: "Důvod zamítnutí (bude uveden v e-mailu zákazníkovi)…",
  },
  cancelled: {
    title: "Zrušit rezervaci",
    button: "Zrušit rezervaci",
    variant: "outline",
    desc: "Termín bude uvolněn. Zákazník obdrží informaci o zrušení.",
    placeholder: "Důvod zrušení (bude uveden v e-mailu zákazníkovi)…",
  },
};

export function StatusActions({ id, status, compact = false }: { id: string; status: ReservationStatus; compact?: boolean }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [message, setMessage] = useState("");
  const [notify, setNotify] = useState(true);
  const [pending, start] = useTransition();

  const allowed: Target[] = status === "pending" ? ["approved", "rejected", "cancelled"] : status === "approved" ? ["cancelled"] : [];
  if (!allowed.length) return null;

  const run = () => {
    if (!target) return;
    start(async () => {
      const r = await setReservationStatusAction(id, target, message, notify);
      if (r.ok) {
        toast.success(r.message);
        setTarget(null);
        setMessage("");
      } else toast.error(r.error);
    });
  };

  const icon = { approved: <Check />, rejected: <X />, cancelled: <Ban /> };
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {allowed.map((t) =>
          compact && t === "cancelled" && status === "pending" ? null : (
            <Button key={t} size="sm" variant={META[t].variant} onClick={() => setTarget(t)}>
              {icon[t]} {META[t].button}
            </Button>
          ),
        )}
      </div>
      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        {target && (
          <DialogContent
            title={target === "cancelled" && status === "approved" ? "Zrušit schválenou rezervaci" : META[target].title}
            description={
              target === "cancelled" && status === "approved"
                ? "Rezervace byla již schválena. Po zrušení se termín ihned uvolní pro další zájemce a zákazník obdrží e-mail o zrušení."
                : META[target].desc
            }
          >
            <Field label="Zpráva zákazníkovi" htmlFor="msg">
              <Textarea id="msg" value={message} onChange={(e) => setMessage(e.target.value)} placeholder={META[target].placeholder} maxLength={2000} />
            </Field>
            <label className="mt-4 flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-5 accent-[#d60008]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              Odeslat zákazníkovi e-mail
            </label>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setTarget(null)}>
                Zpět
              </Button>
              <Button variant={META[target].variant === "outline" ? "default" : META[target].variant} onClick={run} disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} {META[target].button}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
