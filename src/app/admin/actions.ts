"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import type { EmailType, ReservationStatus } from "@/lib/constants";
import { sendReservationEmail, STATUS_EMAIL } from "@/lib/email/send";
import { notifyApprovedOnWhatsApp, sendApprovedWhatsApp, sendUpcomingApproved, sendWhatsApp } from "@/lib/notify/whatsapp";
import { pragueNow } from "@/lib/time";
import { after } from "next/server";
import { dbErrorMessage } from "@/lib/errors";
import { clientIp, rateLimit } from "@/lib/request";
import { createClient } from "@/lib/supabase/server";
import {
  adminReservationSchema,
  blockSchema,
  companySchema,
  fieldErrors,
  settingsSchema,
} from "@/lib/validation";

export type ActionResult<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fields?: Record<string, string> };

const done = (message?: string) => {
  revalidatePath("/admin", "layout");
  revalidatePath("/", "layout");
  return { ok: true as const, message };
};

/* ------------------------------ Přihlášení ------------------------------ */

export async function loginAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const nextRaw = String(formData.get("next") ?? "/admin");
  const next = nextRaw.startsWith("/admin") && !nextRaw.startsWith("//") ? nextRaw : "/admin";

  if (!email || !password) return { ok: false, error: "Zadejte e-mail a heslo." };
  const ip = await clientIp();
  if (!(await rateLimit(`login:${ip}`, 10, 600)) || !(await rateLimit(`login:${email}`, 10, 600))) {
    return { ok: false, error: "Příliš mnoho pokusů o přihlášení. Zkuste to za 10 minut." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { ok: false, error: "Nesprávný e-mail nebo heslo." };

  const { data: admin } = await supabase.from("admin_users").select("id").eq("id", data.user.id).maybeSingle();
  if (!admin) {
    await supabase.auth.signOut();
    return { ok: false, error: "Tento účet nemá oprávnění administrátora." };
  }
  redirect(next);
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

/* ------------------------------ Rezervace ------------------------------ */

export async function setReservationStatusAction(
  id: string,
  status: ReservationStatus,
  message: string,
  notify: boolean,
): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_reservation_status", {
    p_id: id,
    p_status: status,
    p_message: message.slice(0, 2000),
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };

  let mailNote = "";
  const type = STATUS_EMAIL[status];
  if (notify && type) {
    const r = await sendReservationEmail(id, type);
    mailNote = r.ok ? " E-mail zákazníkovi byl odeslán." : ` E-mail se nepodařilo odeslat (${r.error}). Lze jej odeslat znovu.`;
  }
  if (status === "approved") after(() => notifyApprovedOnWhatsApp(id));
  const label = { approved: "schválena", rejected: "zamítnuta", cancelled: "zrušena", pending: "vrácena" }[status];
  return done(`Rezervace byla ${label}.${mailNote}`);
}

