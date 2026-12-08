import { Pool, type PoolClient } from "pg";

export const DB_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/crane_test";

export const pool = new Pool({ connectionString: DB_URL, max: 30 });

export const ADMIN_ID = "00000000-0000-4000-8000-000000000001";
export const NON_ADMIN_ID = "00000000-0000-4000-8000-000000000002";

type Role = "anon" | "authenticated" | "service_role";

export async function as<T>(
  role: Role,
  userId: string | null,
  fn: (c: PoolClient) => Promise<T>,
): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${role}`);
    const claims = userId ? { sub: userId, role, email: `${userId}@test.cz` } : { role };
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export const asService = <T>(fn: (c: PoolClient) => Promise<T>) => as("service_role", null, fn);
export const asAnon = <T>(fn: (c: PoolClient) => Promise<T>) => as("anon", null, fn);
export const asAdmin = <T>(fn: (c: PoolClient) => Promise<T>) => as("authenticated", ADMIN_ID, fn);
export const asUser = <T>(fn: (c: PoolClient) => Promise<T>) => as("authenticated", NON_ADMIN_ID, fn);

export async function resetData() {
  await pool.query(`
    truncate public.email_logs, public.reservations, public.blocked_slots,
             public.company_requests, public.companies, public.audit_log, public.rate_limits cascade;
    update public.app_settings set open_hour = 6, close_hour = 22, max_days_ahead = 365;
    update public.cranes set active = true;
    insert into auth.users (id, email) values ('${ADMIN_ID}', 'admin@test.cz'), ('${NON_ADMIN_ID}', 'user@test.cz')
      on conflict do nothing;
    insert into public.admin_users (id, email, role) values ('${ADMIN_ID}', 'admin@test.cz', 'owner')
      on conflict do nothing;
  `);
}

/** Datum v Praze posunuté o n dní (YYYY-MM-DD). */
export async function pragueDate(offsetDays: number): Promise<string> {
  const r = await pool.query(
    "select to_char((now() at time zone 'Europe/Prague')::date + $1::int, 'YYYY-MM-DD') d",
    [offsetDays],
  );
  return r.rows[0].d;
}

export interface ReserveInput {
  crane?: number;
  date: string;
  start: number;
  end: number;
  companyId?: string | null;
  companyName?: string | null;
  contact?: string;
  phone?: string;
  email?: string;
  note?: string;
  key?: string | null;
}

export function publicReserve(c: PoolClient, i: ReserveInput) {
  return c
    .query("select public.public_create_reservation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) r", [
      i.crane ?? 1,
      i.date,
      i.start,
      i.end,
      i.companyId ?? null,
      i.companyName ?? (i.companyId ? null : "Stavby Novák s.r.o."),
      i.contact ?? "Jan Novák",
      i.phone ?? "+420 777 123 456",
      i.email ?? "jan.novak@example.cz",
      i.note ?? "",
      i.key ?? null,
    ])
    .then((r) => r.rows[0].r as {
      id: string;
      reservation_number: string;
      status: string;
      created: boolean;
      company_request_created: boolean;
    });
}

export async function expectDbError(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e) {
    const msg = (e as Error).message;
    if (!msg.includes(code)) throw new Error(`Očekávána chyba ${code}, přišlo: ${msg}`);
    return;
  }
  throw new Error(`Očekávána chyba ${code}, ale operace uspěla`);
}
