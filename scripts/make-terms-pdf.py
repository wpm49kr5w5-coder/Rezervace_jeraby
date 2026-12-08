"""Vygeneruje public/podminky-rezervace.pdf (spustit: python3 scripts/make-terms-pdf.py)."""
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import ParagraphStyle

F = "/usr/share/fonts/truetype/liberation/"
pdfmetrics.registerFont(TTFont("Sans", F + "LiberationSans-Regular.ttf"))
pdfmetrics.registerFont(TTFont("Sans-Bold", F + "LiberationSans-Bold.ttf"))
RED = colors.HexColor("#d60008"); BLK = colors.HexColor("#111111"); GREY = colors.HexColor("#5c5c5c")

body = ParagraphStyle("b", fontName="Sans", fontSize=10.5, leading=15, textColor=BLK, spaceAfter=5)
h2 = ParagraphStyle("h2", fontName="Sans-Bold", fontSize=12.5, leading=16, textColor=BLK, spaceBefore=12, spaceAfter=5)
title = ParagraphStyle("t", fontName="Sans-Bold", fontSize=22, leading=26, textColor=BLK, spaceAfter=4)
small = ParagraphStyle("s", fontName="Sans", fontSize=9, leading=12, textColor=GREY)

def deco(c, d):
    w, h = A4
    c.setFillColor(RED); c.rect(0, h - 22 * mm, w, 22 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white); c.setFont("Sans-Bold", 13); c.drawString(20 * mm, h - 13.5 * mm, "ONLINE REZERVACE JEŘÁBŮ")
    c.setFillColor(BLK); c.rect(0, 0, w, 12 * mm, stroke=0, fill=1)
    c.setFillColor(colors.white); c.setFont("Sans", 8.5)
    c.drawString(20 * mm, 4.8 * mm, "Podmínky rezervace jeřábů")
    c.drawRightString(w - 20 * mm, 4.8 * mm, f"Strana {d.page}")

doc = BaseDocTemplate("public/podminky-rezervace.pdf", pagesize=A4, title="Podmínky rezervace jeřábů",
                      author="Online rezervace jeřábů", leftMargin=20 * mm, rightMargin=20 * mm, topMargin=34 * mm, bottomMargin=22 * mm)
doc.addPageTemplates([PageTemplate(frames=[Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="f")], onPage=deco)])

P = lambda t, s=body: Paragraph(t, s)
story = [
    P("Podmínky rezervace jeřábů", title),
    P("Tyto podmínky platí pro všechny rezervace jeřábů J1–J4 podané prostřednictvím systému Online rezervace jeřábů. "
      "Odesláním žádosti o rezervaci uživatel potvrzuje, že se s nimi seznámil a souhlasí s nimi.", small),
    Spacer(1, 4),
    P("1. Závaznost a zrušení rezervace", h2),
    P("1.1 Rezervace se stává závaznou okamžikem jejího potvrzení (schválení) provozovatelem. O potvrzení je uživatel informován e-mailem."),
    P("1.2 Uživatel může potvrzenou rezervaci bezplatně zrušit nejpozději 1 den (24 hodin) před sjednaným začátkem rezervace, a to e-mailem nebo telefonicky u provozovatele."),
    P("1.3 Při pozdějším zrušení nebo nevyužití rezervace bude uživateli vyúčtována blokace jeřábu v rozsahu celé rezervované doby podle sazeb uvedených v čl. 4."),
    P("2. Navádění jeřábu", h2),
    P("2.1 Navádět jeřáb při manipulaci s břemeny smí pouze osoba s platným vazačským průkazem, která prošla školením signalisty na této zakázce."),
    P("2.2 Uživatel odpovídá za to, že jeho pracovníci tuto podmínku splňují, a na vyžádání obsluhy jeřábu nebo stavbyvedoucího předloží příslušné doklady."),
    P("3. Porušení podmínek navádění", h2),
    P("3.1 V případě porušení čl. 2 bude obsluha jeřábu instruována k přerušení prací a manipulace s břemeny. Práce budou obnoveny až po převzetí navádění oprávněnou osobou."),
    P("3.2 Doba přerušení se započítává do rezervované doby a uživateli se nevrací."),
    P("4. Ceny pronájmu jeřábnických prací", h2),
]
rows = [["Jeřáb", "Položka", "MJ", "Množství", "Cena za MJ"],
        ["J1", "hodinový nájem jeřábu Liebherr 200EC-H10", "hod", "1", "1 024,40 Kč"],
        ["J2", "hodinový nájem jeřábu Liebherr 280EC-H12", "hod", "1", "1 104,40 Kč"],
        ["J3", "hodinový nájem jeřábu Liebherr 110EC-B6", "hod", "1", "938,80 Kč"],
        ["J4", "hodinový nájem jeřábu Liebherr 140EC-H6", "hod", "1", "972,00 Kč"]]
t = Table(rows, colWidths=[16 * mm, 86 * mm, 14 * mm, 20 * mm, 34 * mm])
t.setStyle(TableStyle([
    ("FONT", (0, 0), (-1, -1), "Sans", 10), ("FONT", (0, 0), (-1, 0), "Sans-Bold", 9.5),
    ("FONT", (0, 1), (0, -1), "Sans-Bold", 10),
    ("BACKGROUND", (0, 0), (-1, 0), BLK), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("ALIGN", (2, 0), (-1, -1), "RIGHT"), ("ALIGN", (2, 0), (2, -1), "CENTER"),
    ("LINEBELOW", (0, 1), (-1, -1), 0.5, colors.HexColor("#dcdcdc")),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ("LINEBEFORE", (0, 1), (0, -1), 3, RED),
]))
story += [t, Spacer(1, 6), P("Ceny jsou uvedeny v Kč bez DPH.", small)]
doc.build(story)

# Vložená kopie pro přílohu e-mailu (funguje i na serverless bez přístupu k public/)
import base64
with open("public/podminky-rezervace.pdf", "rb") as fh:
    b64 = base64.b64encode(fh.read()).decode()
with open("src/lib/email/terms-pdf.ts", "w") as fh:
    fh.write("// Vygenerováno skriptem scripts/make-terms-pdf.py – neupravujte ručně.\n")
    fh.write("export const TERMS_PDF_FILENAME = \"Podminky-rezervace-jerabu.pdf\";\n")
    fh.write(f"export const TERMS_PDF_BASE64 =\n  \"{b64}\";\n")
