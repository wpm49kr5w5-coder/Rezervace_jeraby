"use client";

import { Loader2, RotateCw, Send } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { resendEmailAction, sendEmailAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { EMAIL_TYPE_LABELS, type EmailType, type ReservationStatus } from "@/lib/constants";
import { formatDateTime } from "@/lib/time";
import type { EmailLog } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS: Record<EmailLog["status"], { label: string; cls: string }> = {
  sent: { label: "Odesláno", cls: "text-free" },
  failed: { label: "Chyba", cls: "text-brand" },
  pending: { label: "Odesílá se", cls: "text-pending" },
};

export function EmailLogTable({ logs, reservationId, status }: { logs: EmailLog[]; reservationId: string; status: ReservationStatus }) {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });

  const manual: EmailType | null =
    status === "approved" ? "customer_approved" : status === "rejected" ? "customer_rejected" : status === "cancelled" ? "customer_cancelled" : "customer_received";

  return (
    <div>
      {!logs.length && <p className="py-2 text-sm text-muted">Zatím nebyl odeslán žádný e-mail.</p>}
      <ul className="divide-y divide-line">
        {logs.map((l) => (
          <li key={l.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 text-sm">
              <p className="font-bold">{EMAIL_TYPE_LABELS[l.email_type]}</p>
              <p className="truncate text-muted">
                {l.recipient} · {formatDateTime(l.last_attempt_at ?? l.created_at)} · pokusů: {l.attempts}
              </p>
              <p className={cn("font-bold", STATUS[l.status].cls)}>
                {STATUS[l.status].label}
                {l.error_message && <span className="ml-1 font-normal break-words text-ink-soft">– {l.error_message}</span>}
              </p>
            </div>
            {(
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => resendEmailAction(l.id))}>
                {pending ? <Loader2 className="animate-spin" /> : <RotateCw />} Odeslat znovu
              </Button>
            )}
          </li>
        ))}
      </ul>
      {manual && (
        <Button size="sm" variant="ghost" className="mt-2" disabled={pending} onClick={() => run(() => sendEmailAction(reservationId, manual))}>
          <Send /> Odeslat e-mail „{EMAIL_TYPE_LABELS[manual]}“
        </Button>
      )}
    </div>
  );
}
