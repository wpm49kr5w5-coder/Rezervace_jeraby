"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createReservationAction, updateReservationAction } from "@/app/admin/actions";
import { CompanyPicker, type CompanyValue } from "@/components/booking/company-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { hourLabel, hoursRange } from "@/lib/time";
import type { Crane } from "@/lib/types";

export interface ReservationFormValues {
  crane_id: number;
  date: string;
  start_hour: number;
  end_hour: number;
  company_id: string | null;
  company_name: string;
  contact_person: string;
  phone: string;
  email: string;
  customer_note: string;
  admin_note: string;
}

interface Props {
  cranes: Crane[];
  /** Provozní doba – formulář administrátora ji neomezuje. */
  openHour?: number;
  closeHour?: number;
  initial: ReservationFormValues;
  reservationId?: string;
  onDone?: (id?: string) => void;
}

export function ReservationForm({ cranes, initial, reservationId, onDone }: Props) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [company, setCompany] = useState<CompanyValue>({
    company_id: initial.company_id,
    company_name: initial.company_name,
    isNew: !initial.company_id && !!initial.company_name,
  });
  const [status, setStatus] = useState<"approved" | "pending">("approved");
  const [notify, setNotify] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  // Administrátor může zadat libovolný čas (i mimo provozní dobu) a libovolný den, i zpětně.
  const hours = hoursRange(0, 24);
  const isEdit = !!reservationId;

  const set = <K extends keyof ReservationFormValues>(k: K, val: ReservationFormValues[K]) => setV((x) => ({ ...x, [k]: val }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...v,
      // při úpravě se interní poznámka edituje samostatně (nepřepisovat ji)
      admin_note: isEdit ? undefined : v.admin_note,
      company_id: company.company_id ?? "",
      company_name: company.company_name,
      status,
      notify_customer: notify,
    };
    start(async () => {
      const r = isEdit ? await updateReservationAction(reservationId, payload) : await createReservationAction(payload);
      if (!r.ok) {
        setErrors(r.fields ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(r.message);
      const newId = !isEdit && "data" in r ? r.data?.id : undefined;
      if (onDone) onDone(newId);
      else if (newId) router.push(`/admin/rezervace/${newId}`);
      else router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="Jeřáb" htmlFor="f-crane" required>
        <Select id="f-crane" value={v.crane_id} onChange={(e) => set("crane_id", Number(e.target.value))}>
          {cranes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {!c.active ? " (neaktivní)" : ""}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Datum" htmlFor="f-date" required error={errors.date}>
        <Input id="f-date" type="date" value={v.date} onChange={(e) => set("date", e.target.value)} />
      </Field>
      <Field label="Čas od" htmlFor="f-start" required>
        <Select
          id="f-start"
          value={v.start_hour}
          onChange={(e) => {
            const s = Number(e.target.value);
            setV((x) => ({ ...x, start_hour: s, end_hour: Math.max(x.end_hour, s + 1) }));
          }}
        >
          {hours.map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Čas do" htmlFor="f-end" required error={errors.end_hour}>
        <Select id="f-end" value={v.end_hour} onChange={(e) => set("end_hour", Number(e.target.value))}>
          {hours
            .map((h) => h + 1)
            .filter((h) => h > v.start_hour)
            .map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
              </option>
            ))}
        </Select>
      </Field>
      <Field label="Firma" htmlFor="f-company" required error={errors.company_name || errors.company_id} className="sm:col-span-2">
        <CompanyPicker
          inputId="f-company"
          value={company}
          onChange={setCompany}
          newLabel={isEdit ? "Název bez vazby na evidenci firem." : "Firma bude rovnou založena v evidenci."}
        />
      </Field>
      <Field label="Kontaktní osoba" htmlFor="f-person" required error={errors.contact_person}>
        <Input id="f-person" value={v.contact_person} onChange={(e) => set("contact_person", e.target.value)} />
      </Field>
      <Field label="Telefon" htmlFor="f-phone" required error={errors.phone}>
        <Input id="f-phone" type="tel" value={v.phone} onChange={(e) => set("phone", e.target.value)} />
      </Field>
      <Field label="E-mail" htmlFor="f-email" required error={errors.email} className="sm:col-span-2">
        <Input id="f-email" type="email" value={v.email} onChange={(e) => set("email", e.target.value)} />
      </Field>
      <Field label="Poznámka zákazníka" htmlFor="f-cnote" className="sm:col-span-2">
        <Textarea id="f-cnote" value={v.customer_note} onChange={(e) => set("customer_note", e.target.value)} maxLength={2000} />
      </Field>
      {!isEdit && (
        <Field label="Interní poznámka (zákazník ji nevidí)" htmlFor="f-anote" className="sm:col-span-2">
          <Textarea id="f-anote" value={v.admin_note} onChange={(e) => set("admin_note", e.target.value)} maxLength={5000} />
        </Field>
      )}
      {!isEdit && (
        <>
          <Field label="Stav" htmlFor="f-status">
            <Select id="f-status" value={status} onChange={(e) => setStatus(e.target.value as "approved" | "pending")}>
              <option value="approved">Schváleno</option>
              <option value="pending">Čeká na schválení</option>
            </Select>
          </Field>
          <label className="flex items-center gap-3 self-end pb-3 text-sm">
            <input type="checkbox" className="size-5 accent-[#d60008]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
            Odeslat zákazníkovi e-mail
          </label>
        </>
      )}
      {company.isNew && isEdit && (
        <p className="text-sm text-muted sm:col-span-2">Pro změnu firmy vyberte existující firmu z evidence.</p>
      )}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} {isEdit ? "Uložit změny" : "Vytvořit rezervaci"}
        </Button>
      </div>
    </form>
  );
}
