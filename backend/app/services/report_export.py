from __future__ import annotations

import base64
import io
import re
from datetime import datetime
from html import escape
from typing import Any
from docx.oxml.ns import qn
from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt
from docx.shared import Pt, RGBColor
from openpyxl import Workbook
from openpyxl.drawing.image import Image as XLImage
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.worksheet.page import PageMargins
from docx.oxml import OxmlElement
from weasyprint import HTML


# ============================================================
# COMMON HELPERS
# ============================================================

def get_header_footer(parameters: dict | None) -> dict:
    """
    Safely read the Header/Footer configuration saved by
    ReportEditor.
    """

    parameters = parameters or {}

    config = parameters.get("header_footer") or {}

    header = config.get("header") or {}
    footer = config.get("footer") or {}

    return {
        "header": {
            "enabled": bool(header.get("enabled", False)),
            "logo": header.get("logo"),
            "logoPosition": header.get("logoPosition", "left"),
            "companyName": str(header.get("companyName") or ""),
            "reportTitle": str(header.get("reportTitle") or ""),
            "subtitle": str(header.get("subtitle") or ""),
        },
        "footer": {
            "enabled": bool(footer.get("enabled", False)),
            "left": str(footer.get("left") or ""),
            "center": str(footer.get("center") or ""),
            "right": str(footer.get("right") or ""),
            "showPageNumber": bool(
                footer.get("showPageNumber", True)
            ),
        },
    }


def generated_date() -> str:
    """
    Automatically generated at export time.
    """
    return datetime.now().strftime("%d-%b-%Y %H:%M")


def data_url_to_bytes(data_url: str | None) -> bytes | None:
    """
    Converts:

        data:image/png;base64,AAAA...

    into raw image bytes.
    """

    if not data_url:
        return None

    if not isinstance(data_url, str):
        return None

    if not data_url.startswith("data:"):
        return None

    try:
        _, encoded = data_url.split(",", 1)
        return base64.b64decode(encoded)
    except Exception:
        return None


def data_url_mime(data_url: str | None) -> str:
    if not data_url:
        return "image/png"

    match = re.match(
        r"data:([^;]+);base64,",
        data_url
    )

    return match.group(1) if match else "image/png"


def html_escape(value: Any) -> str:
    if value is None:
        return ""

    return escape(str(value))


# ============================================================
# PDF
# ============================================================

