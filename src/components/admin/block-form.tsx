"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { blockSlotsAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { BLOCK_TYPE_LABELS, type BlockType } from "@/lib/constants";
import { hourLabel, hoursRange, pragueNow } from "@/lib/time";
import type { Crane } from "@/lib/types";

interface Props {
  cranes: Crane[];
  openHour: number;
  closeHour: number;
  initial?: { crane_ids?: number[]; date?: string; start_hour?: number; end_hour?: number };
  onDone?: () => void;
}

/** Blokace hodin / celého dne / období / servisní odstávky – pro každý jeřáb samostatně. */
export function BlockForm({ cranes, openHour, closeHour, initial, onDone }: Props) {
  const today = pragueNow().date;
  const [craneIds, setCraneIds] = useState<number[]>(initial?.crane_ids ?? []);
  const [from, setFrom] = useState(initial?.date ?? today);
  const [to, setTo] = useState(initial?.date ?? today);
  const [fullDay, setFullDay] = useState(initial?.start_hour === undefined);
  const [start, setStart] = useState(initial?.start_hour ?? openHour);
  const [end, setEnd] = useState(initial?.end_hour ?? closeHour);
  const [type, setType] = useState<BlockType>("manual");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startT] = useTransition();
  const hours = hoursRange(openHour, closeHour);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startT(async () => {
      const r = await blockSlotsAction({
        crane_ids: craneIds,
        date_from: from,
        date_to: to,
        start_hour: fullDay ? openHour : start,
        end_hour: fullDay ? closeHour : end,
        reason,
        block_type: fullDay && type === "manual" ? "full_day" : type,
      });
      if (r.ok) {
        toast.success(r.message);
        setErrors({});
        onDone?.();
      } else {
        setErrors(r.fields ?? {});
        toast.error(r.error, { duration: 8000 });
      }
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-bold">
          Jeřáby <span className="text-brand">*</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {cranes.map((c) => {
            const on = craneIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => setCraneIds(on ? craneIds.filter((x) => x !== c.id) : [...craneIds, c.id])}
                className={`h-10 border-2 px-4 text-sm font-bold ${on ? "border-ink bg-ink text-white" : "border-line hover:border-ink"}`}
              >
                {c.name}
              </button>
            );
          })}
          <button type="button" className="h-10 px-3 text-sm font-bold text-brand" onClick={() => setCraneIds(cranes.map((c) => c.id))}>
            Vybrat vše
          </button>
        </div>
        {errors.crane_ids && <p className="mt-1 text-sm text-brand">{errors.crane_ids}</p>}
      </fieldset>
      <Field label="Datum od" htmlFor="b-from" required>
        <Input id="b-from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value > to) setTo(e.target.value); }} />
      </Field>
      <Field label="Datum do" htmlFor="b-to" required error={errors.date_to} hint="Pro jeden den ponechte stejné datum.">
        <Input id="b-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
      </Field>
      <label className="flex items-center gap-3 text-sm font-bold sm:col-span-2">
        <input type="checkbox" className="size-5 accent-[#d60008]" checked={fullDay} onChange={(e) => setFullDay(e.target.checked)} />
        Celý den ({hourLabel(openHour)}–{hourLabel(closeHour)})
      </label>
      {!fullDay && (
        <>
          <Field label="Čas od" htmlFor="b-start">
            <Select id="b-start" value={start} onChange={(e) => { const s = Number(e.target.value); setStart(s); if (end <= s) setEnd(s + 1); }}>
              {hours.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </Select>
          </Field>
          <Field label="Čas do" htmlFor="b-end" error={errors.end_hour}>
            <Select id="b-end" value={end} onChange={(e) => setEnd(Number(e.target.value))}>
              {hours.map((h) => h + 1).filter((h) => h > start).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </Select>
          </Field>
        </>
      )}
      <Field label="Typ" htmlFor="b-type">
        <Select id="b-type" value={type} onChange={(e) => setType(e.target.value as BlockType)}>
          {(Object.keys(BLOCK_TYPE_LABELS) as BlockType[]).map((t) => <option key={t} value={t}>{BLOCK_TYPE_LABELS[t]}</option>)}
        </Select>
      </Field>
      <Field label="Důvod (interní)" htmlFor="b-reason">
        <Input id="b-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="např. Servis – výměna lana" />
      </Field>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" variant="dark" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Zablokovat termín
        </Button>
      </div>
    </form>
  );
}
