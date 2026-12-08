import { z } from "zod";
import { isIsoDate } from "./time";

export const PHONE_RE = /^\+?[0-9 ()/-]{9,20}$/;

const trimmed = (min: number, max: number, msg: string) =>
  z.string().trim().min(min, msg).max(max, `Maximálně ${max} znaků.`);

export const phoneSchema = z
  .string()
  .trim()
  .refine((v) => PHONE_RE.test(v) && v.replace(/\D/g, "").length >= 9, "Zadejte platné telefonní číslo (min. 9 číslic).");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "E-mail je příliš dlouhý.")
  .pipe(z.email("Zadejte platnou e-mailovou adresu."));

export const dateSchema = z.string().refine(isIsoDate, "Neplatné datum.");
export const hourSchema = z.coerce.number().int("Čas musí být v celých hodinách.").min(0).max(24);

const rangeRefine = <T extends { start_hour: number; end_hour: number }>(v: T) => v.start_hour < v.end_hour;
const rangeMsg = { message: "Čas do musí být později než čas od.", path: ["end_hour"] };

/** Veřejný rezervační formulář */
export const publicReservationSchema = z
  .object({
    crane_id: z.coerce.number().int().positive("Vyberte jeřáb."),
    date: dateSchema,
    start_hour: hourSchema,
    end_hour: hourSchema,
    company_id: z.uuid().nullable().optional(),
    company_name: z.string().trim().max(200).optional().default(""),
    contact_person: trimmed(2, 200, "Zadejte jméno kontaktní osoby."),
    phone: phoneSchema,
    email: emailSchema,
    note: z.string().trim().max(2000, "Poznámka je příliš dlouhá.").optional().default(""),
    consent: z.literal(true, { error: "Pro odeslání je nutný souhlas se zpracováním údajů." }),
    idempotency_key: z.uuid(),
    form_token: z.string().min(10).max(200),
    website: z.string().max(0).optional().default(""), // honeypot
  })
  .refine(rangeRefine, rangeMsg)
  .refine((v) => !!v.company_id || v.company_name.length >= 2, {
    message: "Vyberte firmu nebo zadejte název nové firmy.",
    path: ["company_name"],
  });
export type PublicReservationInput = z.input<typeof publicReservationSchema>;

/** Administrátorské vytvoření / úprava rezervace */
export const adminReservationSchema = z
  .object({
    crane_id: z.coerce.number().int().positive("Vyberte jeřáb."),
    date: dateSchema,
    start_hour: hourSchema,
    end_hour: hourSchema,
    company_id: z.union([z.uuid(), z.literal("")]).optional().transform((v) => v || null),
    company_name: z.string().trim().max(200).optional().default(""),
    contact_person: trimmed(2, 200, "Zadejte jméno kontaktní osoby."),
    phone: phoneSchema,
    email: emailSchema,
    customer_note: z.string().trim().max(2000).optional().default(""),
    admin_note: z.string().trim().max(5000).optional(), // při úpravě undefined = beze změny
    status: z.enum(["pending", "approved"]).optional().default("approved"),
    notify_customer: z.coerce.boolean().optional().default(false),
  })
  .refine(rangeRefine, rangeMsg);

export const companySchema = z.object({
  name: trimmed(2, 200, "Zadejte název firmy."),
  contact_person: z.string().trim().max(200).optional().default(""),
  phone: z
    .string()
    .trim()
    .max(40)
    .optional()
    .default("")
    .refine((v) => v === "" || (PHONE_RE.test(v) && v.replace(/\D/g, "").length >= 9), "Neplatné telefonní číslo."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .optional()
    .default("")
    .refine((v) => v === "" || z.email().safeParse(v).success, "Neplatný e-mail."),
  note: z.string().trim().max(2000).optional().default(""),
});

export const blockSchema = z
  .object({
    crane_ids: z.array(z.coerce.number().int().positive()).min(1, "Vyberte alespoň jeden jeřáb."),
    date_from: dateSchema,
    date_to: dateSchema,
    start_hour: hourSchema,
    end_hour: hourSchema,
    reason: z.string().trim().max(500).optional().default(""),
    block_type: z.enum(["manual", "full_day", "service", "unavailable"]),
  })
  .refine(rangeRefine, rangeMsg)
  .refine((v) => v.date_from <= v.date_to, { message: "Datum do musí být po datu od.", path: ["date_to"] });

export const settingsSchema = z
  .object({
    company_name: trimmed(1, 200, "Zadejte název společnosti."),
    contact_email: emailSchema,
    contact_phone: z.string().trim().min(3, "Zadejte telefon.").max(40),
    address: z.string().trim().max(500).optional().default(""),
    admin_email: z
      .string()
      .trim()
      .toLowerCase()
      .refine(
        (v) => v.split(",").every((p) => z.email().safeParse(p.trim()).success),
        "Zadejte platný e-mail (více adres oddělte čárkou).",
      ),
    open_hour: z.coerce.number().int().min(0).max(23),
    close_hour: z.coerce.number().int().min(1).max(24),
    max_days_ahead: z.coerce.number().int().min(1).max(1095),
    public_notice: z.string().trim().max(2000).optional().default(""),
  })
  .refine((v) => v.open_hour < v.close_hour, { message: "Konec provozu musí být po začátku.", path: ["close_hour"] });

/** První chybová hláška pro každé pole */
export function fieldErrors(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
