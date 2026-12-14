import { NextResponse, type NextRequest } from "next/server";
import { getPublicAvailability } from "@/lib/data";
import { diffDays, isIsoDate } from "@/lib/time";

export const dynamic = "force-dynamic";

/** Veřejná dostupnost – časy, typ obsazení a název firmy u rezervace; žádné kontaktní údaje. */
export async function GET(req: NextRequest) {
  const from = req.nextUrl.searchParams.get("from") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";
  if (!isIsoDate(from) || !isIsoDate(to) || diffDays(from, to) < 0 || diffDays(from, to) > 93) {
    return NextResponse.json({ error: "Neplatný rozsah dat." }, { status: 400 });
  }
  try {
    const items = await getPublicAvailability(from, to);
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("availability", e);
    return NextResponse.json({ error: "Dostupnost se nepodařilo načíst." }, { status: 500 });
  }
}
