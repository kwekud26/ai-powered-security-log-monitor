"""Branded, bounded report exports derived from a session read model."""

import csv
import json
import re
from collections import Counter
from datetime import UTC, datetime
from html import escape
from io import BytesIO, StringIO
from threading import BoundedSemaphore
from typing import Literal

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from PIL import Image as Raster
from PIL import ImageDraw, ImageFont
from pydantic import BaseModel, ConfigDict, Field
from reportlab.lib.colors import HexColor, white
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (
    Image,
    LongTable,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    TableStyle,
)

from sentinelwatch.domain import summarize
from sentinelwatch.workspace import Query

REPORTS = {
    "executive": "Executive Security Summary",
    "operations": "SOC Operations Report",
    "incident": "Incident Investigation Report",
    "detection": "Threat Detection Report",
    "authentication": "Authentication Security Report",
    "coverage": "MITRE ATT&CK Coverage Report",
    "events": "Security Event Analysis",
    "comprehensive": "Comprehensive Security Assessment",
}
SECTIONS = (
    "Summary",
    "Metrics",
    "Detections",
    "Incidents",
    "Authentication",
    "Coverage",
    "Events",
    "Sources",
    "Recommendations",
    "Limitations",
    "References",
)
SECTIONS_BY_KIND = {
    "executive": (
        "Summary",
        "Metrics",
        "Incidents",
        "Recommendations",
        "Limitations",
        "References",
    ),
    "operations": ("Summary", "Metrics", "Detections", "Sources", "Recommendations", "Limitations"),
    "incident": ("Summary", "Incidents", "Detections", "Events", "Recommendations", "Limitations"),
    "detection": (
        "Summary",
        "Metrics",
        "Detections",
        "Recommendations",
        "Limitations",
        "References",
    ),
    "authentication": ("Summary", "Authentication", "Detections", "Limitations", "References"),
    "coverage": ("Summary", "Coverage", "Recommendations", "Limitations", "References"),
    "events": ("Summary", "Events", "Sources", "Limitations"),
    "comprehensive": SECTIONS,
}
FORMATS = {
    "pdf": ("pdf", "application/pdf"),
    "docx": ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "csv": ("csv", "text/csv"),
    "json": ("json", "application/json"),
}
DISCLAIMER = "Synthetic educational exercise. Findings require corroboration."
MAX_BYTES = 2 * 1024 * 1024
MAX_DOCUMENT_ROWS = 18
RENDER_SLOT = BoundedSemaphore(1)
NAVY, BLUE, MINT, PALE = "#14243a", "#16749e", "#167968", "#eaf4f9"


class ReportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    kind: Literal[
        "executive",
        "operations",
        "incident",
        "detection",
        "authentication",
        "coverage",
        "events",
        "comprehensive",
    ]
    format: Literal["pdf", "docx", "csv", "json"] = "pdf"
    organization: str = Field(default="", max_length=100)
    title: str = Field(default="", max_length=100)
    sections: (
        list[
            Literal[
                "Summary",
                "Metrics",
                "Detections",
                "Incidents",
                "Authentication",
                "Coverage",
                "Events",
                "Sources",
                "Recommendations",
                "Limitations",
                "References",
            ]
        ]
        | None
    ) = Field(default=None, max_length=len(SECTIONS))
    filters: Query = Field(default_factory=Query)
    incident_id: str = Field(default="", max_length=20)
    selected_ids: list[str] = Field(default_factory=list, max_length=50)


def clean(value: str) -> str:
    return " ".join("".join(c for c in value if c.isprintable() or c.isspace()).split())


