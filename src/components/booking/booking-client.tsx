"use client";

import { ArrowRight, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ReservationCalendar, type SlotSelection } from "@/components/calendar/reservation-calendar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { addDays, firstBookableDate, formatDate, formatDateLong, hourLabel, hoursRange, isRangeFree, pragueNow, rangeLabel } from "@/lib/time";
import type { CalendarItem, Crane } from "@/lib/types";
import { CompanyPicker, type CompanyValue } from "./company-picker";

interface Props {
  cranes: Crane[];
  openHour: number;
  closeHour: number;
  maxDaysAhead: number;
  formToken: string;
  initialCraneId?: number;
}

type Errors = Record<string, string>;

export function BookingClient({ cranes, openHour, closeHour, maxDaysAhead, formToken, initialCraneId }: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<SlotSelection | null>(null);
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [company, setCompany] = useState<CompanyValue>({ company_id: null, company_name: "", isNew: false });
  const [contact, setContact] = useState({ contact_person: "", phone: "", email: "", note: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const today = pragueNow().date;
  const firstDay = firstBookableDate(today);

  // ruční výběr ve formuláři bez kliknutí do kalendáře
  const [draft, setDraft] = useState<SlotSelection>({
    crane_id: initialCraneId ?? cranes[0]?.id ?? 1,
    date: firstDay,
    start_hour: openHour,
    end_hour: openHour + 1,
  });
  const sel = selection ?? draft;

  const changeSelection = (s: SlotSelection | null) => {
    setSelection(s);
    if (s) setDraft(s);
  };

  const updateSel = (patch: Partial<SlotSelection>) => {
    const next = { ...sel, ...patch };
    if (next.end_hour <= next.start_hour) next.end_hour = Math.min(next.start_hour + 1, closeHour);
    changeSelection(next);
    setErrors((e) => ({ ...e, end_hour: "", start_hour: "", date: "" }));
  };

  // orientační kontrola v prohlížeči; závazná kontrola proběhne na serveru v DB transakci
  const conflict = useMemo(
    () => !!selection && !isRangeFree(items, sel.crane_id, sel.date, sel.start_hour, sel.end_hour, pragueNow()),
    [items, sel, selection],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Errors = {};
    if (!selection) errs._slot = "Vyberte v kalendáři jeřáb, datum a čas.";
    if (!company.company_id && !company.isNew) errs.company_name = "Vyberte firmu ze seznamu nebo navrhněte novou.";
    if (contact.contact_person.trim().length < 2) errs.contact_person = "Zadejte jméno kontaktní osoby.";
    if (!/^\+?[0-9 ()/-]{9,20}$/.test(contact.phone.trim())) errs.phone = "Zadejte platné telefonní číslo.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.email.trim())) errs.email = "Zadejte platný e-mail.";
    if (!consent) errs.consent = "Pro odeslání je nutný souhlas.";
    setErrors(errs);
    if (Object.keys(errs).length) {
      toast.error("Zkontrolujte prosím vyplněné údaje.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...sel,
          company_id: company.company_id,
          company_name: company.company_name,
          ...contact,
          consent,
          idempotency_key: idempotencyKey,
          form_token: formToken,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        router.push(`/rezervace/odeslano?c=${encodeURIComponent(body.reservation_number)}`);
        return;
      }
      if (body.fields) setErrors(body.fields);
      if (res.status === 409) {
        setRefreshKey((k) => k + 1);
        setSelection(null);
      }
      toast.error(body.error ?? "Žádost se nepodařilo odeslat.");
    } catch {
      toast.error("Nepodařilo se spojit se serverem. Zkontrolujte připojení a zkuste to znovu.");
    }
    setSubmitting(false);
  };

  const hours = hoursRange(openHour, closeHour);
  const craneName = cranes.find((c) => c.id === sel.crane_id)?.name ?? "";

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px]">
      <section aria-label="Kalendář dostupnosti" className="min-w-0">
        <ReservationCalendar
          mode="public"
          cranes={cranes}
          openHour={openHour}
          closeHour={closeHour}
          maxDaysAhead={maxDaysAhead}
          selection={selection}
          onSelectionChange={changeSelection}
          refreshKey={refreshKey}
          onItemsChange={setItems}
        />
      </section>

      <section ref={formRef} id="formular" aria-label="Rezervační formulář" className="xl:sticky xl:top-24 xl:self-start">
        <form onSubmit={submit} noValidate className="border-t-4 border-brand bg-surface p-5 sm:p-6">
          <h2 className="text-2xl font-bold">Žádost o rezervaci</h2>
          <p className="mt-1 text-sm text-ink-soft">Pole označená * jsou povinná.</p>

          {selection ? (
            <div className="mt-4 bg-ink p-4 text-white">
              <p className="text-xs font-bold tracking-widest text-[#bdbdbd] uppercase">Vybraný termín</p>
              <p className="mt-1 text-lg font-bold">{craneName}</p>
              <p className="first-letter:uppercase">{formatDateLong(sel.date)}</p>
              <p className="text-2xl font-bold">
                {rangeLabel(sel.start_hour, sel.end_hour)}{" "}
                <span className="text-base font-normal text-[#bdbdbd]">({sel.end_hour - sel.start_hour} h)</span>
              </p>
            </div>
          ) : (
            <p className="mt-4 border-l-4 border-free bg-free-bg px-3 py-2 text-sm">
              Vyberte volný termín v kalendáři, nebo jej zadejte níže.
            </p>
          )}
          {errors._slot && <p className="mt-2 text-sm font-medium text-brand">{errors._slot}</p>}
          {conflict && (
            <p className="mt-2 border-l-4 border-brand bg-approved-bg px-3 py-2 text-sm font-medium" role="alert">
              Zvolený rozsah není celý volný. Upravte prosím čas.
            </p>
          )}

          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-2">
            <Field label="Jeřáb" htmlFor="crane" required className="sm:col-span-2">
              <Select id="crane" value={sel.crane_id} onChange={(e) => updateSel({ crane_id: Number(e.target.value) })}>
                {cranes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Datum rezervace" htmlFor="date" required error={errors.date} className="sm:col-span-2">
              <Input
                id="date"
                type="date"
                min={firstDay}
                max={addDays(today, maxDaysAhead)}
                value={sel.date}
                onChange={(e) => e.target.value && updateSel({ date: e.target.value })}
              />
            </Field>
            <Field label="Čas od" htmlFor="start" required error={errors.start_hour}>
              <Select id="start" value={sel.start_hour} onChange={(e) => updateSel({ start_hour: Number(e.target.value) })}>
                {hours.map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Čas do" htmlFor="end" required error={errors.end_hour}>
              <Select id="end" value={sel.end_hour} onChange={(e) => updateSel({ end_hour: Number(e.target.value) })}>
                {hours
                  .map((h) => h + 1)
                  .filter((h) => h > sel.start_hour)
                  .map((h) => (
                    <option key={h} value={h}>
                      {hourLabel(h)}
                    </option>
                  ))}
              </Select>
            </Field>

            <Field label="Firma" htmlFor="company" required error={errors.company_name || errors.company_id} className="sm:col-span-2">
              <CompanyPicker inputId="company" value={company} onChange={setCompany} error={errors.company_name} />
            </Field>
            <Field label="Jméno kontaktní osoby" htmlFor="contact_person" required error={errors.contact_person} className="sm:col-span-2">
              <Input
                id="contact_person"
                autoComplete="name"
                value={contact.contact_person}
                aria-invalid={!!errors.contact_person}
                onChange={(e) => setContact({ ...contact, contact_person: e.target.value })}
                maxLength={200}
              />
            </Field>
            <Field label="Telefon" htmlFor="phone" required error={errors.phone}>
              <Input
                id="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+420 777 123 456"
                value={contact.phone}
                aria-invalid={!!errors.phone}
                onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                maxLength={20}
              />
            </Field>
            <Field label="E-mail" htmlFor="email" required error={errors.email}>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={contact.email}
                aria-invalid={!!errors.email}
                onChange={(e) => setContact({ ...contact, email: e.target.value })}
                maxLength={254}
              />
            </Field>
            <Field label="Poznámka" htmlFor="note" error={errors.note} className="sm:col-span-2">
              <Textarea
                id="note"
                value={contact.note}
                maxLength={2000}
                placeholder="Např. místo stavby, typ práce…"
                onChange={(e) => setContact({ ...contact, note: e.target.value })}
              />
            </Field>
            {/* Honeypot – skryté pole proti robotům */}
            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label htmlFor="website">Web</label>
              <input
                id="website"
                tabIndex={-1}
                autoComplete="off"
                value={contact.website}
                onChange={(e) => setContact({ ...contact, website: e.target.value })}
              />
            </div>
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-[#d60008]"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            <span>
              Souhlasím se zpracováním uvedených údajů za účelem vyřízení rezervace.
              {errors.consent && <span className="block font-medium text-brand">{errors.consent}</span>}
            </span>
          </label>

          <p className="mt-5 border-l-4 border-pending bg-white px-3 py-2 text-sm">
            Odesláním vytvoříte <strong>žádost</strong>. Rezervace je platná až po schválení provozovatelem – potvrzení
            obdržíte e-mailem.
          </p>

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={submitting || !!conflict}>
            {submitting ? <Loader2 className="animate-spin" /> : null}
            {submitting ? "Odesílám…" : "Odeslat žádost o rezervaci"}
          </Button>
        </form>
      </section>

      {/* Mobilní lišta s výběrem */}
      {selection && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-ink bg-white p-3 shadow-[0_-4px_16px_rgba(0,0,0,.12)] xl:hidden">
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-bold">{craneName}</p>
            <p className="truncate">
              {formatDate(sel.date)} · {rangeLabel(sel.start_hour, sel.end_hour)}
            </p>
          </div>
          <button type="button" className="p-2 text-muted" aria-label="Zrušit výběr" onClick={() => setSelection(null)}>
            <X className="size-5" />
          </button>
          <Button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth" })}>
            Pokračovat <ArrowRight />
          </Button>
        </div>
      )}
    </div>
  );
}
