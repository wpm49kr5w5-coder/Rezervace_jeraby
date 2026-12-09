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

export async function notifyApprovedOnWhatsApp(reservationId: string): Promise<void> {
  if (!serverEnv.callmebotPhone || !serverEnv.callmebotApiKey) return;
  try {
    const db = createServiceClient();
    const { data: r } = await db.from("reservations").select("*, cranes(name)").eq("id", reservationId).single();
    if (!r || r.status !== "approved") return;
    await sendWhatsApp(
      approvedMessage({
        reservation_number: r.reservation_number,
        crane_name: (r.cranes as { name: string } | null)?.name ?? `Jeřáb ${r.crane_id}`,
        date: r.date,
        start_hour: timeToHour(r.start_time),
        end_hour: timeToHour(r.end_time),
        company_name: r.company_name,
        contact_person: r.contact_person,
        phone: r.phone,
        customer_note: r.customer_note ?? "",
      }),
    );
  } catch (e) {
    console.error("[whatsapp] notifikace selhala:", (e as Error).message);
  }
}