def generate_pdf(
    *,
    report_name: str,
    columns: list[str],
    rows: list[dict[str, Any]],
    parameters: dict | None = None,
) -> bytes:

    config = get_header_footer(parameters)

    header = config["header"]
    footer = config["footer"]

    date_text = generated_date()

    # --------------------------------------------------------
    # HEADER
    # --------------------------------------------------------
    header_left_html = ""
    header_center_html = ""
    header_right_html = ""

    if header["enabled"]:

        logo_position = header["logoPosition"] or "left"

        logo_html = ""
        if header["logo"]:
            logo_html = f'<img src="{header["logo"]}" class="report-logo" />'

        # logo goes into whichever slot is selected
        logo_in_left = logo_html if logo_position == "left" else ""
        logo_in_right = logo_html if logo_position == "right" else ""
        logo_in_center = logo_html if logo_position == "center" else ""

        header_left_html = f'<div class="report-header-left">{logo_in_left}</div>'
        header_right_html = f'<div class="report-header-right">{logo_in_right}</div>'

        header_center_html = f"""
        <div class="report-header-center">
            {logo_in_center}
            <div class="company-name">
                {html_escape(header["companyName"])}
            </div>
            <div class="report-title">
                {html_escape(header["reportTitle"] or report_name)}
            </div>
            <div class="report-subtitle">
                {html_escape(header["subtitle"])}
            </div>
        </div>
        """
    # --------------------------------------------------------
    # FOOTER
    # --------------------------------------------------------

    footer_html = ""

    if footer["enabled"]:

        page_html = ""

        if footer["showPageNumber"]:
            page_html = """
                <span>
                    Page <span class="page-number"></span>
                </span>
            """

        footer_left_html = f'<div class="report-footer-left">{html_escape(footer["left"])}</div>'

        footer_center_html = f'<div class="report-footer-center">{html_escape(footer["center"])}</div>'

        footer_right_html = f"""
        <div class="report-footer-right">
            {html_escape(footer["right"] or date_text)}
            {page_html}
        </div>
        """

    # --------------------------------------------------------
    # TABLE HEADER
    # --------------------------------------------------------

    header_cells = "".join(
        f"<th>{html_escape(col)}</th>"
        for col in columns
    )

    # --------------------------------------------------------
    # TABLE BODY
    # --------------------------------------------------------

    body_rows = []

    for row in rows:

        cells = []

        for column in columns:

            value = row.get(column)

            cells.append(
                f"<td>{html_escape(value)}</td>"
            )

        body_rows.append(
            "<tr>"
            + "".join(cells)
            + "</tr>"
        )

    # --------------------------------------------------------
    # HTML
    # --------------------------------------------------------

    html = f"""
    <!DOCTYPE html>

    <html>

    <head>

        <meta charset="UTF-8">

        <style>

        @page {{
            size: A4;

            margin:
                115px
                35px
                75px
                35px;

            @top-left {{
                content: element(report-header-left);
            }}

            @top-center {{
                content: element(report-header-center);
            }}

            @top-right {{
                content: element(report-header-right);
            }}

            @top-left-corner {{
                content: "";
            }}

           @bottom-left {{
                content: element(report-footer-left);
            }}

            @bottom-center {{
                content: element(report-footer-center);
            }}

            @bottom-right {{
                content: element(report-footer-right);
            }}
        }}

        body {{
            font-family: Arial, sans-serif;
            font-size: 10px;
            color: #1e293b;
        }}

        /* ==================================================
           REPEATING HEADER
           ================================================== */
        .report-header-left {{
            position: running(report-header-left);
        }}

        .report-header-right {{
            position: running(report-header-right);
        }}

        .report-header-center {{
            position: running(report-header-center);
            text-align: center;
            padding-bottom: 10px;
        }}

        .report-header-line {{
            border-top: 1px solid #dbe2ea;
            margin-top: 2px;
        }}

        .report-logo {{
            max-width: 100px;
            max-height: 55px;
        }}

        .company-name {{
            font-size: 18px;
            font-weight: bold;
            margin-top: 3px;
        }}

        .report-title {{
            font-size: 14px;
            font-weight: bold;
            margin-top: 3px;
        }}

        .report-subtitle {{
            font-size: 10px;
            color: #64748b;
            margin-top: 2px;
        }}

        .header-full-line {{
            border-top: 2px solid #334155;
            margin-top: -2px;
            margin-bottom: 30px;
        }}

        /* ==================================================
           REPEATING FOOTER
           ================================================== */

        .report-footer-left {{
            position: running(report-footer-left);
            padding-top: 7px;
            font-size: 9px;
            color: #64748b;
            text-align: left;
        }}

        .report-footer-center {{
            position: running(report-footer-center);
            padding-top: 7px;
            font-size: 9px;
            color: #64748b;
            text-align: center;
        }}

        .report-footer-right {{
            position: running(report-footer-right);
            padding-top: 7px;
            font-size: 9px;
            color: #64748b;
            text-align: right;
        }}

        .page-number::after {{
            content: counter(page);
        }}

        /* ==================================================
           TABLE
           ================================================== */

        table {{
            width: 100%;
            border-collapse: collapse;
        }}

        thead {{
            display: table-header-group;
        }}

        tr {{
            page-break-inside: avoid;
        }}

        th {{
            padding: 7px;

            border:
                1px solid #cbd5e1;

            background: #f1f5f9;

            font-weight: bold;

            text-align: left;
        }}

        td {{
            padding: 6px;

            border:
                1px solid #e2e8f0;
        }}

        </style>

    </head>

    <body>

        {header_left_html}

        {header_center_html}

        {header_right_html}

        <div class="header-full-line"></div>

        {footer_left_html}

        {footer_center_html}

        {footer_right_html}

        <table>

            <thead>
                <tr>
                    {header_cells}
                </tr>
            </thead>

            <tbody>
                {"".join(body_rows)}
            </tbody>

        </table>

    </body>

    </html>
    """

    return HTML(string=html).write_pdf()


# ============================================================
# DOCX
# ============================================================

def _force_black(run):
    """Force a run's text color to solid black at the XML level,
    overriding any inherited theme or style color."""
    rPr = run._r.get_or_add_rPr()
    # Remove any existing color element
    for tag in ("w:color",):
        el = rPr.find(qn(tag))
        if el is not None:
            rPr.remove(el)
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "000000")
    rPr.append(color)

