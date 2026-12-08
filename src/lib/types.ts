import type { BlockType, CompanyRequestStatus, EmailType, ReservationStatus } from "./constants";

export interface Crane {
  id: number;
  name: string;
  description: string;
  sort_order: number;
  active: boolean;
}

export interface PublicSettings {
  company_name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  open_hour: number;
  close_hour: number;
  max_days_ahead: number;
  public_notice: string;
  today: string;
  current_hour: number;
}

export interface AppSettings extends Omit<PublicSettings, "today" | "current_hour"> {
  admin_email: string;
  updated_at: string;
}

/** Položka obsazenosti v kalendáři. Veřejná verze neobsahuje id ani title. */
export interface CalendarItem {
  crane_id: number;
  date: string;
  start_hour: number;
  end_hour: number;
  kind: "pending" | "approved" | "blocked";
  id?: string;
  title?: string;
  group_id?: string | null;
}

export interface Company {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface CompanyRequest {
  id: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  note: string;
  status: CompanyRequestStatus;
  resolved_company_id: string | null;
  created_at: string;
}

export interface Reservation {
  id: string;
  reservation_number: string;
  crane_id: number;
  company_id: string | null;
  company_request_id: string | null;
  company_name: string;
  contact_person: string;
  phone: string;
  email: string;
  date: string;
  start_time: string;
  end_time: string;
  status: ReservationStatus;
  customer_note: string;
  admin_note: string;
  decision_message: string;
  source: "public" | "admin";
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlockedSlot {
  id: string;
  crane_id: number;
  date: string;
  start_time: string;
  end_time: string;
  reason: string;
  block_type: BlockType;
  group_id: string | null;
  created_at: string;
}

export interface EmailLog {
  id: string;
  reservation_id: string | null;
  recipient: string;
  email_type: EmailType;
  subject: string;
  status: "pending" | "sent" | "failed";
  error_message: string | null;
  provider_id: string | null;
  attempts: number;
  last_attempt_at: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}
