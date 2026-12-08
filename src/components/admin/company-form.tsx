"use client";

import { Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteCompanyAction, saveCompanyAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";

type V = { name: string; contact_person: string; phone: string; email: string; note: string };
const EMPTY: V = { name: "", contact_person: "", phone: "", email: "", note: "" };

export function CompanyForm({ id, initial, reservationCount = 0 }: { id?: string; initial?: V; reservationCount?: number }) {
  const router = useRouter();
  const [v, setV] = useState<V>(initial ?? EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await saveCompanyAction(id ?? null, v);
      if (!r.ok) {
        setErrors(r.fields ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(r.message);
      if (!id) {
        setV(EMPTY);
        router.refresh();
      }
    });
  };

  const remove = () => {
    const msg = reservationCount
      ? `Firma má ${reservationCount} rezervací. Rezervace zůstanou zachovány (s uloženým názvem firmy), jen ztratí vazbu na evidenci. Opravdu odstranit?`
      : "Opravdu odstranit firmu?";
    if (!window.confirm(msg)) return;
    start(async () => {
      const r = await deleteCompanyAction(id!);
      if (r && !r.ok) toast.error(r.error);
    });
  };

  const f = (k: keyof V) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value }) });

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="Název firmy" htmlFor={`c-name-${id ?? "new"}`} required error={errors.name} className="sm:col-span-2">
        <Input id={`c-name-${id ?? "new"}`} maxLength={200} {...f("name")} />
      </Field>
      <Field label="Kontaktní osoba" htmlFor={`c-person-${id ?? "new"}`} error={errors.contact_person}>
        <Input id={`c-person-${id ?? "new"}`} maxLength={200} {...f("contact_person")} />
      </Field>
      <Field label="Telefon" htmlFor={`c-phone-${id ?? "new"}`} error={errors.phone}>
        <Input id={`c-phone-${id ?? "new"}`} type="tel" maxLength={40} {...f("phone")} />
      </Field>
      <Field label="E-mail" htmlFor={`c-email-${id ?? "new"}`} error={errors.email} className="sm:col-span-2">
        <Input id={`c-email-${id ?? "new"}`} type="email" maxLength={254} {...f("email")} />
      </Field>
      <Field label="Poznámka" htmlFor={`c-note-${id ?? "new"}`} className="sm:col-span-2">
        <Textarea id={`c-note-${id ?? "new"}`} maxLength={2000} {...f("note")} />
      </Field>
      <div className="flex justify-between gap-2 sm:col-span-2">
        {id ? (
          <Button type="button" variant="ghost" className="text-brand" onClick={remove} disabled={pending}>
            <Trash2 /> Odstranit firmu
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />} {id ? "Uložit" : "Přidat firmu"}
        </Button>
      </div>
    </form>
  );
}
