import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import PDFDocument from "pdfkit";
import { getAdmin } from "@/lib/auth";
import { billingCells, getBillingReport, isMonth, monthLabel, reservationsLabel, type BillingReport } from "@/lib/billing";
import { formatDate, formatDateTime, pragueNow } from "@/lib/time";

export const runtime = "nodejs";

const RED = "#d60008";
const INK = "#111111";
const GREY = "#5c5c5c";
const LINE = "#dcdcdc";

function slug(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 40);
}

async function renderPdf(rep: BillingReport, generatedBy: string): Promise<Buffer> {
  const fontDir = path.join(process.cwd(), "assets", "fonts");
  const [regular, bold] = await Promise.all([
    readFile(path.join(fontDir, "LiberationSans-Regular.ttf")),
    readFile(path.join(fontDir, "LiberationSans-Bold.ttf")),
  ]);
  const doc = new PDFDocument({ size: "A4", margins: { top: 40, bottom: 50, left: 40, right: 40 }, bufferPages: true,
    info: { Title: `Vyúčtování jeřábů – ${monthLabel(rep.month)}`, Author: "Online rezervace jeřábů" } });
  doc.registerFont("R", regular);
  doc.registerFont("B", bold);
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on("end", () => res(Buffer.concat(chunks))));

  const W = doc.page.width - 80;
  const X = 40;
  const bottom = () => doc.page.height - 60;
  // sloupce: datum, jeřáb, čas, hodin, poznámka
  const cols = [
    { k: "date", t: "Datum", w: 70 },
    { k: "crane", t: "Jeřáb", w: 45 },
    { k: "time", t: "Čas", w: 80 },
    { k: "hours", t: "Hodin", w: 42, right: true },
    { k: "note", t: "Poznámka", w: W - 70 - 45 - 80 - 42 },
  ] as const;

  // hlavička dokumentu
  doc.rect(0, 0, doc.page.width, 56).fill(RED);
  doc.fill("#ffffff").font("B").fontSize(12).text("ONLINE REZERVACE JEŘÁBŮ", X, 22);
  doc.y = 80;
  doc.fill(INK).font("B").fontSize(20).text(`Vyúčtování využití jeřábů – ${monthLabel(rep.month)}`, X, doc.y, { width: W });
  doc.moveDown(0.3).font("R").fontSize(10).fill(GREY)
    .text(`Období: ${formatDate(rep.from)} – ${formatDate(rep.to)}   ·   ` +
      `Firma: ${rep.companyFilter ? rep.companies[0]?.company ?? "–" : "všechny firmy"}   ·   Pouze schválené rezervace`, { width: W });
  doc.text(`Vytvořeno ${formatDateTime(new Date().toISOString())} · ${generatedBy}`, { width: W });
  doc.moveDown(0.8);

  // souhrn
  const sumRow = (cells: string[], widths: number[], boldRow = false, fill?: string) => {
    const y = doc.y;
    if (fill) doc.rect(X, y - 3, W, 18).fill(fill);
    let x = X;
    cells.forEach((c, i) => {
      doc.font(boldRow ? "B" : "R").fontSize(9.5).fill(fill === INK ? "#ffffff" : INK)
        .text(c, x + 4, y, { width: widths[i] - 8, align: i === 0 ? "left" : "right", lineBreak: false, ellipsis: true });
      x += widths[i];
    });
    doc.y = y + 18;
    doc.moveTo(X, doc.y - 3).lineTo(X + W, doc.y - 3).lineWidth(0.5).strokeColor(LINE).stroke();
  };
  const craneNames = [...new Map(rep.companies.flatMap((c) => c.byCrane).map((b) => [b.craneId, b.crane])).entries()].sort((a, b) => a[0] - b[0]);
  const sw = [W - 60 * (craneNames.length + 1), ...craneNames.map(() => 60), 60];
  doc.font("B").fontSize(12.5).fill(INK).text("Souhrn hodin podle firem a jeřábů", X, doc.y);
  doc.moveDown(0.4);
  if (!rep.companies.length) {
    doc.font("R").fontSize(10).fill(GREY).text("V tomto období nejsou žádné schválené rezervace.");
  } else {
    sumRow(["Firma", ...craneNames.map((c) => c[1]), "Celkem h"], sw, true, INK);
    for (const c of rep.companies) {
      if (doc.y > bottom()) doc.addPage();
      sumRow([c.company, ...craneNames.map(([id]) => String(c.byCrane.find((b) => b.craneId === id)?.hours ?? "–")), String(c.hours)], sw);
    }
    const totals = craneNames.map(([id]) => rep.companies.reduce((s, c) => s + (c.byCrane.find((b) => b.craneId === id)?.hours ?? 0), 0));
    sumRow(["Celkem", ...totals.map(String), String(rep.totalHours)], sw, true, "#f4f4f4");
  }

  // detail po firmách
  const header = () => {
    const y = doc.y;
    doc.rect(X, y - 3, W, 18).fill(INK);
    let x = X;
    for (const c of cols) {
      doc.font("B").fontSize(9).fill("#ffffff").text(c.t, x + 4, y, { width: c.w - 8, align: "right" in c && c.right ? "right" : "left", lineBreak: false });
      x += c.w;
    }
    doc.y = y + 18;
  };
  for (const c of rep.companies) {
    if (doc.y > bottom() - 80) doc.addPage();
    doc.moveDown(1.2);
    doc.x = X;
    doc.font("B").fontSize(13).fill(INK).text(c.company, X, doc.y, { width: W });
    doc.font("R").fontSize(9.5).fill(GREY)
      .text(`${reservationsLabel(c.rows.length)} · ${c.hours} h celkem · ${c.byCrane.map((b) => `${b.crane}: ${b.hours} h`).join(", ")}`, { width: W });
    doc.moveDown(0.4);
    header();
    for (const r of c.rows) {
      const cells = { ...billingCells(r), crane: r.crane, hours: String(r.hours), note: r.note || "–" };
      doc.font("R").fontSize(9.5);
      const h = Math.max(14, doc.heightOfString(cells.note, { width: cols[4].w - 8 })) + 6;
      if (doc.y + h > bottom()) {
        doc.addPage();
        header();
      }
      const y = doc.y;
      let x = X;
      for (const col of cols) {
        doc.font("R").fontSize(9.5).fill(INK).text(cells[col.k], x + 4, y + 1, {
          width: col.w - 8,
          align: "right" in col && col.right ? "right" : "left",
        });
        x += col.w;
      }
      doc.y = y + h;
      doc.moveTo(X, doc.y - 2).lineTo(X + W, doc.y - 2).lineWidth(0.5).strokeColor(LINE).stroke();
    }
    doc.font("B").fontSize(10).fill(INK).text(`Celkem ${c.company}: ${c.hours} h`, X, doc.y + 2, { width: W, align: "right" });
  }

  // patičky s číslem strany
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const h = doc.page.height;
    doc.page.margins.bottom = 0;
    doc.rect(0, h - 30, doc.page.width, 30).fill(INK);
    doc.font("R").fontSize(8.5).fill("#ffffff")
      .text(`Vyúčtování jeřábů – ${monthLabel(rep.month)}`, X, h - 19, { lineBreak: false })
      .text(`Strana ${i + 1} / ${range.count}`, X, h - 19, { width: W, align: "right", lineBreak: false });
  }
  doc.end();
  return done;
}

export async function GET(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Nepřihlášen." }, { status: 401 });
  const sp = req.nextUrl.searchParams;
  const month = isMonth(sp.get("mesic")) ? sp.get("mesic")! : pragueNow().date.slice(0, 7);
  const firma = sp.get("firma");
  const companyId = firma && /^[0-9a-f-]{36}$/i.test(firma) ? firma : null;
  try {
    const rep = await getBillingReport(month, companyId);
    const pdf = await renderPdf(rep, admin.email);
    const name = `vyuctovani-jerabu-${month}${companyId && rep.companies[0] ? "-" + slug(rep.companies[0].company) : ""}.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    console.error("export", e);
    return NextResponse.json({ error: "Export se nepodařilo vytvořit." }, { status: 500 });
  }
}
