import "server-only";
import type { EmailType } from "@/lib/constants";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";
import { createServiceClient } from "@/lib/supabase/admin";
import { timeToHour } from "@/lib/time";
import nodemailer, { type Transporter } from "nodemailer";
import { renderEmail, type EmailReservationData } from "./templates";
import { TERMS_PDF_BASE64, TERMS_PDF_FILENAME } from "./terms-pdf";

/** E-maily, ke kterým se přikládají Podmínky rezervace jeřábů (PDF). */
const TERMS_EMAILS: ReadonlySet<EmailType> = new Set<EmailType>(["customer_received", "customer_approved"]);

const RESEND_URL = "https://api.resend.com/emails";

export interface SendResult {
  ok: boolean;
  logId?: string;
  error?: string;
}

type MailOpts = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  idempotencyKey: string;
  attachTerms?: boolean;
};

let gmailTransport: Transporter | null = null;

/** Odeslání přes Gmail SMTP (heslo aplikace). Použije se, je-li nastaven GMAIL_USER. */
async function sendViaGmail(opts: MailOpts): Promise<{ id?: string; error?: string }> {
  if (!serverEnv.gmailAppPassword) return { error: "GMAIL_APP_PASSWORD není nastaven – e-mail nebyl odeslán." };
  try {
    gmailTransport ??= nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: serverEnv.gmailUser, pass: serverEnv.gmailAppPassword },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    const info = await gmailTransport.sendMail({
      from: serverEnv.emailFrom || { name: "Rezervace jeřábů", address: serverEnv.gmailUser },
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      replyTo: opts.replyTo,
      headers: { "X-Entity-Ref-ID": opts.idempotencyKey },
      attachments: opts.attachTerms
        ? [{ filename: TERMS_PDF_FILENAME, content: TERMS_PDF_BASE64, encoding: "base64", contentType: "application/pdf" }]
        : undefined,
    });
    return { id: info.messageId };
  } catch (e) {
    gmailTransport = null;
    return { error: `Chyba odeslání přes Gmail: ${(e as Error).message}` };
  }
}

function sendMail(opts: MailOpts) {
  return serverEnv.gmailUser ? sendViaGmail(opts) : sendViaResend(opts);
}

async function sendViaResend(opts: MailOpts): Promise<{ id?: string; error?: string }> {
  if (!serverEnv.resendApiKey) return { error: "Není nastaveno odesílání e-mailů (GMAIL_USER nebo RESEND_API_KEY) – e-mail nebyl odeslán." };
  if (!serverEnv.emailFrom) return { error: "EMAIL_FROM není nastaven – e-mail nebyl odeslán." };
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serverEnv.resendApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": opts.idempotencyKey,
      },
      body: JSON.stringify({
        from: serverEnv.emailFrom,
        to: opts.to,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
        ...(opts.replyTo ? { reply_to: opts.replyTo } : {}),
        ...(opts.attachTerms ? { attachments: [{ filename: TERMS_PDF_FILENAME, content: TERMS_PDF_BASE64 }] } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
    if (!res.ok) return { error: `Resend ${res.status}: ${body.message ?? body.name ?? res.statusText}` };
    return { id: body.id };
  } catch (e) {
    return { error: `Chyba spojení s Resend: ${(e as Error).message}` };
  }
}

/**
 * Odešle e-mail k rezervaci a zapíše výsledek do email_logs.
 * Nikdy nevyhazuje výjimku – chyba e-mailu nesmí ovlivnit rezervaci.
 * Při předání logId jde o opakované odeslání stejného záznamu.
 */
export async function sendReservationEmail(
  reservationId: string,
  type: EmailType,
  logId?: string,
): Promise<SendResult> {
  let db;
  try {
    db = createServiceClient();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }

  try {
    const [{ data: r, error: rErr }, { data: s }] = await Promise.all([
      db.from("reservations").select("*, cranes(name)").eq("id", reservationId).single(),
      db.from("app_settings").select("*").eq("id", true).single(),
    ]);
    if (rErr || !r) return { ok: false, error: "Rezervace nenalezena." };

    const isAdminMail = type === "admin_new_reservation";
    const recipients = isAdminMail
      ? String(s?.admin_email ?? "")
          .split(",")
          .map((x: string) => x.trim())
          .filter(Boolean)
      : [r.email as string];

    const data: EmailReservationData = {
      reservation_number: r.reservation_number,
      crane_name: (r.cranes as { name: string } | null)?.name ?? `Jeřáb ${r.crane_id}`,
      date: r.date,
      start_hour: timeToHour(r.start_time),
      end_hour: timeToHour(r.end_time),
      company_name: r.company_name,
      contact_person: r.contact_person,
      phone: r.phone,
      email: r.email,
      customer_note: r.customer_note ?? "",
      decision_message: r.decision_message ?? "",
      company_pending: !r.company_id && !!r.company_request_id,
    };
    const rendered = renderEmail(type, data, {
      operatorName: s?.company_name ?? "Online rezervace jeřábů",
      operatorEmail: s?.contact_email ?? "",
      operatorPhone: s?.contact_phone ?? "",
      siteUrl: publicEnv.siteUrl,
      adminUrl: `${publicEnv.siteUrl}/admin/rezervace/${r.id}`,
    });

    // záznam do logu (nový nebo existující při opakování)
    let id = logId;
    let attempts = 0;
    if (id) {
      const { data: existing } = await db.from("email_logs").select("attempts").eq("id", id).single();
      attempts = existing?.attempts ?? 0;
    } else {
      const { data: log, error: logErr } = await db
        .from("email_logs")
        .insert({
          reservation_id: r.id,
          recipient: recipients.join(", ") || "(nenastaveno)",
          email_type: type,
          subject: rendered.subject,
          status: "pending",
        })
        .select("id")
        .single();
      if (logErr || !log) {
        console.error("email_logs insert", logErr?.message);
      }
      id = log?.id;
    }

    const result = recipients.length
      ? await sendMail({
          to: recipients,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          replyTo: isAdminMail ? r.email : serverEnv.emailReplyTo || s?.contact_email || undefined,
          idempotencyKey: `${id ?? r.id}-${type}-${attempts + 1}`,
          attachTerms: TERMS_EMAILS.has(type),
        })
      : { error: "Není nastaven příjemce (e-mail administrátora v Nastavení)." };

    if (id) {
      await db
        .from("email_logs")
        .update({
          status: result.error ? "failed" : "sent",
          error_message: result.error ?? null,
          provider_id: result.id ?? null,
          attempts: attempts + 1,
          last_attempt_at: new Date().toISOString(),
          recipient: recipients.join(", ") || "(nenastaveno)",
        })
        .eq("id", id);
    }
    if (result.error) console.error(`E-mail ${type} pro ${reservationId}:`, result.error);
    return { ok: !result.error, logId: id, error: result.error };
  } catch (e) {
    console.error("sendReservationEmail", e);
    return { ok: false, error: (e as Error).message };
  }
}

export const STATUS_EMAIL: Partial<Record<string, EmailType>> = {
  approved: "customer_approved",
  rejected: "customer_rejected",
  cancelled: "customer_cancelled",
};
