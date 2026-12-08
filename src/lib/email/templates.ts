/**
 * České e-mailové šablony. Čisté HTML s inline styly (kompatibilní
 * s Outlookem, Gmailem i mobilními klienty) + textová verze.
 * Všechny vstupy jsou escapovány (ochrana proti XSS / HTML injection).
 */
import type { EmailType } from "@/lib/constants";
import { formatDateLong, rangeLabel } from "@/lib/time";

export interface EmailReservationData {
  reservation_number: string;
  crane_name: string;
  date: string;
  start_hour: number;
  end_hour: number;
  company_name: string;
  contact_person: string;
  phone: string;
  email: string;
  customer_note: string;
  decision_message: string;
  company_pending: boolean;
}

export interface EmailContext {
  operatorName: string;
  operatorEmail: string;
  operatorPhone: string;
  siteUrl: string;
  adminUrl: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

const RED = "#d60008";
const BLACK = "#111111";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const nl2br = (s: string) => escapeHtml(s).replace(/\r?\n/g, "<br>");

function rows(r: EmailReservationData, withContacts: boolean): [string, string][] {
  const out: [string, string][] = [
    ["Číslo rezervace", r.reservation_number],
    ["Jeřáb", r.crane_name],
    ["Datum", formatDateLong(r.date)],
    ["Čas", rangeLabel(r.start_hour, r.end_hour)],
    ["Firma", r.company_name + (r.company_pending ? " (nová firma – čeká na schválení)" : "")],
  ];
  if (withContacts) {
    out.push(["Kontaktní osoba", r.contact_person], ["Telefon", r.phone], ["E-mail", r.email]);
  }
  if (r.customer_note) out.push(["Poznámka", r.customer_note]);
  return out;
}

function table(data: [string, string][]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:16px 0;">
${data
  .map(
    ([k, v]) => `<tr>
  <td style="padding:10px 12px;border-bottom:1px solid #e5e5e5;color:#555;font-size:14px;width:40%;vertical-align:top;">${escapeHtml(k)}</td>
  <td style="padding:10px 12px;border-bottom:1px solid #e5e5e5;color:${BLACK};font-size:15px;font-weight:bold;vertical-align:top;">${nl2br(v)}</td>
</tr>`,
  )
  .join("\n")}
</table>`;
}

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;"><tr>
<td style="background:${RED};border-radius:2px;">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:14px 28px;color:#ffffff;font-weight:bold;font-size:15px;text-decoration:none;font-family:Arial,Helvetica,sans-serif;">${escapeHtml(label)}</a>
</td></tr></table>`;
}

function badge(label: string, color: string): string {
  return `<span style="display:inline-block;padding:6px 12px;background:${color};color:#ffffff;font-size:13px;font-weight:bold;letter-spacing:.5px;text-transform:uppercase;">${escapeHtml(label)}</span>`;
}

function layout(ctx: EmailContext, title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f2f2f2;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:${BLACK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;">
<tr><td style="background:${RED};padding:20px 28px;">
  <span style="color:#ffffff;font-size:20px;font-weight:bold;letter-spacing:.3px;">${escapeHtml(ctx.operatorName)}</span><br>
  <span style="color:#ffffff;font-size:13px;opacity:.9;text-transform:uppercase;letter-spacing:1px;">Online rezervace jeřábů</span>
</td></tr>
<tr><td style="padding:28px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:${BLACK};">${escapeHtml(title)}</h1>
${body}
</td></tr>
<tr><td style="background:${BLACK};padding:20px 28px;color:#cfcfcf;font-size:12px;line-height:1.6;">
  ${escapeHtml(ctx.operatorName)}<br>
  ${ctx.operatorPhone ? `Tel.: ${escapeHtml(ctx.operatorPhone)}<br>` : ""}
  ${ctx.operatorEmail ? `E-mail: <a href="mailto:${escapeHtml(ctx.operatorEmail)}" style="color:#ffffff;">${escapeHtml(ctx.operatorEmail)}</a><br>` : ""}
  <a href="${escapeHtml(ctx.siteUrl)}" style="color:#ffffff;">${escapeHtml(ctx.siteUrl.replace(/^https?:\/\//, ""))}</a>
</td></tr>
</table>
<p style="font-size:11px;color:#888;margin:12px 0 0;">Tento e-mail byl odeslán automaticky rezervačním systémem.</p>
</td></tr></table>
</body></html>`;
}

function textRows(data: [string, string][]): string {
  return data.map(([k, v]) => `${k}: ${v}`).join("\n");
}

function textFooter(ctx: EmailContext): string {
  return `\n\n--\n${ctx.operatorName}\n${ctx.operatorPhone ? `Tel.: ${ctx.operatorPhone}\n` : ""}${ctx.operatorEmail ? `E-mail: ${ctx.operatorEmail}\n` : ""}${ctx.siteUrl}`;
}

const p = (s: string) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;">${s}</p>`;

export function renderEmail(type: EmailType, r: EmailReservationData, ctx: EmailContext): RenderedEmail {
  const contactLine = `V případě dotazů nás kontaktujte${ctx.operatorPhone ? ` na telefonu ${escapeHtml(ctx.operatorPhone)}` : ""}${ctx.operatorEmail ? ` nebo e-mailem ${escapeHtml(ctx.operatorEmail)}` : ""}.`;
  const contactText = `V případě dotazů nás kontaktujte${ctx.operatorPhone ? ` na telefonu ${ctx.operatorPhone}` : ""}${ctx.operatorEmail ? ` nebo e-mailem ${ctx.operatorEmail}` : ""}.`;
  const cancelWays = [ctx.operatorPhone ? `telefonicky na čísle ${ctx.operatorPhone}` : "", ctx.operatorEmail ? `e-mailem na adresu ${ctx.operatorEmail}` : ""].filter(Boolean).join(" nebo ");
  const cancelText = `Rezervaci lze zrušit pouze ${cancelWays || "telefonicky nebo e-mailem u provozovatele"}, a to nejpozději 1 den (24 hodin) před jejím začátkem.`;
  const cancelLine = escapeHtml(cancelText);
  const msgBlock = r.decision_message
    ? `<div style="margin:16px 0;padding:14px 16px;background:#f6f6f6;border-left:4px solid ${BLACK};font-size:15px;line-height:1.6;"><strong>Zpráva od provozovatele:</strong><br>${nl2br(r.decision_message)}</div>`
    : "";
  const msgText = r.decision_message ? `\nZpráva od provozovatele:\n${r.decision_message}\n` : "";

  switch (type) {
    case "admin_new_reservation": {
      const subject = "NOVÁ REZERVACE JEŘÁBU – ČEKÁ NA SCHVÁLENÍ";
      const data = rows(r, true);
      return {
        subject,
        html: layout(
          ctx,
          "Nová rezervace čeká na schválení",
          badge("Čeká na schválení", "#e8890c") +
            p("Byla přijata nová žádost o rezervaci jeřábu. Termín je dočasně blokován do vašeho rozhodnutí.") +
            table(data) +
            button(ctx.adminUrl, "Otevřít detail v administraci"),
        ),
        text: `${subject}\n\n${textRows(data)}\n\nDetail v administraci: ${ctx.adminUrl}${textFooter(ctx)}`,
      };
    }
    case "customer_received": {
      const subject = "Vaše žádost o rezervaci byla přijata";
      const data = rows(r, false);
      return {
        subject,
        html: layout(
          ctx,
          subject,
          badge("Čeká na schválení", "#e8890c") +
            p(`Dobrý den, ${escapeHtml(r.contact_person)},`) +
            p("děkujeme za vaši žádost. <strong>Rezervace zatím není potvrzená</strong> – čeká na schválení provozovatelem. Termín je pro vás po tuto dobu dočasně blokován.") +
            table(data) +
            p("O schválení nebo zamítnutí vás budeme informovat dalším e-mailem.") +
            p("V příloze zasíláme <strong>Podmínky rezervace jeřábů</strong>. Prosíme, seznamte se s nimi – rezervace je po potvrzení závazná.") +
            p(cancelLine) +
            p(contactLine),
        ),
        text: `Dobrý den, ${r.contact_person},\n\nděkujeme za vaši žádost. Rezervace zatím NENÍ potvrzená – čeká na schválení provozovatelem.\n\n${textRows(data)}\n\nO výsledku vás budeme informovat dalším e-mailem.\n\nV příloze zasíláme Podmínky rezervace jeřábů. Rezervace je po potvrzení závazná.\n${cancelText}\n${contactText}${textFooter(ctx)}`,
      };
    }
    case "customer_approved": {
      const subject = "Vaše rezervace je potvrzena";
      const data = rows(r, true);
      return {
        subject,
        html: layout(
          ctx,
          subject,
          badge("Potvrzeno", "#1e9e4a") +
            p(`Dobrý den, ${escapeHtml(r.contact_person)},`) +
            p("vaše rezervace jeřábu byla <strong>schválena</strong>. Níže najdete její shrnutí.") +
            table(data) +
            msgBlock +
            p("Rezervace je nyní <strong>závazná</strong>. V příloze opětovně zasíláme Podmínky rezervace jeřábů – připomínáme zejména podmínky zrušení a navádění jeřábu.") +
            p(`<strong>${cancelLine}</strong>`) +
            p(contactLine),
        ),
        text: `Dobrý den, ${r.contact_person},\n\nvaše rezervace jeřábu byla SCHVÁLENA.\n\n${textRows(data)}\n${msgText}\nRezervace je nyní závazná. V příloze opětovně zasíláme Podmínky rezervace jeřábů.\n${cancelText}\n${contactText}${textFooter(ctx)}`,
      };
    }
    case "customer_rejected": {
      const subject = "Informace o vaší rezervaci";
      const data = rows(r, false);
      return {
        subject,
        html: layout(
          ctx,
          subject,
          badge("Zamítnuto", BLACK) +
            p(`Dobrý den, ${escapeHtml(r.contact_person)},`) +
            p("je nám líto, ale vaši žádost o rezervaci jsme <strong>nemohli schválit</strong>. Termín byl uvolněn.") +
            table(data) +
            msgBlock +
            p(`Můžete si vybrat jiný volný termín v <a href="${escapeHtml(ctx.siteUrl)}/rezervace" style="color:${RED};">rezervačním kalendáři</a>.`) +
            p(contactLine),
        ),
        text: `Dobrý den, ${r.contact_person},\n\nje nám líto, ale vaši žádost o rezervaci jsme nemohli schválit.\n\n${textRows(data)}\n${msgText}\nJiný termín můžete vybrat na ${ctx.siteUrl}/rezervace\n${contactText}${textFooter(ctx)}`,
      };
    }
    case "customer_cancelled": {
      const subject = "Vaše rezervace byla zrušena";
      const data = rows(r, false);
      return {
        subject,
        html: layout(
          ctx,
          subject,
          badge("Zrušeno", BLACK) +
            p(`Dobrý den, ${escapeHtml(r.contact_person)},`) +
            p("informujeme vás, že následující rezervace jeřábu byla <strong>zrušena</strong>.") +
            table(data) +
            msgBlock +
            p(contactLine),
        ),
        text: `Dobrý den, ${r.contact_person},\n\ninformujeme vás, že následující rezervace jeřábu byla ZRUŠENA.\n\n${textRows(data)}\n${msgText}\n${contactText}${textFooter(ctx)}`,
      };
    }
  }
}
