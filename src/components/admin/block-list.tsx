"use client";

import { Trash2 } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { deleteBlockAction } from "@/app/admin/actions";
import { BLOCK_TYPE_LABELS } from "@/lib/constants";
import { formatDate, rangeLabel, timeToHour } from "@/lib/time";
import type { BlockedSlot, Crane } from "@/lib/types";

/** Seznam blokací seskupený podle operace (období = jedna skupina). */
export function BlockList({ blocks, cranes }: { blocks: BlockedSlot[]; cranes: Crane[] }) {
  const [pending, start] = useTransition();
  const groups = new Map<string, BlockedSlot[]>();
  for (const b of blocks) {
    const k = b.group_id ?? b.id;
    groups.set(k, [...(groups.get(k) ?? []), b]);
  }
  if (!groups.size) return <p className="px-5 py-6 text-muted">Žádné nadcházející blokace.</p>;
  return (
    <ul className="max-h-[520px] divide-y divide-line overflow-auto">
      {[...groups.values()].map((g) => {
        const first = g[0];
        const dates = [...new Set(g.map((b) => b.date))].sort();
        const craneNames = [...new Set(g.map((b) => cranes.find((c) => c.id === b.crane_id)?.name))].join(", ");
        return (
          <li key={first.group_id ?? first.id} className="flex items-start justify-between gap-3 px-5 py-3">
            <div className="text-sm">
              <p className="font-bold">
                {formatDate(dates[0])}
                {dates.length > 1 && ` – ${formatDate(dates[dates.length - 1])}`} ·{" "}
                {rangeLabel(timeToHour(first.start_time), timeToHour(first.end_time))}
              </p>
              <p className="text-ink-soft">
                {craneNames} · {BLOCK_TYPE_LABELS[first.block_type]}
                {first.reason && ` · ${first.reason}`}
              </p>
            </div>
            <button
              className="p-2 text-muted hover:text-brand disabled:opacity-50"
              aria-label="Odstranit blokaci"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const r = await deleteBlockAction(first.id, !!first.group_id);
                  if (r.ok) toast.success(r.message);
                  else toast.error(r.error);
                })
              }
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
