"""Convert the night report from Markdown to DOCX with python-docx.

Usage: python3 md_to_docx.py <report.md> <report.docx>

Supports the subset the Reporter writes: headings (#, ##, ###), paragraphs, bullet and
numbered lists, fenced code blocks, pipe tables, images on their own line and inline
**bold**, `code` and [links](url). Image paths are relative to the Markdown file.

A table whose body cells hold only images is laid out as a picture strip, so a desktop
and a mobile screenshot sit side by side: portrait images get a narrow column and
landscape images share the rest of the page width.
"""

import re
import struct
import sys
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

CONTENT_WIDTH_CM = 16.0
MAX_IMAGE_HEIGHT_CM = 18.0
PORTRAIT_WIDTH_CM = 5.0
IMAGE_RE = re.compile(r"^!\[([^\]]*)\]\(([^)\s]+)\)$")
INLINE_RE = re.compile(r"(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))")


def png_ratio(path: Path) -> float:
    """Return width / height of a PNG, or 1.0 when the header cannot be read."""
    try:
        with path.open("rb") as file:
            header = file.read(24)
        width, height = struct.unpack(">II", header[16:24])
        return width / height if height else 1.0
    except (OSError, struct.error):
        return 1.0


def add_inline(paragraph, text: str) -> None:
    for part in INLINE_RE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            paragraph.add_run(part[2:-2]).bold = True
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(9.5)
        elif part.startswith("["):
            label = part[1 : part.index("]")]
            run = paragraph.add_run(label)
            run.font.color.rgb = RGBColor(0x1F, 0x4E, 0x99)
            run.underline = True
        else:
            paragraph.add_run(part)


def shade(cell, color: str) -> None:
    properties = cell._tc.get_or_add_tcPr()
    fill = OxmlElement("w:shd")
    fill.set(qn("w:val"), "clear")
    fill.set(qn("w:fill"), color)
    properties.append(fill)


def add_code(document, lines: list[str]) -> None:
    # A one-cell table gives the code block a background that Word keeps on page breaks.
    table = document.add_table(rows=1, cols=1)
    cell = table.cell(0, 0)
    shade(cell, "F3F4F6")
    paragraph = cell.paragraphs[0]
    for index, line in enumerate(lines):
        run = paragraph.add_run(line)
        run.font.name = "Consolas"
        run.font.size = Pt(8.5)
        if index < len(lines) - 1:
            run.add_break()
    document.add_paragraph()


def parse_row(line: str) -> list[str]:
    return [cell.strip() for cell in line.strip().strip("|").split("|")]


def image_widths(ratios: list[float]) -> list[float]:
    """Return widths in cm: portrait shots get a fixed narrow column, landscape ones share the rest."""
    gap = 0.3 * (len(ratios) - 1)
    widths = [min(PORTRAIT_WIDTH_CM, MAX_IMAGE_HEIGHT_CM * r) if r < 1 else 0.0 for r in ratios]
    landscape = [i for i, r in enumerate(ratios) if r >= 1]
    if landscape:
        share = (CONTENT_WIDTH_CM - gap - sum(widths)) / len(landscape)
        for i in landscape:
            widths[i] = min(share, MAX_IMAGE_HEIGHT_CM * ratios[i])
    return widths


def add_image_strip(document, cells: list[str], base: Path) -> None:
    images = []
    for cell in cells:
        match = IMAGE_RE.match(cell)
        images.append((match.group(1), base / match.group(2)))
    widths = image_widths([png_ratio(path) for _, path in images])
    table = document.add_table(rows=2, cols=len(images))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    for column, ((caption, path), width_cm) in enumerate(zip(images, widths)):
        width = Cm(width_cm)
        picture_cell = table.cell(0, column)
        picture_cell.width = width
        picture_cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
        if path.exists():
            picture_cell.paragraphs[0].add_run().add_picture(str(path), width=width)
        else:
            picture_cell.paragraphs[0].add_run(f"[нет файла: {path.name}]")
        table.cell(1, column).width = width
        caption_run = table.cell(1, column).paragraphs[0].add_run(caption)
        caption_run.italic = True
        caption_run.font.size = Pt(9)
    document.add_paragraph()


def add_table(document, rows: list[list[str]]) -> None:
    header, body = rows[0], rows[2:]
    table = document.add_table(rows=1 + len(body), cols=len(header))
    table.style = "Table Grid"
    for column, text in enumerate(header):
        cell = table.cell(0, column)
        shade(cell, "E5E7EB")
        add_inline(cell.paragraphs[0], text)
        for run in cell.paragraphs[0].runs:
            run.bold = True
    for row_index, row in enumerate(body, start=1):
        for column in range(len(header)):
            text = row[column] if column < len(row) else ""
            add_inline(table.cell(row_index, column).paragraphs[0], text)
    document.add_paragraph()


def convert(source: Path, target: Path) -> None:
    document = Document()
    section = document.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    for side in ("left_margin", "right_margin"):
        setattr(section, side, Cm(2.5))
    document.styles["Normal"].font.name = "Calibri"
    document.styles["Normal"].font.size = Pt(10.5)

    lines = source.read_text(encoding="utf-8").splitlines()
    base = source.parent
    index = 0
    while index < len(lines):
        line = lines[index]
        stripped = line.strip()
        if stripped.startswith("```"):
            block = []
            index += 1
            while index < len(lines) and not lines[index].strip().startswith("```"):
                block.append(lines[index])
                index += 1
            add_code(document, block)
        elif stripped.startswith("|"):
            rows = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                rows.append(parse_row(lines[index]))
                index += 1
            index -= 1
            body = rows[2:] if len(rows) > 2 else rows
            if body and all(IMAGE_RE.match(cell) for row in body for cell in row if cell):
                for row in body:
                    add_image_strip(document, [cell for cell in row if cell], base)
            elif len(rows) >= 2:
                add_table(document, rows)
        elif IMAGE_RE.match(stripped):
            add_image_strip(document, [stripped], base)
        elif stripped.startswith("#"):
            level = len(stripped) - len(stripped.lstrip("#"))
            text = stripped[level:].strip()
            # The first "#" is the document title, so "##" is the first heading level.
            heading_level = 0 if level == 1 else min(level - 1, 3)
            add_inline(document.add_heading("", level=heading_level), text)
        elif re.match(r"^\s*[-*] ", line):
            add_inline(document.add_paragraph(style="List Bullet"), re.sub(r"^\s*[-*] ", "", line))
        elif re.match(r"^\s*\d+\. ", line):
            add_inline(document.add_paragraph(style="List Number"), re.sub(r"^\s*\d+\. ", "", line))
        elif stripped and stripped != "---":
            paragraph_lines = [stripped]
            while (
                index + 1 < len(lines)
                and lines[index + 1].strip()
                and not re.match(r"^\s*(#|```|\||[-*] |\d+\. |!\[)", lines[index + 1])
            ):
                index += 1
                paragraph_lines.append(lines[index].strip())
            add_inline(document.add_paragraph(), " ".join(paragraph_lines))
        index += 1

    document.save(str(target))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python3 md_to_docx.py <report.md> <report.docx>")
    convert(Path(sys.argv[1]), Path(sys.argv[2]))