def build(request: ReportRequest, view: dict) -> dict:
    kind = request.kind
    events, alerts, incidents = (view[k] for k in ("events", "alerts", "incidents"))
    if kind == "authentication":
        events = [e for e in events if e["category"] in {"Authentication", "Linux", "Windows"}]
    if request.incident_id:
        incidents = [i for i in incidents if i["id"] == request.incident_id]
        if not incidents:
            raise ValueError("Choose an incident available in the current filtered view.")
        references = {key for row in incidents for key in row["alert"]["event_ids"]}
        events = [row for row in events if row["id"] in references]
        alerts = [i["alert"] for i in incidents]
    if request.selected_ids:
        selected = set(request.selected_ids)
        events = [e for e in events if e["id"] in selected]
        if len(events) != len(selected):
            raise ValueError("Select events from the current filtered view.")
    if kind == "authentication" or request.selected_ids:
        ids = {e["id"] for e in events}
        alerts = [a for a in alerts if ids.intersection(a["event_ids"])]
        incidents = [i for i in incidents if ids.intersection(i["alert"]["event_ids"])]
    stats = summarize(events, alerts, incidents)
    technique_counts = Counter(a["technique"]["id"] for a in alerts if a["technique"])
    source_last = {}
    for event in events:
        source = event["source"]
        source_last[source] = max(source_last.get(source, ""), event["time"])
    labels = SECTIONS_BY_KIND[kind] if request.sections is None else tuple(request.sections)
    if not labels:
        raise ValueError("Select at least one report section.")
    event_rows = [
        (e["id"], e["time"], e["source"], e["ip"], e["host"], e["action"]) for e in events
    ]
    sections = {
        "Summary": (
            (
                f"The selected scope contains {len(events)} events, {len(alerts)} matching "
                f"alerts, and {len(incidents)} related incidents.",
                "Check the triggering evidence and confirm ownership before prioritizing work.",
            ),
            (),
            (),
        ),
        "Metrics": (
            (),
            ("Metric", "Value"),
            [
                ("Events analyzed", stats["events"]),
                ("Active incidents", stats["active"]),
                ("Critical alerts", stats["critical"]),
                ("High alerts", stats["high"]),
                ("Mean detection delay (s)", stats["detection_seconds"]),
                ("Mean first response (s)", stats["response_seconds"]),
            ],
        ),
        "Detections": (
            ("Severity describes the scenario's triage priority. Each entry is a rule match.",),
            ("Rule", "Severity", "Asset", "Evidence IDs", "Technique"),
            [
                (
                    a["title"],
                    a["severity"],
                    a["asset"],
                    ", ".join(a["event_ids"]),
                    a["technique"]["id"] if a["technique"] else "",
                )
                for a in alerts
            ],
        ),
        "Incidents": (
            (),
            ("ID", "Status", "Severity", "Analyst", "Evidence and resolution"),
            [
                (
                    i["id"],
                    i["status"],
                    i["severity"],
                    i["assignee"],
                    ", ".join(i["alert"]["event_ids"])
                    + ". "
                    + i["resolution"]
                    + " "
                    + " ".join(n["text"] for n in i["notes"][-3:]),
                )
                for i in incidents
            ],
        ),
        "Authentication": (
            ("Counts describe the selected fixture's authentication activity.",),
            ("Outcome", "Events"),
            stats["authentication"],
        ),
        "Coverage": (
            ("Coverage is limited to the listed rules and examples.",),
            ("Technique", "Name", "Enabled", "Observed alerts", "Reference"),
            [
                (
                    c["id"],
                    c["name"],
                    "Yes" if c["enabled"] else "No",
                    technique_counts[c["id"]],
                    c["url"],
                )
                for c in view["coverage"]
            ],
        ),
        "Events": (
            (),
            ("Event", "UTC timestamp", "Source", "Source IP", "Asset", "Description"),
            event_rows,
        ),
        "Sources": (
            (),
            ("Source", "Events", "Most recent", "Simulated status"),
            [
                (source, count, source_last[source], "Observed")
                for source, count in stats["source_counts"]
            ],
        ),
        "Recommendations": (
            tuple(dict.fromkeys(a["response"] for a in alerts[:8]))
            or ("Review the selected scope for data quality and confirm known baselines.",),
            (),
            (),
        ),
        "Limitations": (
            (
                DISCLAIMER,
                "This offline model has no live endpoint, identity-provider "
                "or cloud visibility. Detection coverage is limited to the sample rules.",
            ),
            (),
            (),
        ),
        "References": (
            (
                "MITRE ATT&CK Enterprise: https://attack.mitre.org/matrices/enterprise/",
                "NIST incident response guidance: https://csrc.nist.gov/pubs/sp/800/61/r3/final",
            ),
            (),
            (),
        ),
    }
    parts = [
        {
            "heading": heading,
            "text": sections[heading][0],
            "columns": sections[heading][1],
            "rows": sections[heading][2],
        }
        for heading in SECTIONS
        if heading in labels
    ]
    return {
        "kind": kind,
        "title": clean(request.title) or REPORTS[kind],
        "organization": clean(request.organization),
        "generated": datetime.now(UTC).isoformat(),
        "start": view["start"],
        "end": view["end"],
        "disclaimer": DISCLAIMER,
        "sections": parts,
        "chart": stats["severity"] if "Metrics" in labels else {},
    }


