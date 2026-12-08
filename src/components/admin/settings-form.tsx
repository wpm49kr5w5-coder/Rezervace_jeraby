"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveCraneAction, saveSettingsAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { hourLabel } from "@/lib/time";
import type { AppSettings, Crane } from "@/lib/types";

export function SettingsForm({ initial }: { initial: AppSettings }) {
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof AppSettings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV({ ...v, [k]: e.target.value });

  return (
    <form
      noValidate
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSettingsAction(v);
          if (r.ok) {
            setErrors({});
            toast.success(r.message);
          } else {
            setErrors(r.fields ?? {});
            toast.error(r.error);
          }
        });
      }}
    >
      <Field label="Název společnosti (zobrazuje se na webu a v e-mailech)" htmlFor="s-name" required error={errors.company_name} className="sm:col-span-2">
        <Input id="s-name" value={v.company_name} onChange={set("company_name")} />
      </Field>
      <Field label="Kontaktní e-mail (veřejný)" htmlFor="s-email" required error={errors.contact_email}>
        <Input id="s-email" type="email" value={v.contact_email} onChange={set("contact_email")} />
      </Field>
      <Field label="Telefon (veřejný)" htmlFor="s-phone" required error={errors.contact_phone}>
        <Input id="s-phone" value={v.contact_phone} onChange={set("contact_phone")} />
      </Field>
      <Field label="Adresa" htmlFor="s-addr" error={errors.address} className="sm:col-span-2">
        <Textarea id="s-addr" value={v.address} onChange={set("address")} className="min-h-16" />
      </Field>
      <Field
        label="E-mail administrátora (notifikace o nových rezervacích)"
        htmlFor="s-admin"
        required
        error={errors.admin_email}
        hint="Více adres oddělte čárkou. Tato adresa není veřejná."
        className="sm:col-span-2"
      >
        <Input id="s-admin" value={v.admin_email} onChange={set("admin_email")} />
      </Field>
      <Field label="Provoz od" htmlFor="s-open" error={errors.open_hour}>
        <Select id="s-open" value={v.open_hour} onChange={set("open_hour")}>
          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </Select>
      </Field>
      <Field label="Provoz do" htmlFor="s-close" error={errors.close_hour}>
        <Select id="s-close" value={v.close_hour} onChange={set("close_hour")}>
          {Array.from({ length: 24 }, (_, h) => h + 1).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
        </Select>
      </Field>
      <Field label="Rezervace nejdéle dopředu (dní)" htmlFor="s-days" error={errors.max_days_ahead}>
        <Input id="s-days" type="number" min={1} max={1095} value={v.max_days_ahead} onChange={set("max_days_ahead")} />
      </Field>
      <div />
      <Field label="Oznámení na webu (nepovinné)" htmlFor="s-notice" hint="Zobrazí se jako lišta na všech veřejných stránkách." className="sm:col-span-2">
        <Textarea id="s-notice" value={v.public_notice} onChange={set("public_notice")} className="min-h-16" />
      </Field>
      <p className="text-sm text-muted sm:col-span-2">
        Změna provozní doby se týká nových rezervací. Existující rezervace mimo novou provozní dobu zůstávají platné.
      </p>
      <div className="flex justify-end sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} Uložit nastavení
        </Button>
      </div>
    </form>
  );
}

export function CraneRow({ crane }: { crane: Crane }) {
  const [v, setV] = useState({ name: crane.name, description: crane.description, active: crane.active });
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3 py-4 sm:grid-cols-[180px_1fr_auto_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveCraneAction(crane.id, v);
          if (r.ok) toast.success(r.message);
          else toast.error(r.error);
        });
      }}
    >
      <Field label="Název" htmlFor={`cr-${crane.id}`}>
        <Input id={`cr-${crane.id}`} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={100} />
      </Field>
      <Field label="Popis (veřejný)" htmlFor={`crd-${crane.id}`}>
        <Input id={`crd-${crane.id}`} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} maxLength={1000} placeholder="např. nosnost, dosah" />
      </Field>
      <label className="flex h-11 items-center gap-2 text-sm font-bold">
        <input type="checkbox" className="size-5 accent-[#d60008]" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />
        Aktivní
      </label>
      <Button type="submit" variant="dark" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />} Uložit
      </Button>
    </form>
  );
}
