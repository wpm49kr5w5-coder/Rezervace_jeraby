import "server-only";
import { cache } from "react";
import { DEFAULT_CLOSE_HOUR, DEFAULT_OPEN_HOUR } from "@/lib/constants";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { pragueNow } from "@/lib/time";
import type { CalendarItem, Crane, PublicSettings } from "@/lib/types";

export const FALLBACK_SETTINGS: PublicSettings = {
  company_name: "Online rezervace jeřábů",
  contact_email: "",
  contact_phone: "",
  address: "",
  open_hour: DEFAULT_OPEN_HOUR,
  close_hour: DEFAULT_CLOSE_HOUR,
  max_days_ahead: 365,
  public_notice: "",
  ...(() => {
    const n = pragueNow();
    return { today: n.date, current_hour: n.hour };
  })(),
};

/** Veřejné nastavení (bez interních údajů jako e-mail administrátora). */
export const getPublicSettings = cache(async (): Promise<PublicSettings> => {
  if (!isSupabaseConfigured()) {
    const n = pragueNow();
    return { ...FALLBACK_SETTINGS, today: n.date, current_hour: n.hour };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_settings");
  if (error || !data) {
    console.error("get_public_settings", error?.message);
    const n = pragueNow();
    return { ...FALLBACK_SETTINGS, today: n.date, current_hour: n.hour };
  }
  return data as PublicSettings;
});

export const getActiveCranes = cache(async (): Promise<Crane[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cranes")
    .select("id, name, description, sort_order, active")
    .eq("active", true)
    .order("sort_order")
    .order("id");
  if (error) console.error("cranes", error.message);
  return (data ?? []) as Crane[];
});

export async function getPublicAvailability(from: string, to: string): Promise<CalendarItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_availability", { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as CalendarItem[];
}