def _png(report: dict, logo=False) -> bytes:
    if logo:
        image = Raster.new("RGB", (156, 156), NAVY)
        draw = ImageDraw.Draw(image)
        draw.line(
            [
                (78, 24),
                (120, 42),
                (120, 79),
                (103, 110),
                (78, 128),
                (53, 110),
                (36, 79),
                (36, 42),
                (78, 24),
            ],
            "#53c8f5",
            width=6,
            joint="curve",
        )
        draw.line(
            [(43, 76), (63, 76), (72, 57), (83, 95), (94, 76), (112, 76)],
            "white",
            width=4,
            joint="curve",
        )
    else:
        values = report["chart"]
        image = Raster.new("RGB", (940, len(values) * 40 + 10), "#ecf4f9")
        draw = ImageDraw.Draw(image)
        font = ImageFont.load_default(size=22)
        maximum = max(values.values(), default=0) or 1
        for index, (label, count) in enumerate(values.items()):
            y = 8 + index * 40
            draw.text((12, y), label, NAVY, font=font)
            w = round(count * 600 / maximum)
            if w:
                draw.rectangle((190, y + 3, 190 + w, y + 29), fill=BLUE)
            draw.text((815, y), str(count), NAVY, font=font)
    dest = BytesIO()
    image.save(dest, format="PNG")
    return dest.getvalue()


def _caption(report: dict) -> tuple[str, ...]:
    return (
        *((f"Prepared for {report['organization']}",) if report["organization"] else ()),
        f"Generated {report['generated'][:19]} UTC",
        f"Selected range {report['start'][:19]} to {report['end'][:19]} UTC",
        report["disclaimer"],
    )


def _plain(value) -> str:
    return "" if value is None else str(value)


