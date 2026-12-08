"use client";

import { Check, Loader2, X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { approveCompanyRequestAction, rejectCompanyRequestAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/time";
import type { CompanyRequest } from "@/lib/types";

function RequestRow({ r }: { r: CompanyRequest & { reservations: number } }) {
  const [name, setName] = useState(r.name);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
    });
  return (
    <li className="grid gap-3 px-5 py-4 lg:grid-cols-[1fr_auto] lg:items-center">
      <div className="min-w-0 space-y-1 text-sm">
        <Input value={name} onChange={(e) => setName(e.target.value)} aria-label="Název firmy" className="font-bold" />
        <p className="text-ink-soft">
          {[r.contact_person, r.phone, r.email].filter(Boolean).join(" · ")} · navrženo {formatDateTime(r.created_at)} ·
          rezervací: {r.reservations}
        </p>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant="success" disabled={pending} onClick={() => run(() => approveCompanyRequestAction(r.id, name))}>
          {pending ? <Loader2 className="animate-spin" /> : <Check />} Schválit
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => rejectCompanyRequestAction(r.id))}>
          <X /> Zamítnout
        </Button>
      </div>
    </li>
  );
}

export function CompanyRequests({ requests }: { requests: (CompanyRequest & { reservations: number })[] }) {
  if (!requests.length) return <p className="px-5 py-6 text-muted">Žádné návrhy nečekají na schválení.</p>;
  return (
    <ul className="divide-y divide-line">
      {requests.map((r) => (
        <RequestRow key={r.id} r={r} />
      ))}
    </ul>
  );
}
