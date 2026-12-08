import { after, NextResponse, type NextRequest } from "next/server";
import { dbErrorCode, dbErrorMessage } from "@/lib/errors";
import { sendReservationEmail } from "@/lib/email/send";
import { clientIp, rateLimit, verifyFormToken } from "@/lib/request";
import { createServiceClient } from "@/lib/supabase/admin";
import { firstBookableDate, pragueNow } from "@/lib/time";
import { fieldErrors, publicReservationSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const CONFLICT_CODES = new Set(["SLOT_UNAVAILABLE", "SLOT_BLOCKED"]);

/**
 * Přijetí žádosti o rezervaci. Pořadí kontrol:
 * velikost → validace → honeypot → podepsaný token → rate limit →
 * atomické vytvoření v DB (dostupnost + constrainty v jedné transakci) → e-maily.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 20_000) return NextResponse.json({ error: "Požadavek je příliš velký." }, { status: 413 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Neplatný požadavek." }, { status: 400 });
  }

  // honeypot – boti vyplňují skrytá pole; tváříme se, že je vše v pořádku
  if (body && typeof body === "object" && "website" in body && (body as { website?: unknown }).website) {
    return NextResponse.json({ error: "Žádost se nepodařilo odeslat." }, { status: 400 });
  }

  const parsed = publicReservationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Zkontrolujte prosím vyplněné údaje.", fields: fieldErrors(parsed.error) },
      { status: 422 },
    );
  }
  const v = parsed.data;

  const token = verifyFormToken(v.form_token);
  if (token === "too_fast") {
    return NextResponse.json({ error: "Formulář byl odeslán příliš rychle. Zkuste to prosím znovu." }, { status: 429 });
  }
  if (token !== "ok") {
    return NextResponse.json(
      { error: "Platnost formuláře vypršela. Obnovte prosím stránku a odešlete žádost znovu." },
      { status: 400 },
    );
  }

  const ip = await clientIp();
  const [ipOk, emailOk] = await Promise.all([
    rateLimit(`reserve:ip:${ip}`, 8, 600),
    rateLimit(`reserve:email:${v.email}`, 15, 86_400),
  ]);
  if (!ipOk || !emailOk) {
    return NextResponse.json(
      { error: "Odeslali jste příliš mnoho žádostí. Zkuste to prosím později nebo nás kontaktujte telefonicky." },
      { status: 429 },
    );
  }

  // Rezervovat lze nejdříve na zítřek (minimálně 1 den předem)
  if (v.date < firstBookableDate(pragueNow().date)) {
    return NextResponse.json(
      { error: "Rezervovat lze nejdříve na zítřek – minimálně 1 den předem.", fields: { date: "Vyberte nejdříve zítřejší den." } },
      { status: 422 },
    );
  }

  const db = createServiceClient();
  const { data, error } = await db.rpc("public_create_reservation", {
    p_crane_id: v.crane_id,
    p_date: v.date,
    p_start_hour: v.start_hour,
    p_end_hour: v.end_hour,
    p_company_id: v.company_id ?? null,
    p_company_name: v.company_id ? null : v.company_name,
    p_contact_person: v.contact_person,
    p_phone: v.phone,
    p_email: v.email,
    p_customer_note: v.note,
    p_idempotency_key: v.idempotency_key,
  });

  if (error) {
    const code = dbErrorCode(error);
    if (!code) console.error("public_create_reservation", error);
    return NextResponse.json(
      { error: dbErrorMessage(error), code },
      { status: code && CONFLICT_CODES.has(code) ? 409 : code ? 422 : 500 },
    );
  }

  const result = data as { id: string; reservation_number: string; status: string; created: boolean };

  // E-maily až po potvrzení zápisu do DB; selhání e-mailu rezervaci neovlivní (je zalogováno)
  if (result.created) {
    after(async () => {
      await Promise.allSettled([
        sendReservationEmail(result.id, "admin_new_reservation"),
        sendReservationEmail(result.id, "customer_received"),
      ]);
    });
  }

  return NextResponse.json(
    { reservation_number: result.reservation_number, status: result.status, duplicate: !result.created },
    { status: result.created ? 201 : 200 },
  );
}
