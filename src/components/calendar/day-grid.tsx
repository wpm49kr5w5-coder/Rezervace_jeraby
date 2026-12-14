"use client";

import { useState } from "react";
import { SLOT_COLORS, SLOT_LABELS } from "@/lib/constants";

const SHORT_LABELS = { free: "Volno", pending: "Čeká", approved: "Obsazeno", blocked: "Blokováno", past: "—" } as const;
import { daySlots, hourLabel, rangeLabel } from "@/lib/time";
import type { CalendarItem, Crane } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { SlotSelection } from "./reservation-calendar";

interface Props {
  date: string;
  cranes: Crane[];
  items: CalendarItem[];
  openHour: number;
  closeHour: number;
  now: { date: string; hour: number };
  bookable: boolean;
  isAdmin: boolean;
  selection: SlotSelection | null;
  onSelectionChange: (s: SlotSelection | null) => void;
  canSelect: (craneId: number, date: string, start: number, end: number) => boolean;
  onItemClick?: (item: CalendarItem) => void;
}

/**
 * Denní přehled: řádky = hodiny, sloupce = jeřáby. Výběr rozsahu:
 * 1. klik = začátek (vybere 1 hodinu), 2. klik na pozdější hodinu stejného
 * jeřábu = konec. Obsazené hodiny uprostřed rozsahu výběr nepovolí.
 */
export function DayGrid({
  date,
  cranes,
  items,
  openHour,
  closeHour,
  now,
  bookable,
  isAdmin,
  selection,
  onSelectionChange,
  canSelect,
  onItemClick,
}: Props) {
  const [hint, setHint] = useState<string | null>(null);
  const columns = cranes.map((c) => ({ crane: c, slots: daySlots(items, c.id, date, openHour, closeHour, now) }));

  const clickFree = (craneId: number, hour: number) => {
    setHint(null);
    const sel = selection;
    if (sel && sel.crane_id === craneId && sel.date === date && hour >= sel.start_hour) {
      // opakovaný klik na jedinou vybranou hodinu = zrušení výběru
      if (hour === sel.start_hour && sel.end_hour === sel.start_hour + 1) {
        onSelectionChange(null);
        return;
      }
      // rozšíření / zkrácení výběru do zvolené hodiny
      if (canSelect(craneId, date, sel.start_hour, hour + 1)) {
        onSelectionChange({ ...sel, end_hour: hour + 1 });
        return;
      }
      setHint("V požadovaném rozsahu je obsazená nebo blokovaná hodina. Výběr začíná znovu od zvolené hodiny.");
    }
    if (canSelect(craneId, date, hour, hour + 1)) {
      onSelectionChange({ crane_id: craneId, date, start_hour: hour, end_hour: hour + 1 });
    }
  };

  if (!cranes.length) {
    return <p className="border border-line p-6 text-center text-muted">Žádný jeřáb není k dispozici.</p>;
  }

  return (
    <div>
      <p className="mb-2 text-sm text-muted">
        Klikněte na <strong className="text-free">volnou hodinu</strong> pro začátek rezervace, poté na poslední
        požadovanou hodinu. {!bookable && <strong className="text-brand">Tento den zatím nelze rezervovat.</strong>}
      </p>
      {hint && (
        <p className="mb-2 border-l-4 border-pending bg-pending-bg px-3 py-2 text-sm font-medium" role="status">
          {hint}
        </p>
      )}
      <div className="overflow-x-auto">
        <div
          className="grid min-w-full gap-px bg-line"
          style={{ gridTemplateColumns: `3.25rem repeat(${columns.length}, minmax(${columns.length > 2 ? "4.25rem" : "8rem"}, 1fr))` }}
        >
          <div className="sticky left-0 z-10 bg-surface" />
          {columns.map(({ crane }) => (
            <div key={crane.id} className="bg-surface px-2 py-2.5 text-center text-sm font-bold uppercase tracking-wide">
              {crane.name}
            </div>
          ))}
          {columns[0].slots.map((_, rowIdx) => {
            const hour = openHour + rowIdx;
            return (
              <div key={hour} className="contents">
                <div className="sticky left-0 z-10 flex items-start justify-end bg-white pt-1 pr-2 text-xs font-bold text-muted">
                  {hourLabel(hour)}
                </div>
                {columns.map(({ crane, slots }) => {
                  const s = slots[rowIdx];
                  const selected =
                    selection &&
                    selection.crane_id === crane.id &&
                    selection.date === date &&
                    hour >= selection.start_hour &&
                    hour < selection.end_hour;
                  const colors = SLOT_COLORS[s.kind];
                  const clickable = s.kind === "free" ? bookable : isAdmin && !!s.item && !!onItemClick;
                  const label =
                    selected
                      ? "Vybráno"
                      : s.item?.title
                        ? s.item.title
                        : columns.length > 2
                          ? SHORT_LABELS[s.kind]
                          : SLOT_LABELS[s.kind];
                  return (
                    <button
                      key={crane.id}
                      type="button"
                      disabled={!clickable}
                      onClick={() => {
                        if (s.kind === "free") clickFree(crane.id, hour);
                        else if (s.item && onItemClick) onItemClick(s.item);
                      }}
                      aria-pressed={selected || undefined}
                      aria-label={`${crane.name}, ${rangeLabel(hour, hour + 1)}: ${selected ? "Vybráno" : s.item?.title ? `${SLOT_LABELS[s.kind]} – ${s.item.title}` : SLOT_LABELS[s.kind]}`}
                      className={cn(
                        "flex min-h-12 items-center justify-center border-l-4 px-1.5 text-center text-xs font-bold leading-tight transition sm:text-sm",
                        clickable && "cursor-pointer hover:brightness-95",
                        !clickable && "cursor-default",
                      )}
                      style={
                        selected
                          ? { background: "#111111", borderLeftColor: "#d60008", color: "#ffffff" }
                          : { background: colors.bg, borderLeftColor: colors.border, color: colors.text }
                      }
                    >
                      <span className="line-clamp-2">{label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
