import "server-only";
import { serverEnv } from "@/lib/server-env";
import { createServiceClient } from "@/lib/supabase/admin";
import { formatDateLong, rangeLabel, timeToHour } from "@/lib/time";

/**
 * Upozornění na WhatsApp přes CallMeBot (zdarma, pro osobní použití).
 * Konfigurace: CALLMEBOT_PHONE (např. +420777123456) a CALLMEBOT_APIKEY.
 * Nikdy nevyhazuje výjimku – chyba se jen zapíše do logu.
 */
export async function sendWhatsApp(text: string): Promise<{ ok: boolean; error?: string }> {
  const { callmebotPhone: phone, callmebotApiKey: apikey } = serverEnv;
  if (!phone || !apikey) return { ok: false, error: "CallMeBot není nastaven." };
  const url =
    "https://api.callmebot.com/whatsapp.php?" +
    new URLSearchParams({ phone, text, apikey }).toString();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const body = await res.text();
    if (!res.ok || /error|invalid|not\s+allowed/i.test(body.slice(0, 500))) {
      console.error("[whatsapp] CallMeBot odpověď:", res.status, body.replace(/apikey=\S+/gi, "").slice(0, 300));
      return { ok: false, error: `CallMeBot ${res.status}` };
    }
    return { ok: true };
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
  const lines = [
    "*Rezervace jeřábu potvrzena* ✅",
    `Číslo: ${r.reservation_number}`,
    `Jeřáb: ${r.crane_name}`,
    `Termín: ${formatDateLong(r.date)}, ${rangeLabel(r.start_hour, r.end_hour)}`,
    `Firma: ${r.company_name}`,
    `Kontakt: ${r.contact_person}, ${r.phone}`,
  ];
  if (r.customer_note.trim()) lines.push(`Poznámka: ${r.customer_note.trim().slice(0, 300)}`);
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