def generate_docx(
    *,
    report_name: str,
    columns: list[str],
    rows: list[dict[str, Any]],
    parameters: dict | None = None,
) -> bytes:

    config = get_header_footer(parameters)

    header = config["header"]
    footer = config["footer"]

    document = Document()

    section = document.sections[0]

    # --------------------------------------------------------
    # PAGE SIZE / MARGINS
    # --------------------------------------------------------

    section.top_margin = Inches(1.1)
    section.bottom_margin = Inches(0.75)
    section.left_margin = Inches(0.5)
    section.right_margin = Inches(0.5)

    # --------------------------------------------------------
    # HEADER
    # --------------------------------------------------------

    if header["enabled"]:

        header_obj = section.header

        # Clear default empty paragraph
        header_obj.paragraphs[0].text = ""

        # 2-column table: logo | text — keeps them on the same line
        header_table = header_obj.add_table(rows=1, cols=2, width=Inches(7.5))
        header_table.autofit = False

        logo_cell = header_table.rows[0].cells[0]
        text_cell = header_table.rows[0].cells[1]

        logo_cell.width = Inches(1.2)
        text_cell.width = Inches(6.3)

        # ── Logo ──
        if header["logo"]:
            image_bytes = data_url_to_bytes(header["logo"])
            if image_bytes:
                image_stream = io.BytesIO(image_bytes)
                p = logo_cell.paragraphs[0]
                run = p.add_run()
                run.add_picture(image_stream, width=Inches(0.9))

        # ── Text (company name / title / subtitle) ──

        p = text_cell.paragraphs[0]
        p.style = document.styles["Normal"]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER

        r = p.add_run(header["companyName"])
        r.bold = True
        r.font.size = Pt(15)
        r.font.name = "Arial"
        _force_black(r)

        p2 = text_cell.add_paragraph()
        p2.style = document.styles["Normal"]
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER

        r2 = p2.add_run(header["reportTitle"] or report_name)
        r2.bold = True
        r2.font.size = Pt(12)
        r2.font.name = "Arial"
        _force_black(r2)

        if header["subtitle"]:
            p3 = text_cell.add_paragraph()
            p3.style = document.styles["Normal"]
            p3.alignment = WD_ALIGN_PARAGRAPH.CENTER

            r3 = p3.add_run(header["subtitle"])
            r3.font.size = Pt(9)
            r3.font.name = "Arial"
            _force_black(r3)

        
    # --------------------------------------------------------
    # FOOTER
    # --------------------------------------------------------

    if footer["enabled"]:

        footer_obj = section.footer

        table = footer_obj.add_table(
            rows=1,
            cols=3,
            width=Inches(7.5)
        )

        cells = table.rows[0].cells

        cells[0].text = footer["left"]
        cells[1].text = footer["center"]

        right_text = (
            footer["right"]
            or generated_date()
        )

        if footer["showPageNumber"]:
            right_text += "   |   Page "

        cells[2].text = right_text

        cells[0].paragraphs[0].alignment = (
            WD_ALIGN_PARAGRAPH.LEFT
        )

        cells[1].paragraphs[0].alignment = (
            WD_ALIGN_PARAGRAPH.CENTER
        )

        cells[2].paragraphs[0].alignment = (
            WD_ALIGN_PARAGRAPH.RIGHT
        )

        # Add dynamic page number
        if footer["showPageNumber"]:

            paragraph = cells[2].paragraphs[0]

            run = paragraph.add_run()

            fld_begin = run._r.get_or_add_rPr()

            # Word page fields are added using XML.
            from docx.oxml import OxmlElement

            fldChar1 = OxmlElement(
                "w:fldChar"
            )

            fldChar1.set(
                "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}fldCharType",
                "begin"
            )

            instrText = OxmlElement(
                "w:instrText"
            )

            instrText.set(
                "{http://www.w3.org/XML/1998/namespace}space",
                "preserve"
            )

            instrText.text = " PAGE "

            fldChar2 = OxmlElement(
                "w:fldChar"
            )

            fldChar2.set(
                "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}fldCharType",
                "end"
            )

            run._r.append(fldChar1)
            run._r.append(instrText)
            run._r.append(fldChar2)

    # --------------------------------------------------------
    # REPORT TITLE
    # --------------------------------------------------------

    

    # --------------------------------------------------------
    # TABLE
    # --------------------------------------------------------

    table = document.add_table(
        rows=1,
        cols=len(columns)
    )

    table.style = "Table Grid"

    # Header
    for index, column in enumerate(columns):

        cell = table.rows[0].cells[index]

        cell.text = str(column)

        for paragraph in cell.paragraphs:

            for run in paragraph.runs:
                run.bold = True

    # Data
    for row in rows:

        cells = table.add_row().cells

        for index, column in enumerate(columns):

            value = row.get(column, "")

            cells[index].text = (
                "" if value is None
                else str(value)
            )

    output = io.BytesIO()

    document.save(output)

    return output.getvalue()


