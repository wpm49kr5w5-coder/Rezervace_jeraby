"use client";

import FullCalendar, {
  type CalendarRef,
  type DateClickInfo,
  type DateSelectInfo,
  type DayCellInfo,
  type EventClickInfo,
  type EventInput,
} from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/react/daygrid";
import interactionPlugin from "@fullcalendar/react/interaction";
import csLocale from "@fullcalendar/react/locales/cs";
import "@fullcalendar/react/skeleton.css";
import classicThemePlugin from "@fullcalendar/react/themes/classic";
import "@fullcalendar/react/themes/classic/palette.css";
import "@fullcalendar/react/themes/classic/theme.css";
import timeGridPlugin from "@fullcalendar/react/timegrid";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SLOT_COLORS, SLOT_LABELS } from "@/lib/constants";
import {
  addDays,
  addMonths,
  daySlots,
  endOfMonth,
  formatDate,
  formatDateLong,
  isRangeFree,
  monthName,
  pragueNow,
  rangeLabel,
  startOfMonth,
  startOfWeek,
} from "@/lib/time";
import type { CalendarItem, Crane } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DayGrid } from "./day-grid";
import { Legend } from "./legend";

export type CalendarView = "month" | "week" | "day";

export interface SlotSelection {
  crane_id: number;
  date: string;
  start_hour: number;
  end_hour: number;
}

interface Props {
  mode: "public" | "admin";
  cranes: Crane[];
  openHour: number;
  closeHour: number;
  maxDaysAhead?: number;
  selection?: SlotSelection | null;
  onSelectionChange?: (s: SlotSelection | null) => void;
  onItemClick?: (item: CalendarItem) => void;
  /** Zvýšením hodnoty se data znovu načtou (např. po uložení). */
  refreshKey?: number;
  /** Rodič dostane aktuálně načtené položky (např. pro kontrolu ve formuláři). */
  onItemsChange?: (items: CalendarItem[]) => void;
  initialDate?: string;
}

function fetchRange(view: CalendarView, anchor: string): { from: string; to: string } {
  if (view === "month") {
    const from = startOfWeek(startOfMonth(anchor));
    return { from, to: addDays(startOfWeek(endOfMonth(anchor)), 6) };
  }
  if (view === "week") {
    const from = startOfWeek(anchor);
    return { from, to: addDays(from, 6) };
  }
  return { from: anchor, to: anchor };
}

const FC_VIEW: Record<Exclude<CalendarView, "day">, string> = {
  month: "dayGridMonth",
  week: "timeGridWeek",
};

/** "2026-12-18T08:00:00Z" (FullCalendar v UTC = pražský místní čas) -> {date, hour} */
function splitFc(d: Date): { date: string; hour: number } {
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
}