export async function updateReservationAction(id: string, input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = adminReservationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Zkontrolujte údaje.", fields: fieldErrors(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_update_reservation", {
    p_id: id,
    p_crane_id: v.crane_id,
    p_date: v.date,
    p_start_hour: v.start_hour,
    p_end_hour: v.end_hour,
    p_company_id: v.company_id,
    p_contact_person: v.contact_person,
    p_phone: v.phone,
    p_email: v.email,
    p_customer_note: v.customer_note,
    p_admin_note: v.admin_note ?? null,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Rezervace byla uložena.");
}

export async function saveAdminNoteAction(id: string, note: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("reservations").update({ admin_note: note.slice(0, 5000) }).eq("id", id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Interní poznámka uložena.");
}

export async function createReservationAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  const parsed = adminReservationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Zkontrolujte údaje.", fields: fieldErrors(parsed.error) };
  const v = parsed.data;
  if (!v.company_id && v.company_name.length < 2) {
    return { ok: false, error: "Zadejte firmu.", fields: { company_name: "Vyberte nebo zadejte firmu." } };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_create_reservation", {
    p_crane_id: v.crane_id,
    p_date: v.date,
    p_start_hour: v.start_hour,
    p_end_hour: v.end_hour,
    p_company_id: v.company_id,
    p_company_name: v.company_id ? null : v.company_name,
    p_contact_person: v.contact_person,
    p_phone: v.phone,
    p_email: v.email,
    p_customer_note: v.customer_note,
    p_admin_note: v.admin_note ?? "",
    p_status: v.status,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  const res = data as { id: string; reservation_number: string };
  let mailNote = "";
  if (v.notify_customer) {
    const type: EmailType = v.status === "approved" ? "customer_approved" : "customer_received";
    const r = await sendReservationEmail(res.id, type);
    mailNote = r.ok ? " E-mail zákazníkovi odeslán." : ` E-mail se nepodařilo odeslat (${r.error}).`;
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Rezervace ${res.reservation_number} byla vytvořena.${mailNote}`, data: { id: res.id } };
}

export async function resendEmailAction(logId: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { data: log, error } = await supabase
    .from("email_logs")
    .select("id, reservation_id, email_type")
    .eq("id", logId)
    .single();
  if (error || !log?.reservation_id) return { ok: false, error: "Záznam e-mailu nebyl nalezen." };
  const r = await sendReservationEmail(log.reservation_id, log.email_type as EmailType, log.id);
  revalidatePath("/admin", "layout");
  return r.ok ? { ok: true, message: "E-mail byl odeslán." } : { ok: false, error: `Odeslání selhalo: ${r.error}` };
}

export async function sendEmailAction(reservationId: string, type: EmailType): Promise<ActionResult> {
  await requireAdmin();
  const r = await sendReservationEmail(reservationId, type);
  revalidatePath("/admin", "layout");
  return r.ok ? { ok: true, message: "E-mail byl odeslán." } : { ok: false, error: `Odeslání selhalo: ${r.error}` };
}

/* ------------------------------ Blokace ------------------------------ */

export async function blockSlotsAction(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Zkontrolujte údaje.", fields: fieldErrors(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_block_slots", {
    p_crane_ids: v.crane_ids,
    p_date_from: v.date_from,
    p_date_to: v.date_to,
    p_start_hour: v.start_hour,
    p_end_hour: v.end_hour,
    p_reason: v.reason,
    p_block_type: v.block_type,
  });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done(`Vytvořeno blokací: ${(data as { count: number }).count}.`);
}

export async function deleteBlockAction(id: string, wholeGroup: boolean): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  let q = supabase.from("blocked_slots").delete();
  if (wholeGroup) {
    const { data } = await supabase.from("blocked_slots").select("group_id").eq("id", id).single();
    q = data?.group_id ? q.eq("group_id", data.group_id) : q.eq("id", id);
  } else {
    q = q.eq("id", id);
  }
  const { error } = await q;
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Blokace byla odstraněna.");
}

/* ------------------------------ Firmy ------------------------------ */

export async function saveCompanyAction(id: string | null, input: unknown): Promise<ActionResult<{ id: string }>> {
  await requireAdmin();
  const parsed = companySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Zkontrolujte údaje.", fields: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const q = id
    ? supabase.from("companies").update(parsed.data).eq("id", id).select("id").single()
    : supabase.from("companies").insert(parsed.data).select("id").single();
  const { data, error } = await q;
  if (error) return { ok: false, error: dbErrorMessage(error), fields: error.code === "23505" ? { name: "Firma s tímto názvem již existuje." } : undefined };
  if (id) {
    // aktualizace snímku názvu u budoucích a aktivních rezervací
    await supabase.from("reservations").update({ company_name: parsed.data.name }).eq("company_id", id).in("status", ["pending", "approved"]);
  }
  revalidatePath("/admin", "layout");
  return { ok: true, message: id ? "Firma uložena." : "Firma přidána.", data: { id: data.id } };
}

export async function deleteCompanyAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.from("companies").delete().eq("id", id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  revalidatePath("/admin", "layout");
  redirect("/admin/firmy");
}

export async function approveCompanyRequestAction(id: string, name: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_approve_company_request", { p_id: id, p_name: name || null });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Firma byla schválena a přidána do evidence.");
}

export async function rejectCompanyRequestAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_reject_company_request", { p_id: id });
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Návrh firmy byl zamítnut.");
}

/* ------------------------------ Nastavení ------------------------------ */

export async function saveSettingsAction(input: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Zkontrolujte údaje.", fields: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.from("app_settings").update(parsed.data).eq("id", true);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Nastavení uloženo.");
}

export async function saveCraneAction(
  id: number,
  input: { name: string; description: string; active: boolean },
): Promise<ActionResult> {
  await requireAdmin();
  const name = String(input.name ?? "").trim();
  if (name.length < 1 || name.length > 100) return { ok: false, error: "Zadejte název jeřábu." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("cranes")
    .update({ name, description: String(input.description ?? "").slice(0, 1000), active: !!input.active })
    .eq("id", id);
  if (error) return { ok: false, error: dbErrorMessage(error) };
  return done("Jeřáb uložen.");
}

/* ------------------------------ WhatsApp ------------------------------ */

export async function testWhatsAppAction(): Promise<ActionResult> {
  await requireAdmin();
  const r = await sendWhatsApp(
    "*Rezervace jeřábů* – zkušební zpráva ✅\nUpozornění na potvrzené rezervace funguje.",
  );
  return r.ok ? { ok: true, message: `CallMeBot přijal zprávu: ${r.reply}` } : { ok: false, error: `Odeslání selhalo: ${r.error}` };
}

export async function sendReservationWhatsAppAction(id: string): Promise<ActionResult> {
  await requireAdmin();
  const r = await sendApprovedWhatsApp(id);
  return r.ok ? { ok: true, message: "Zpráva byla odeslána na WhatsApp." } : { ok: false, error: `Odeslání selhalo: ${r.error}` };
}

export async function sendUpcomingWhatsAppAction(): Promise<ActionResult> {
  await requireAdmin();
  const r = await sendUpcomingApproved(pragueNow().date);
  if (r.sent === 0 && r.failed === 0) return { ok: true, message: "Žádné budoucí schválené rezervace k odeslání." };
  if (r.failed) return { ok: false, error: `Odesláno ${r.sent}, selhalo ${r.failed} (${r.error}).` };
  return { ok: true, message: `Odesláno ${r.sent} zpráv na WhatsApp.` };
}