def _pdf(report: dict) -> bytes:
    dest = BytesIO()
    logo = _png(report, logo=True)
    doc = SimpleDocTemplate(
        dest,
        title=report["title"],
        author="SentinelWatch",
        leftMargin=48,
        rightMargin=48,
        topMargin=64,
        bottomMargin=51,
    )
    normal = ParagraphStyle(
        "body",
        fontName="Helvetica",
        fontSize=10,
        leading=14,
        spaceAfter=8,
        textColor=HexColor(NAVY),
    )
    title = ParagraphStyle(
        "title", parent=normal, fontName="Helvetica-Bold", fontSize=27, leading=31, spaceAfter=16
    )
    heading = ParagraphStyle(
        "heading",
        parent=normal,
        fontName="Helvetica-Bold",
        fontSize=16,
        leading=20,
        spaceBefore=12,
        keepWithNext=True,
    )
    cell = ParagraphStyle("cell", parent=normal, fontSize=8, leading=11, spaceAfter=0)
    column = ParagraphStyle("column", parent=cell, fontName="Helvetica-Bold", textColor=white)
    label = ParagraphStyle("page", parent=normal, alignment=TA_RIGHT)
    flow = [
        Spacer(1, 85 if report["kind"] == "comprehensive" else 12),
        Image(BytesIO(logo), width=60, height=60, hAlign="LEFT"),
        Spacer(1, 14),
        Paragraph("SentinelWatch", heading),
        Paragraph(escape(report["title"]), title),
    ]
    flow.extend(Paragraph(escape(line), normal) for line in _caption(report))
    if report["kind"] == "comprehensive":
        flow.append(PageBreak())
    for section in report["sections"]:
        flow.append(Paragraph(escape(section["heading"]), heading))
        flow.extend(Paragraph(escape(text), normal) for text in section["text"])
        if section["heading"] == "Metrics" and report["chart"]:
            flow.append(Paragraph("Alerts by severity", normal))
            flow.append(Image(BytesIO(_png(report)), width=480, height=112, hAlign="LEFT"))
        if section["columns"]:
            rows = [[Paragraph(escape(c), column) for c in section["columns"]]]
            rows.extend(
                [Paragraph(escape(_plain(v)), cell) for v in row]
                for row in section["rows"][:MAX_DOCUMENT_ROWS]
            )
            table = LongTable(
                rows, colWidths=[doc.width / len(rows[0])] * len(rows[0]), repeatRows=1
            )
            table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), HexColor(NAVY)),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [white, HexColor(PALE)]),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            flow.extend((table, Spacer(1, 8)))
            if len(section["rows"]) > MAX_DOCUMENT_ROWS:
                flow.append(
                    Paragraph(
                        f"Showing {MAX_DOCUMENT_ROWS} of {len(section['rows'])} "
                        "rows. Use CSV or JSON for the full selection.",
                        normal,
                    )
                )

    def decorate(canvas, page):
        width, height = page.pagesize
        canvas.drawImage(ImageReader(BytesIO(logo)), 48, height - 43, width=18, height=18)
        canvas.setFont("Helvetica-Bold", 9)
        canvas.setFillColor(HexColor(NAVY))
        canvas.drawString(73, height - 37, "SentinelWatch  /  Security operations")
        canvas.setStrokeColor(HexColor(BLUE))
        canvas.line(48, height - 49, width - 48, height - 49)
        canvas.line(48, 39, width - 48, 39)
        canvas.setFont("Helvetica", 8)
        canvas.drawString(48, 25, "Synthetic data  /  Educational assessment")
        number = Paragraph(f"Page {canvas.getPageNumber()}", label)
        number.wrapOn(canvas, 66, 18)
        number.drawOn(canvas, width - 114, 19)

    doc.build(flow, onFirstPage=decorate, onLaterPages=decorate)
    return dest.getvalue()