export function ReservationCalendar({
  mode,
  cranes,
  openHour,
  closeHour,
  maxDaysAhead = 365,
  selection,
  onSelectionChange,
  onItemClick,
  refreshKey = 0,
  onItemsChange,
  initialDate,
}: Props) {
  const [now, setNow] = useState(() => pragueNow());
  const [view, setView] = useState<CalendarView>("week");
  const [craneFilter, setCraneFilter] = useState<number | "all">("all");
  const [anchor, setAnchor] = useState(initialDate ?? now.date);
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const fcRef = useRef<CalendarRef>(null);

  const isAdmin = mode === "admin";
  const lastBookable = addDays(now.date, maxDaysAhead);
  const visibleCranes = craneFilter === "all" ? cranes : cranes.filter((c) => c.id === craneFilter);
  const craneName = useCallback((id: number) => cranes.find((c) => c.id === id)?.name ?? `Jeřáb ${id}`, [cranes]);

  // mobil: výchozí denní pohled
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- jednorázová synchronizace s velikostí okna
    if (window.matchMedia("(max-width: 767px)").matches) setView("day");
  }, []);

  // hodiny pro určení minulých slotů
  useEffect(() => {
    const t = setInterval(() => setNow(pragueNow()), 60_000);
    return () => clearInterval(t);
  }, []);

  // načtení dat
  const range = fetchRange(view, anchor);
  useEffect(() => {
    const ctrl = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- indikace načítání externích dat
    setLoading(true);
    setError(null);
    const url = `${isAdmin ? "/api/admin/calendar" : "/api/availability"}?from=${range.from}&to=${range.to}`;
    fetch(url, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? "Chyba načítání");
        setItems(body.items);
        onItemsChange?.(body.items);
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => setLoading(false));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.from, range.to, isAdmin, refreshKey, tick]);

  // pravidelná aktualizace (každou minutu) – ostatní zákazníci mezitím rezervují
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  // synchronizace FullCalendar s pohledem a datem
  useEffect(() => {
    const api = fcRef.current?.getApi();
    if (!api || view === "day") return;
    if (api.view.type !== FC_VIEW[view]) api.changeView(FC_VIEW[view]);
    api.gotoDate(anchor);
  }, [view, anchor]);

  // výběr z formuláře přesune kalendář na dané datum (úprava stavu při změně props)
  const [prevSelDate, setPrevSelDate] = useState(selection?.date);
  if (selection?.date !== prevSelDate) {
    setPrevSelDate(selection?.date);
    if (selection) {
      const r = fetchRange(view, anchor);
      if (selection.date < r.from || selection.date > r.to) setAnchor(selection.date);
    }
  }

  const move = (dir: -1 | 1) => {
    if (view === "month") setAnchor(addMonths(anchor, dir));
    else if (view === "week") setAnchor(addDays(anchor, 7 * dir));
    else setAnchor(addDays(anchor, dir));
  };

  const title =
    view === "month"
      ? `${monthName(anchor)} ${anchor.slice(0, 4)}`
      : view === "week"
        ? `${formatDate(startOfWeek(anchor))} – ${formatDate(addDays(startOfWeek(anchor), 6))}`
        : formatDateLong(anchor);

  const canSelect = (craneId: number, date: string, start: number, end: number) =>
    (isAdmin || date <= lastBookable) &&
    start >= openHour &&
    end <= closeHour &&
    isRangeFree(items, craneId, date, start, end, isAdmin ? { date: "0000-00-00", hour: 0 } : now);

  /* ---------- Měsíční pohled ---------- */
  const renderDayCell = (arg: DayCellInfo) => {
    const date = arg.date.toISOString().slice(0, 10);
    const inRange = date >= range.from && date <= range.to;
    return (
      <div className="flex w-full flex-col gap-1 p-0.5">
        <span className="self-end text-xs font-bold sm:text-sm">{arg.dayNumberText}</span>
        {inRange && !arg.isOther && (
          <div className="flex flex-col gap-[3px]">
            {visibleCranes.map((c) => {
              const slots = daySlots(items, c.id, date, openHour, closeHour, isAdmin ? { date: "0000-00-00", hour: 0 } : now);
              const free = slots.filter((s) => s.kind === "free").length;
              return (
                <div key={c.id} className="flex items-center gap-1" title={`${c.name}: ${free} volných hodin`}>
                  {visibleCranes.length > 1 && (
                    <span className="hidden w-5 shrink-0 text-[10px] font-bold text-muted lg:inline">J{c.sort_order || c.id}</span>
                  )}
                  <div className="flex h-2 flex-1 gap-px overflow-hidden sm:h-2.5">
                    {slots.map((s) => (
                      <span key={s.hour} className="flex-1" style={{ background: SLOT_COLORS[s.kind].border, opacity: s.kind === "past" ? 0.35 : 1 }} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  /* ---------- Týdenní pohled – události ---------- */
  const events: EventInput[] = useMemo(
    () =>
      items
        .filter((it) => craneFilter === "all" || it.crane_id === craneFilter)
        .map((it, i) => {
          const c = SLOT_COLORS[it.kind];
          const label = isAdmin && it.title ? it.title : SLOT_LABELS[it.kind];
          return {
            id: `${it.kind}-${it.id ?? i}`,
            start: `${it.date}T${String(it.start_hour).padStart(2, "0")}:00:00`,
            end: it.end_hour === 24 ? `${addDays(it.date, 1)}T00:00:00` : `${it.date}T${String(it.end_hour).padStart(2, "0")}:00:00`,
            title: craneFilter === "all" ? `J${cranes.find((c) => c.id === it.crane_id)?.sort_order ?? it.crane_id} · ${label}` : label,
            color: c.border,
            contrastColor: "#fff",
            extendedProps: { item: it },
          };
        }),
    [items, craneFilter, isAdmin, cranes],
  );

  const onFcSelect = (info: DateSelectInfo) => {
    const api = fcRef.current?.getApi();
    api?.unselect();
    if (craneFilter === "all") return;
    const s = splitFc(info.start);
    const e = splitFc(info.end);
    const end = e.date !== s.date ? 24 : e.hour;
    if (canSelect(craneFilter, s.date, s.hour, end)) {
      onSelectionChange?.({ crane_id: craneFilter, date: s.date, start_hour: s.hour, end_hour: end });
    }
  };

  const selectionEvent: EventInput[] =
    selection && view === "week" && (craneFilter === "all" || craneFilter === selection.crane_id)
      ? [
          {
            id: "selection",
            start: `${selection.date}T${String(selection.start_hour).padStart(2, "0")}:00:00`,
            end:
              selection.end_hour === 24
                ? `${addDays(selection.date, 1)}T00:00:00`
                : `${selection.date}T${String(selection.end_hour).padStart(2, "0")}:00:00`,
            title: `Váš výběr · ${craneName(selection.crane_id)}`,
            color: "#111111",
            contrastColor: "#fff",
          },
        ]
      : [];

  return (
    <div className="w-full">
      {/* Ovládání */}
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setAnchor(now.date)}
            className="h-11 border-2 border-ink px-4 text-sm font-bold hover:bg-surface"
          >
            Dnes
          </button>
          <button type="button" onClick={() => move(-1)} className="grid size-11 place-items-center border-2 border-ink hover:bg-surface" aria-label="Předchozí">
            <ChevronLeft className="size-5" />
          </button>
          <button type="button" onClick={() => move(1)} className="grid size-11 place-items-center border-2 border-ink hover:bg-surface" aria-label="Další">
            <ChevronRight className="size-5" />
          </button>
          <label className="relative grid size-11 cursor-pointer place-items-center border-2 border-ink hover:bg-surface" title="Vybrat datum">
            <CalendarDays className="size-5" />
            <span className="sr-only">Vybrat datum</span>
            <input
              type="date"
              className="absolute inset-0 cursor-pointer opacity-0"
              value={anchor}
              min={isAdmin ? undefined : now.date}
              onChange={(e) => e.target.value && setAnchor(e.target.value)}
            />
          </label>
          <h2 className="ml-1 text-lg font-bold first-letter:uppercase sm:text-xl">{title}</h2>
          {loading ? (
            <Loader2 className="size-4 animate-spin text-muted" aria-label="Načítání" />
          ) : (
            <button type="button" onClick={() => setTick((x) => x + 1)} className="p-1 text-muted hover:text-ink" aria-label="Obnovit">
              <RefreshCw className="size-4" />
            </button>
          )}
        </div>
        <div className="flex border-2 border-ink" role="tablist" aria-label="Zobrazení">
          {(["month", "week", "day"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn("h-10 flex-1 px-4 text-sm font-bold lg:flex-none", view === v ? "bg-ink text-white" : "hover:bg-surface")}
            >
              {v === "month" ? "Měsíc" : v === "week" ? "Týden" : "Den"}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Jeřáb">
        <button
          type="button"
          role="radio"
          aria-checked={craneFilter === "all"}
          onClick={() => setCraneFilter("all")}
          className={cn(
            "h-10 border-2 px-4 text-sm font-bold",
            craneFilter === "all" ? "border-brand bg-brand text-white" : "border-line hover:border-ink",
          )}
        >
          Všechny jeřáby
        </button>
        {cranes.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={craneFilter === c.id}
            onClick={() => setCraneFilter(c.id)}
            className={cn(
              "h-10 border-2 px-4 text-sm font-bold",
              craneFilter === c.id ? "border-brand bg-brand text-white" : "border-line hover:border-ink",
            )}
          >
            {c.name}
          </button>
        ))}
      </div>

      <Legend className="mb-3" />

      {error && (
        <div className="mb-3 border-l-4 border-brand bg-approved-bg px-4 py-3 text-sm font-medium" role="alert">
          {error}
        </div>
      )}

      {view === "day" ? (
        <DayGrid
          date={anchor}
          cranes={visibleCranes}
          items={items}
          openHour={openHour}
          closeHour={closeHour}
          now={isAdmin ? { date: "0000-00-00", hour: 0 } : now}
          bookable={isAdmin || anchor <= lastBookable}
          isAdmin={isAdmin}
          selection={selection ?? null}
          onSelectionChange={(s) => onSelectionChange?.(s)}
          canSelect={canSelect}
          onItemClick={onItemClick}
        />
      ) : (
        <div className="fc-brand overflow-x-auto">
          {view === "week" && craneFilter === "all" && (
            <p className="mb-2 text-sm text-muted">
              Pro výběr času v týdenním pohledu zvolte konkrétní jeřáb, nebo přepněte na denní pohled.
            </p>
          )}
          <div className={cn(view === "week" && "min-w-[640px]")}>
            <FullCalendar
              ref={fcRef}
              plugins={[classicThemePlugin, dayGridPlugin, timeGridPlugin, interactionPlugin]}
              initialView={FC_VIEW[view]}
              initialDate={anchor}
              locale={csLocale}
              timeZone="UTC"
              firstDay={1}
              headerToolbar={false}
              height="auto"
              allDaySlot={false}
              slotMinTime={`${String(openHour).padStart(2, "0")}:00:00`}
              slotMaxTime={closeHour === 24 ? "24:00:00" : `${String(closeHour).padStart(2, "0")}:00:00`}
              slotDuration="01:00:00"
              snapDuration="01:00:00"
              slotHeaderFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
              eventTimeFormat={{ hour: "2-digit", minute: "2-digit", hour12: false }}
              dayHeaderFormat={view === "week" ? { weekday: "short", day: "numeric", month: "numeric" } : { weekday: "short" }}
              fixedWeekCount={false}
              nowIndicator={false}
              selectable={craneFilter !== "all" && view === "week"}
              selectMirror
              selectLongPressDelay={150}
              unselectAuto
              selectOverlap={false}
              selectAllow={(info) => {
                if (craneFilter === "all") return false;
                const s = splitFc(info.start);
                const e = splitFc(info.end);
                const end = e.date !== s.date ? 24 : e.hour;
                return canSelect(craneFilter, s.date, s.hour, end);
              }}
              select={onFcSelect}
              events={view === "week" ? [...events, ...selectionEvent] : []}
              eventClick={(arg: EventClickInfo) => {
                const it = arg.event.extendedProps.item as CalendarItem | undefined;
                if (it && onItemClick) onItemClick(it);
              }}
              eventClass={isAdmin ? "cursor-pointer font-bold" : "font-bold"}
              dayCellTopContent={view === "month" ? renderDayCell : undefined}
              dayCellClass="cursor-pointer hover:bg-[#fafafa]"
              dayCellTopClass="w-full self-stretch"
              dayCellTopInnerClass="w-full flex-1"
              dayLaneClass={(info) =>
                info.isPast && !isAdmin
                  ? "bg-[repeating-linear-gradient(-45deg,#fafafa,#fafafa_6px,#f0f0f0_6px,#f0f0f0_12px)]"
                  : craneFilter !== "all"
                    ? "bg-free-bg"
                    : ""
              }
              dateClick={(arg: DateClickInfo) => {
                if (view !== "month") return;
                setAnchor(arg.dateStr.slice(0, 10));
                setView("day");
              }}
            />
          </div>
        </div>
      )}

      {selection && (
        <p className="sr-only" aria-live="polite">
          Vybráno: {craneName(selection.crane_id)}, {formatDate(selection.date)}, {rangeLabel(selection.start_hour, selection.end_hour)}
        </p>
      )}
    </div>
  );
}
