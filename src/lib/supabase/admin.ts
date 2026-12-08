import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";

let cached: SupabaseClient | null = null;

/**
 * Serverový klient se secret/service-role klíčem. Obchází RLS – používat
 * pouze v serverovém kódu pro veřejné operace přes úzké RPC funkce
 * (vytvoření žádosti, našeptávač, rate limiting) a pro e-mailové logy.
 */
export function createServiceClient(): SupabaseClient {
  if (!serverEnv.supabaseSecretKey) {
    throw new Error("SUPABASE_SECRET_KEY není nastaven.");
  }
  cached ??= createClient(publicEnv.supabaseUrl, serverEnv.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return cached;
}
