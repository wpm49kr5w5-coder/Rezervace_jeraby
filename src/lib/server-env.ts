import "server-only";

/** Tajné hodnoty – dostupné pouze na serveru. */
export const serverEnv = {
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  resendApiKey: process.env.RESEND_API_KEY ?? "",
  gmailUser: process.env.GMAIL_USER ?? "",
  gmailAppPassword: (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, ""),
  emailFrom: process.env.EMAIL_FROM ?? "",
  emailReplyTo: process.env.EMAIL_REPLY_TO ?? "",
  callmebotPhone: (process.env.CALLMEBOT_PHONE ?? "").replace(/\s+/g, ""),
  callmebotApiKey: (process.env.CALLMEBOT_APIKEY ?? "").trim(),
  formSecret: process.env.FORM_SECRET ?? "",
  trustProxyHeaders: process.env.TRUST_PROXY_HEADERS !== "false",
};

export function assertServerConfig() {
  const missing: string[] = [];
  if (!serverEnv.supabaseSecretKey) missing.push("SUPABASE_SECRET_KEY");
  if (!serverEnv.formSecret || serverEnv.formSecret.length < 32) missing.push("FORM_SECRET (min. 32 znaků)");
  if (missing.length) throw new Error(`Chybí konfigurace serveru: ${missing.join(", ")}`);
}
