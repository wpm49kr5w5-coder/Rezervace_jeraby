import { NextResponse, type NextRequest } from "next/server";
import { clientIp, rateLimit } from "@/lib/request";
import { createServiceClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Našeptávač firem pro veřejný formulář – vrací jen id a název. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ items: [] });

  const ip = await clientIp();
  if (!(await rateLimit(`companies:${ip}`, 60, 60))) {
    return NextResponse.json({ error: "Příliš mnoho požadavků, zkuste to za chvíli." }, { status: 429 });
  }
  const { data, error } = await createServiceClient().rpc("search_companies", { p_query: q });
  if (error) {
    console.error("search_companies", error.message);
    return NextResponse.json({ error: "Vyhledávání selhalo." }, { status: 500 });
  }
  return NextResponse.json({ items: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
