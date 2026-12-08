/** Mapování chybových kódů z databáze na srozumitelné české hlášky. */
const MESSAGES: Record<string, string> = {
  SLOT_UNAVAILABLE: "Vybraný termín je již obsazen nebo čeká na schválení jiné rezervace. Zvolte prosím jiný čas.",
  SLOT_BLOCKED: "Vybraný termín je blokován (servis nebo nedostupnost jeřábu).",
  OUTSIDE_OPERATING_HOURS: "Rezervace musí být v rámci provozní doby.",
  INVALID_TIME: "Neplatný časový rozsah. Rezervujte celé hodiny, čas do musí být po čase od.",
  DATE_IN_PAST: "Termín v minulosti nebo již probíhající hodinu nelze rezervovat.",
  DATE_TOO_FAR: "Tak daleko dopředu zatím nelze rezervovat.",
  CRANE_NOT_FOUND: "Vybraný jeřáb není dostupný.",
  COMPANY_NOT_FOUND: "Vybraná firma neexistuje.",
  COMPANY_REQUIRED: "Vyberte firmu nebo zadejte název nové firmy.",
  RESERVATION_CONFLICT: "V tomto termínu existuje aktivní rezervace. Nejprve ji zrušte nebo zamítněte.",
  INVALID_TRANSITION: "Tuto změnu stavu nelze provést.",
  NOT_FOUND: "Záznam nebyl nalezen.",
  FORBIDDEN: "Nemáte oprávnění k této operaci.",
  RANGE_TOO_LARGE: "Zvolené období je příliš dlouhé.",
};

export const DB_ERROR_CODES = Object.keys(MESSAGES);

export function dbErrorCode(err: { message?: string } | null | undefined): string | null {
  const msg = err?.message ?? "";
  return DB_ERROR_CODES.find((c) => msg.includes(c)) ?? null;
}

export function dbErrorMessage(err: { message?: string; details?: string } | null | undefined): string {
  const code = dbErrorCode(err);
  if (!code) {
    if (err?.message?.includes("companies_name_normalized_uidx") || err?.message?.includes("duplicate key")) {
      return "Firma se stejným názvem již existuje.";
    }
    return "Operaci se nepodařilo dokončit. Zkuste to prosím znovu.";
  }
  if (code === "RESERVATION_CONFLICT" && err?.details) {
    return `${MESSAGES[code]} Konfliktní rezervace: ${err.details}.`;
  }
  return MESSAGES[code];
}
