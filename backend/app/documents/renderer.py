"""
Document rendering — Jinja2 HTML + a pluggable HTML→PDF engine.

PDF engine is env-toggled (`PDF_ENGINE`):
  auto        -> try WeasyPrint, fall back to xhtml2pdf (default; dev-safe on Windows)
  weasyprint  -> WeasyPrint only (best CSS fidelity; needs GTK/Pango native libs — use in Docker/Linux)
  xhtml2pdf   -> xhtml2pdf only (pure-Python, no native deps; limited CSS)

WeasyPrint is the recommended production engine; xhtml2pdf is the zero-native-deps
fallback so the monolith renders PDFs on a bare Windows dev box.
"""
from __future__ import annotations

import io
import logging

import jinja2

from app.core.config import settings

logger = logging.getLogger(__name__)

# autoescape so record data can't inject markup into the template
_jinja = jinja2.Environment(autoescape=True, undefined=jinja2.Undefined)


def render_html(template_str: str, context: dict) -> str:
    return _jinja.from_string(template_str).render(**context)


_PAGE_CSS = """
@page {{ size: {size} {orientation}; margin: 18mm 15mm; }}
body {{ font-family: 'Helvetica','Arial',sans-serif; font-size: 12px; color: #111; }}
"""


def _wrap_page_css(html: str, size: str, orientation: str) -> str:
    css = _PAGE_CSS.format(size=size or "A4", orientation=orientation or "portrait")
    return f"<style>{css}</style>\n{html}"


def _render_weasyprint(html: str) -> bytes:
    import weasyprint  # may raise on Windows without GTK/Pango
    return weasyprint.HTML(string=html).write_pdf()


def _render_xhtml2pdf(html: str) -> bytes:
    from xhtml2pdf import pisa
    buf = io.BytesIO()
    result = pisa.CreatePDF(src=html, dest=buf, encoding="utf-8")
    if result.err:
        raise RuntimeError(f"xhtml2pdf reported {result.err} error(s)")
    return buf.getvalue()


def html_to_pdf(html: str, page_size: str = "A4", orientation: str = "portrait") -> bytes:
    """Render HTML to PDF using the configured engine, with page CSS applied."""
    doc = _wrap_page_css(html, page_size, orientation)
    engine = (settings.PDF_ENGINE or "auto").lower()

    if engine in ("weasyprint", "auto"):
        try:
            return _render_weasyprint(doc)
        except Exception as e:
            if engine == "weasyprint":
                raise
            logger.warning("PDF: WeasyPrint unavailable (%s) — falling back to xhtml2pdf", e)

    return _render_xhtml2pdf(doc)


def active_engine() -> str:
    """Report which engine html_to_pdf would actually use right now (for /health)."""
    engine = (settings.PDF_ENGINE or "auto").lower()
    if engine == "xhtml2pdf":
        return "xhtml2pdf"
    try:
        import weasyprint  # noqa: F401
        return "weasyprint"
    except Exception:
        return "xhtml2pdf"
