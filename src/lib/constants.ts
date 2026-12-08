export const TIME_ZONE = "Europe/Prague";

export type ReservationStatus = "pending" | "approved" | "rejected" | "cancelled";
export type SlotKind = "free" | "pending" | "approved" | "blocked" | "past";
export type BlockType = "manual" | "full_day" | "service" | "unavailable";
export type CompanyRequestStatus = "pending" | "approved" | "rejected";
export type EmailType =
  | "admin_new_reservation"
  | "customer_received"
  | "customer_approved"
  | "customer_rejected"
  | "customer_cancelled";

export const STATUS_LABELS: Record<ReservationStatus, string> = {
  pending: "Čeká na schválení",
  approved: "Schváleno",
  rejected: "Zamítnuto",
  cancelled: "Zrušeno",
};

export const SLOT_LABELS: Record<SlotKind, string> = {
  free: "Volno",
  pending: "Čeká na schválení",
  approved: "Obsazeno",
  blocked: "Blokováno",
  past: "Nelze rezervovat",
};

export const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  manual: "Blokace",
  full_day: "Celý den",
  service: "Servisní odstávka",
  unavailable: "Nedostupnost",
};

export const EMAIL_TYPE_LABELS: Record<EmailType, string> = {
  admin_new_reservation: "Nová rezervace (administrátor)",
  customer_received: "Přijetí žádosti (zákazník)",
  customer_approved: "Schválení (zákazník)",
  customer_rejected: "Zamítnutí (zákazník)",
  customer_cancelled: "Zrušení (zákazník)",
};

/** Barvy dle zadání: zelená volno, oranžová čeká, červená schváleno, šedá blokováno. */
export const SLOT_COLORS: Record<SlotKind, { bg: string; border: string; text: string }> = {
  free: { bg: "#e8f5ec", border: "#1e9e4a", text: "#145c2e" },
  pending: { bg: "#fdebd3", border: "#e8890c", text: "#8a4b00" },
  approved: { bg: "#fbd9da", border: "#d60008", text: "#8f0005" },
  blocked: { bg: "#e4e4e7", border: "#8a8a93", text: "#3f3f46" },
  past: { bg: "#f4f4f5", border: "#d4d4d8", text: "#a1a1aa" },
};

export const DEFAULT_OPEN_HOUR = 6;
export const DEFAULT_CLOSE_HOUR = 22;
