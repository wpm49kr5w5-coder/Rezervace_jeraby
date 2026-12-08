import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { serverEnv } from "@/lib/server-env";
import { createServiceClient } from "@/lib/supabase/admin";

/** IP klienta (Vercel nastavuje x-forwarded-for / x-real-ip). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  if (serverEnv.trustProxyHeaders) {
    const xff = h.get("x-forwarded-for");
    if (xff) return xff.split(",")[0].trim();
    const real = h.get("x-real-ip");
    if (real) return real.trim();
  }
  return "unknown";
}

export function hashKey(value: string): string {
  return createHash("sha256").update(`${serverEnv.formSecret}:${value}`).digest("hex").slice(0, 32);
}

/** Vrací true, pokud je požadavek v limitu. Při výpadku DB raději povolí (fail-open) – integritu hlídá DB. */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const { data, error } = await createServiceClient().rpc("rate_limit_hit", {
      p_key: hashKey(key),
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    if (error) {
      console.error("rate_limit_hit", error.message);
      return true;
    }
    return data === true;
  } catch (e) {
    console.error("rate_limit_hit", e);
    return true;
  }
}

/* ---- Podepsaný token formuláře (anti-bot: minimální doba vyplnění + platnost) ---- */

const MIN_FILL_MS = 3_000;
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

function sign(payload: string): string {
  return createHmac("sha256", serverEnv.formSecret).update(payload).digest("base64url");
}

export function createFormToken(now = Date.now()): string {
  const payload = String(now);
  return `${payload}.${sign(payload)}`;
}

export function verifyFormToken(token: string, now = Date.now()): "ok" | "invalid" | "too_fast" | "expired" {
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !/^\d+$/.test(payload)) return "invalid";
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = now - Number(payload);
  if (age < MIN_FILL_MS) return "too_fast";
  if (age > MAX_AGE_MS) return "expired";
  return "ok";
}