# ============================================================
# EXCEL
# ============================================================

def generate_excel(
    *,
    report_name: str,
    columns: list[str],
    rows: list[dict[str, Any]],
    parameters: dict | None = None,
) -> bytes:

    config = get_header_footer(parameters)

    header = config["header"]
    footer = config["footer"]

    workbook = Workbook()

    sheet = workbook.active

    sheet.title = (
        report_name[:31]
        if report_name
        else "Report"
    )

    # --------------------------------------------------------
    # HEADER ROWS
    # --------------------------------------------------------

    current_row = 1

    if header["enabled"]:

        if header["logo"]:

            image_bytes = data_url_to_bytes(
                header["logo"]
            )

            if image_bytes:

                image_stream = io.BytesIO(
                    image_bytes
                )

                image = XLImage(
                    image_stream
                )

                image.width = 110
                image.height = 55

                image.anchor = "A1"

                sheet.add_image(image)

        sheet.cell(
            row=1,
            column=3,
            value=header["companyName"]
        )

        sheet.cell(
            row=2,
            column=3,
            value=(
                header["reportTitle"]
                or report_name
            )
        )

        sheet.cell(
            row=3,
            column=3,
            value=header["subtitle"]
        )

        for row in range(1, 4):

            sheet.row_dimensions[row].height = (
                22
            )

        current_row = 5

        # These rows repeat when Excel prints
        sheet.print_title_rows = "1:5"

    # --------------------------------------------------------
    # TABLE HEADER
    # --------------------------------------------------------

    header_row = current_row

    for column_index, column in enumerate(
        columns,
        start=1
    ):

        cell = sheet.cell(
            row=header_row,
            column=column_index,
            value=column
        )

        cell.font = Font(
            bold=True
        )

        cell.fill = PatternFill(
            "solid",
            fgColor="E2E8F0"
        )

        cell.alignment = Alignment(
            horizontal="center"
        )

    # --------------------------------------------------------
    # DATA
    # --------------------------------------------------------

    for row_index, row in enumerate(
        rows,
        start=header_row + 1
    ):

        for column_index, column in enumerate(
            columns,
            start=1
        ):

            sheet.cell(
                row=row_index,
                column=column_index,
                value=row.get(column)
            )

    # --------------------------------------------------------
    # COLUMN WIDTH
    # --------------------------------------------------------

    for column_cells in sheet.columns:

        max_length = 0

        column_letter = (
            column_cells[0].column_letter
        )

        for cell in column_cells:

            value = (
                ""
                if cell.value is None
                else str(cell.value)
            )

            max_length = max(
                max_length,
                len(value)
            )

        sheet.column_dimensions[
            column_letter
        ].width = min(
            max(max_length + 2, 10),
            40
        )

    # --------------------------------------------------------
    # EXCEL PRINT HEADER / FOOTER
    # --------------------------------------------------------

    if header["enabled"]:

        sheet.oddHeader.center.text = (
            header["companyName"]
            or header["reportTitle"]
            or report_name
        )

    if footer["enabled"]:

        sheet.oddFooter.left.text = (
            footer["left"]
        )

        sheet.oddFooter.center.text = (
            footer["center"]
        )

        right_footer = (
            footer["right"]
            or generated_date()
        )

        if footer["showPageNumber"]:
            right_footer += "    Page &P of &N"

        sheet.oddFooter.right.text = (
            right_footer
        )

    # --------------------------------------------------------
    # PRINT SETTINGS
    # --------------------------------------------------------

    sheet.page_setup.orientation = (
        "landscape"
    )

    sheet.page_setup.paperSize = (
        sheet.PAPERSIZE_A4
    )

    sheet.sheet_properties.pageSetUpPr.fitToPage = True

    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 0

    sheet.page_margins = PageMargins(
        left=0.25,
        right=0.25,
        top=0.75,
        bottom=0.65,
        header=0.3,
        footer=0.3,
    )

    # --------------------------------------------------------
    # OUTPUT
    # --------------------------------------------------------

    output = io.BytesIO()

    workbook.save(output)

    return output.getvalue()