def _word(report: dict) -> bytes:
    doc = Document()
    doc.core_properties.author = "SentinelWatch"
    doc.core_properties.last_modified_by = "SentinelWatch"
    doc.core_properties.title = report["title"]
    doc.core_properties.created = datetime.fromisoformat(report["generated"])
    doc.core_properties.modified = doc.core_properties.created
    for style_name, points, color in (
        ("Normal", 11, NAVY),
        ("Title", 29, NAVY),
        ("Heading 1", 17, BLUE),
        ("Caption", 9, MINT),
    ):
        style = doc.styles[style_name]
        style.font.name = "Calibri"
        style.font.size = Pt(points)
        style.font.color.rgb = RGBColor.from_string(color[1:])
    section = doc.sections[0]
    section.left_margin = section.right_margin = Inches(0.75)
    logo = _png(report, logo=True)
    header = section.header.paragraphs[0]
    header.add_run().add_picture(BytesIO(logo), width=Inches(0.22))
    header.add_run("   SentinelWatch / Security operations").bold = True
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    footer.add_run("Synthetic data / Educational assessment / Page ")
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    footer._p.append(field)
    logo_para = doc.add_paragraph()
    if report["kind"] == "comprehensive":
        logo_para.paragraph_format.space_before = Pt(100)
    logo_para.add_run().add_picture(BytesIO(logo), width=Inches(0.83))
    doc.add_paragraph("SentinelWatch", "Caption")
    doc.add_paragraph(report["title"], "Title")
    for line in _caption(report):
        doc.add_paragraph(line)
    if report["kind"] == "comprehensive":
        doc.add_page_break()
    for part in report["sections"]:
        doc.add_heading(part["heading"], level=1)
        for line in part["text"]:
            doc.add_paragraph(line)
        if part["heading"] == "Metrics" and report["chart"]:
            doc.add_paragraph("Alerts by severity", "Caption")
            doc.add_picture(BytesIO(_png(report)), width=Inches(6.7))
        if not part["columns"]:
            continue
        table = doc.add_table(rows=0, cols=len(part["columns"]))
        table.style = "Table Grid"
        for i, row in enumerate([part["columns"], *part["rows"][:MAX_DOCUMENT_ROWS]]):
            target = table.add_row()
            target._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
            if i == 0:
                target._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
            for cell, value in zip(target.cells, row, strict=True):
                if i == 0 or i % 2 == 0:
                    shade = OxmlElement("w:shd")
                    shade.set(qn("w:fill"), (NAVY if i == 0 else PALE)[1:])
                    cell._tc.get_or_add_tcPr().append(shade)
                run = cell.paragraphs[0].add_run(_plain(value))
                run.font.size = Pt(9)
                if i == 0:
                    run.bold = True
                    run.font.color.rgb = RGBColor(255, 255, 255)
        if len(part["rows"]) > MAX_DOCUMENT_ROWS:
            doc.add_paragraph(
                f"Showing {MAX_DOCUMENT_ROWS} of {len(part['rows'])} rows. "
                "Use CSV or JSON for the full selection.",
                "Caption",
            )
    dest = BytesIO()
    doc.save(dest)
    return dest.getvalue()


def csv_literal(value):
    if isinstance(value, str) and value.lstrip().startswith(tuple("=+-@＝＋－＠")):
        return "'" + value
    return value


def _csv(report: dict) -> bytes:
    dest = StringIO(newline="")
    writer = csv.writer(dest)
    writer.writerow(("section", "row", "field", "value"))
    for field in ("title", "organization", "generated", "start", "end", "disclaimer"):
        writer.writerow(("Report", 0, field, csv_literal(report[field])))
    for part in report["sections"]:
        for i, line in enumerate(part["text"], 1):
            writer.writerow((part["heading"], i, "Narrative", csv_literal(line)))
        for i, row in enumerate(part["rows"], 1):
            for field, value in zip(part["columns"], row, strict=True):
                writer.writerow((part["heading"], i, field, csv_literal(value)))
    return dest.getvalue().encode("utf-8-sig")


def render(report: dict, format_name: str) -> tuple[bytes, str, str]:
    renderers = {
        "pdf": _pdf,
        "docx": _word,
        "csv": _csv,
        "json": lambda item: json.dumps(item, ensure_ascii=False).encode(),
    }
    if not RENDER_SLOT.acquire(blocking=False):
        raise RuntimeError("A report is already rendering. Try again in a few seconds.")
    try:
        data = renderers[format_name](report)
    finally:
        RENDER_SLOT.release()
    if len(data) > MAX_BYTES:
        raise ValueError("This report exceeds 2 MiB. Narrow your filters and try again.")
    suffix, mime = FORMATS[format_name]
    slug = re.sub(r"[^a-z0-9-]", "-", report["kind"].lower()).strip("-")
    return data, mime, f"sentinelwatch-{slug}.{suffix}"
