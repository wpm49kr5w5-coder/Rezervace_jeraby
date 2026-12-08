"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveAdminNoteAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";

export function AdminNote({ id, note }: { id: string; note: string }) {
  const [value, setValue] = useState(note);
  const [pending, start] = useTransition();
  return (
    <div>
      <Textarea value={value} onChange={(e) => setValue(e.target.value)} maxLength={5000} placeholder="Interní poznámka – zákazník ji nevidí" />
      <div className="mt-2 flex justify-end">
        <Button
          size="sm"
          variant="dark"
          disabled={pending || value === note}
          onClick={() =>
            start(async () => {
              const r = await saveAdminNoteAction(id, value);
              if (r.ok) toast.success(r.message);
              else toast.error(r.error);
            })
          }
        >
          {pending && <Loader2 className="animate-spin" />} Uložit poznámku
        </Button>
      </div>
    </div>
  );
}
