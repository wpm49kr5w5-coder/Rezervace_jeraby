import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { diffDays, isIsoDate, timeToHour } from "@/lib/time";
import type { CalendarItem } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Kalendář pro administraci – včetně názvů firem a odkazů na detail. */
export async function GET(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Nemáte oprávnění." }, { status: 403 });

  const from = req.nextUrl.searchParams.get("from") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";
  if (!isIsoDate(from) || !isIsoDate(to) || diffDays(from, to) < 0 || diffDays(from, to) > 93) {
    return NextResponse.json({ error: "Neplatný rozsah dat." }, { status: 400 });
  }
  const supabase = await createClient();
  const [res, blk] = await Promise.all([
    supabase
      .from("reservations")
      .select("id, crane_id, date, start_time, end_time, status, company_name, reservation_number")
      .gte("date", from)
      .lte("date", to)
      .in("status", ["pending", "approved"]),
    supabase
      .from("blocked_slots")
      .select("id, crane_id, date, start_time, end_time, reason, block_type, group_id")
      .gte("date", from)
      .lte("date", to),
  ]);
  if (res.error || blk.error) {
    return NextResponse.json({ error: "Kalendář se nepodařilo načíst." }, { status: 500 });
  }
  const items: CalendarItem[] = [
    ...res.data.map((r) => ({
      id: r.id,
      crane_id: r.crane_id,
      date: r.date,
      start_hour: timeToHour(r.start_time),
      end_hour: timeToHour(r.end_time),
      kind: r.status as "pending" | "approved",
      title: `${r.company_name} · ${r.reservation_number}`,
    })),
    ...blk.data.map((b) => ({
      id: b.id,
      crane_id: b.crane_id,
      date: b.date,
      start_hour: timeToHour(b.start_time),
      end_hour: timeToHour(b.end_time),
      kind: "blocked" as const,
      title: b.reason || "Blokováno",
      group_id: b.group_id,
    })),
  ];
  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
