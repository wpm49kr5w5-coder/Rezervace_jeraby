"use client";

import { Loader2, MessageCircle } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { sendReservationWhatsAppAction, sendUpcomingWhatsAppAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

export function WhatsAppSendButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await sendReservationWhatsAppAction(id);
          if (r.ok) toast.success(r.message);
          else toast.error(r.error);
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <MessageCircle />} Poslat na WhatsApp
    </Button>
  );
}

export function WhatsAppBulkButton({ count }: { count: number }) {
  const [pending, start] = useTransition();
  return (
    <div className="mt-4 border-t border-line pt-4 text-sm">
      <p className="text-muted">
        Budoucí schválené rezervace: <strong className="text-ink">{count}</strong>. Odeslání trvá asi 3 s na zprávu.
      </p>
      <Button
        className="mt-3"
        size="sm"
        variant="outline"
        disabled={pending || count === 0}
        onClick={() => {
          if (!window.confirm(`Odeslat ${count} zpráv na WhatsApp?`)) return;
          start(async () => {
            const r = await sendUpcomingWhatsAppAction();
            if (r.ok) toast.success(r.message);
            else toast.error(r.error);
          });
        }}
      >
        {pending ? <Loader2 className="animate-spin" /> : <MessageCircle />} Poslat všechny budoucí schválené ({count})
      </Button>
    </div>
  );
}
