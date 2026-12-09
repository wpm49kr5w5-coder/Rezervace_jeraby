"use client";

import { Loader2, MessageCircle } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { testWhatsAppAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

export function WhatsAppTest({ configured }: { configured: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="text-sm">
      <p className="text-muted">
        {configured
          ? "Při schválení rezervace se odešle zpráva na WhatsApp (CallMeBot)."
          : "Není nastaveno – doplňte CALLMEBOT_PHONE a CALLMEBOT_APIKEY ve Vercelu."}
      </p>
      <Button
        className="mt-3"
        size="sm"
        variant="dark"
        disabled={!configured || pending}
        onClick={() =>
          start(async () => {
            const r = await testWhatsAppAction();
            if (r.ok) toast.success(r.message);
            else toast.error(r.error);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" /> : <MessageCircle />} Poslat zkušební zprávu
      </Button>
    </div>
  );
}
