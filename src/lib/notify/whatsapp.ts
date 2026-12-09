import "server-only";
import { serverEnv } from "@/lib/server-env";
import { createServiceClient } from "@/lib/supabase/admin";
import { formatDateLong, rangeLabel, timeToHour } from "@/lib/time";

/**
 * Upozornění na WhatsApp přes CallMeBot (zdarma, pro osobní použití).
 * Konfigurace: CALLMEBOT_PHONE (např. +420777123456) a CALLMEBOT_APIKEY.
 * Nikdy nevyhazuje výjimku – chyba se jen zapíše do logu.
 */
export async function sendWhatsApp(text: string): Promise<{ ok: boolean; error?: string; reply?: string }> {
  const { callmebotPhone: phone, callmebotApiKey: apikey } = serverEnv;
  if (!phone || !apikey) return { ok: false, error: "CallMeBot není nastaven." };
  const url =
    "https://api.callmebot.com/whatsapp.php?" +
    new URLSearchParams({ phone, text, apikey }).toString();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const raw = await res.text();
    const reply = raw
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/apikey=\S+/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 300);
    console.log("[whatsapp] CallMeBot", res.status, reply);
    if (!res.ok || !/queued|sent|odesl/i.test(reply)) {
      return { ok: false, error: `CallMeBot ${res.status}: ${reply || "prázdná odpověď"}`, reply };
    }
    return { ok: true, reply };
  } catch (e) {
    console.error("[whatsapp] odeslání selhalo:", (e as Error).message);
    return { ok: false, error: (e as Error).message };
  }
}

export function approvedMessage(r: {
  reservation_number: string;
  crane_name: string;
  date: string;
  start_hour: number;
  end_hour: number;
  company_name: string;
  contact_person: string;
  phone: string;
  customer_note: string;
}): string {
  const hours = r.end_hour - r.start_hour;
  const crane = /^jeřáb/i.test(r.crane_name.trim()) ? r.crane_name.trim() : `Jeřáb ${r.crane_name.trim()}`;
  const lines = [
    `🏗️ *${crane.toUpperCase()}*`,
    `📅 *${formatDateLong(r.date)}*`,
    `🕗 *${rangeLabel(r.start_hour, r.end_hour)}* (${hours} h)`,
    "",
    `Firma: *${r.company_name}*`,
    `Kontakt: ${r.contact_person}, ${r.phone}`,
  ];
  const note = r.customer_note.replace(/\s+/g, " ").trim();
  if (note) lines.push(`Poznámka: ${note.slice(0, 300)}`);
  lines.push("", `Potvrzená rezervace ${r.reservation_number}`);
  return lines.join("\n");
}

type Row = Record<string, unknown> & { cranes: { name: string } | null };

function messageFromRow(r: Row): string {
  return approvedMessage({
    reservation_number: String(r.reservation_number),
    crane_name: r.cranes?.name ?? `Jeřáb ${r.crane_id}`,
    date: String(r.date),
    start_hour: timeToHour(String(r.start_time)),
    end_hour: timeToHour(String(r.end_time)),
    company_name: String(r.company_name ?? ""),
    contact_person: String(r.contact_person ?? ""),
    phone: String(r.phone ?? ""),
    customer_note: String(r.customer_note ?? ""),
  });
}

/** Odešle zprávu pro jednu schválenou rezervaci (tlačítko v detailu). */
export async function sendApprovedWhatsApp(reservationId: string): Promise<{ ok: boolean; error?: string }> {
  const db = createServiceClient();
  const { data: r } = await db.from("reservations").select("*, cranes(name)").eq("id", reservationId).single();
  if (!r) return { ok: false, error: "Rezervace nenalezena." };
  if (r.status !== "approved") return { ok: false, error: "Na WhatsApp lze poslat jen schválenou rezervaci." };
  return sendWhatsApp(messageFromRow(r as Row));
}

/** Schválené rezervace od dneška dál (pro hromadné odeslání). */
export async function upcomingApproved(today: string): Promise<Row[]> {
  const db = createServiceClient();
  const { data } = await db
    .from("reservations")
    .select("*, cranes(name)")
    .eq("status", "approved")
    .gte("date", today)
    .order("date")
    .order("start_time")
    .limit(200);
  return (data ?? []) as Row[];
}

export async function sendUpcomingApproved(today: string): Promise<{ sent: number; failed: number; error?: string }> {
  const rows = await upcomingApproved(today);
  let sent = 0;
  let failed = 0;
  let error: string | undefined;
  for (const [i, r] of rows.entries()) {
    if (i > 0) await new Promise((ok) => setTimeout(ok, 3000)); // CallMeBot nemá rád rychlé dávky
    const res = await sendWhatsApp(messageFromRow(r));
    if (res.ok) sent++;
    else {
      failed++;
      error = res.error;
    }
  }
  return { sent, failed, error };
}

export async function notifyApprovedOnWhatsApp(reservationId: string): Promise<void> {
  if (!serverEnv.callmebotPhone || !serverEnv.callmebotApiKey) return;
  try {
    const db = createServiceClient();
    const { data: r } = await db.from("reservations").select("*, cranes(name)").eq("id", reservationId).single();
    if (!r || r.status !== "approved") return;
    await sendWhatsApp(messageFromRow(r as Row));
  } catch (e) {
    console.error("[whatsapp] notifikace selhala:", (e as Error).message);
  }
}
