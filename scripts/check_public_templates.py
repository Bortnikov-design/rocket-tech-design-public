"""Check the downloadable Dark and Light decks. Run with python3 scripts/check_public_templates.py."""
import argparse
import math
import posixpath
import re
import shutil
import subprocess
import sys
import unicodedata
from collections import Counter
from pathlib import Path
from typing import NamedTuple
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

from design_examples import compositions
from reference_catalog import NS
from tokens import load as load_tokens

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "inbox/template-release"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
TOKENS = load_tokens()
WIDTH, HEIGHT = (TOKENS["meta"]["slide"][key] for key in ("width", "height"))
GRID = TOKENS["grid"]
SAFE = (GRID["margin_x"], GRID["margin_top"], WIDTH - GRID["margin_x"], HEIGHT - GRID["margin_bottom"])
FOOTER_ZONE = 960
PPTX_ROUNDING = 0.001  # DrawingML rounds frame coordinates to whole EMUs.
PDF_GLYPH_ROUNDING = 1.01  # Font overhang plus PDF coordinate rounding.
PAGINATION_ROLE = re.compile(r"^(meta|pagination|пагинация|slide number|номер слайда)(?=$|[\s_:.·/-])", re.I)
FOOTER_ROLE = re.compile(r"^(deck|date|source|footer|footnote|note|подвал|дата|источник|сноска|примечание)(?=$|[\s_:.·/-])", re.I)
FOOTER_LABEL = re.compile(r"^(источник|source|footnote|сноска)\b", re.I)
TEMPLATE_PART = re.compile(r"ppt/(?:notesMasters/notesMaster|notesSlides/notesSlide|slideMasters/slideMaster|slideLayouts/slideLayout)\d+\.xml")
FOOTER_PLACEHOLDERS = {"dt", "ftr", "sldNum"}
BLEED_BACKGROUNDS = {
    "Фирменная графика · световой поток": "pic",
    "Фирменная волна": "pic",
    "Тонировка": "sp",
}


class TextRow(NamedTuple):
    value: str
    bounds: tuple
    name: str = ""


def catalog_labels():
    labels = []
    catalog = compositions(include_figma_only=False)
    if len(catalog) < 45:
        raise ValueError("Каталоги должны содержать минимум 45 основных композиций")
    for key, entry in catalog.items():
        # Cover 001 is represented by its three variants.
        if key != "001":
            labels.append(key)
        variants = entry.get("variants", {})
        if isinstance(variants, dict):
            labels.extend(f"{key} · {v['name']}" for v in variants.values())
        else:
            labels.extend(f"{key}/{v['key']}" for v in variants)
    return Counter(" ".join(label.upper().split()) for label in labels)


def words(value):
    return re.findall(r"\w+|[^\w\s]", unicodedata.normalize("NFKC", value))


def check_bounds(bounds, where, errors, tolerance):
    left, top, right, bottom = SAFE
    x0, y0, x1, y1 = bounds
    if x0 < left - tolerance or y0 < top - tolerance or x1 > right + tolerance or y1 > bottom + tolerance:
        position = ", ".join(f"{coordinate:.3f}" for coordinate in bounds)
        errors.append(f"{where}: объект за полями {GRID['margin_x']} px ({position})")


def is_footer(row):
    return (PAGINATION_ROLE.match(row.name) or FOOTER_ROLE.match(row.name)
            or FOOTER_LABEL.match(row.value) or row.bounds[1] >= FOOTER_ZONE)


def check_footer_anchors(rows, where, errors):
    pagination = [row for row in rows if PAGINATION_ROLE.match(row.name)]
    right, bottom = SAFE[2:]
    for row in pagination:
        x1, y1 = row.bounds[2:]
        if abs(x1 - right) > PPTX_ROUNDING or abs(y1 - bottom) > PPTX_ROUNDING:
            errors.append(f"{where}, {row.name}: пагинация должна заканчиваться на x={right}, y={bottom} "
                          f"(получено {x1:.3f}, {y1:.3f})")
    if not pagination:
        last = max((row.bounds[3] for row in rows if is_footer(row)), default=None)
        if last is not None and abs(last - bottom) > PPTX_ROUNDING:
            errors.append(f"{where}: последняя строка подвала должна заканчиваться на y={bottom} "
                          f"(получено {last:.3f})")


def check_page(rows, number, total, where, errors, *, pdf=False, require_pagination=True):
    footer, content = [], []
    for row in rows:
        value, bounds, name = row
        if pdf:
            check_bounds(bounds, f"{where}, текст", errors, PDF_GLYPH_ROUNDING)
        if is_footer(row):
            footer.append(row)
            if value != value.upper():
                errors.append(f"{where}: строчные буквы в подвале: {value[:80]}")
            named = PAGINATION_ROLE.match(name) or FOOTER_ROLE.match(name)
            if not named and bounds[1] < FOOTER_ZONE - (PDF_GLYPH_ROUNDING if pdf else PPTX_ROUNDING):
                errors.append(f"{where}: подвал выше 960 px: {value[:80]}")
        else:
            content.append(bounds)
    if any(x0 < right and x1 > left and y0 < bottom and y1 > top + 2.16
           for x0, y0, x1, y1 in content for _, (left, top, right, bottom), _ in footer):
        errors.append(f"{where}: контент пересекает подвал")
    page = f"{number:02} / {total}"
    meta = [row.value for row in rows if PAGINATION_ROLE.match(row.name)]
    if require_pagination:
        if meta and meta != [page]:
            errors.append(f"{where}: неверный Meta {meta}, требуется {page}")
        if not any(re.search(rf"(?<!\S){re.escape(page)}$", row.value) for row in footer):
            errors.append(f"{where}: нет пагинации {page}")
    else:
        pagination = re.compile(r"(?<!\S)([0-9]{1,3})\s*/\s*([0-9]{1,3})$")
        candidates = [row for row in footer if PAGINATION_ROLE.match(row.name)
                      or (pdf and row.bounds[1] >= GRID["footer_top"] - 8 and row.bounds[2] >= SAFE[2] - 24)]
        numbered = [(row, match) for row in candidates if (match := pagination.search(row.value))]
        if (any(pagination.fullmatch(value) is None for value in meta) or len(numbered) > 1
                or any(tuple(map(int, match.groups())) != (number, total) for _, match in numbered)):
            errors.append(f"{where}: неверная пагинация, требуется {page}")
        if pdf and any(abs(row.bounds[2] - SAFE[2]) > 2 * PDF_GLYPH_ROUNDING for row, _ in numbered):
            errors.append(f"{where}: правый край пагинации должен совпадать с направляющей x={SAFE[2]}")
    return [word for row in rows for word in words(row.value)]


def frame(transform):
    off, ext = transform.find("a:off", NS), transform.find("a:ext", NS)
    return (int(off.get("x")), int(off.get("y")), int(ext.get("cx")), int(ext.get("cy")))


def project(transform, parent, *, group=False):
    x, y, w, h = frame(transform)
    angle = math.radians(int(transform.get("rot", "0")) / 60000)
    cosine, sine = math.cos(angle), math.sin(angle)
    flip_x = -1 if transform.get("flipH") in {"1", "true"} else 1
    flip_y = -1 if transform.get("flipV") in {"1", "true"} else 1
    if group:
        offset, extent = transform.find("a:chOff", NS), transform.find("a:chExt", NS)
        start_x, start_y = int(offset.get("x")), int(offset.get("y"))
        scale_x = w / max(1, int(extent.get("cx")))
        scale_y = h / max(1, int(extent.get("cy")))
    else:
        start_x, start_y, scale_x, scale_y = 0, 0, 1, 1

    def point(px, py):
        dx = ((px - start_x) * scale_x - w / 2) * flip_x
        dy = ((py - start_y) * scale_y - h / 2) * flip_y
        return parent(x + w / 2 + cosine * dx - sine * dy, y + h / 2 + sine * dx + cosine * dy)

    return point


def outline_padding(shape, width, height):
    line = shape.find("p:spPr/a:ln", NS)
    if line is None or line.get("algn") == "in" or line.find("a:noFill", NS) is not None:
        return 0, 0
    half = int(line.get("w", "0")) / 2
    straight = shape.find("p:spPr/a:prstGeom[@prst='line']", NS) is not None
    arrow = any(end.get("type") not in {None, "none"} for end in line
                if end.tag.rsplit("}", 1)[-1] in {"headEnd", "tailEnd"})
    length = math.hypot(width, height)
    if straight and length and not arrow and line.get("cap", "flat") == "flat":
        return half * height / length, half * width / length
    return half, half


def slide_objects(tree, parent, where, errors, *, root=True, hidden_parent=False):
    for shape in tree:
        kind = shape.tag.rsplit("}", 1)[-1]
        if kind == "grpSp":
            transform = shape.find("p:grpSpPr/a:xfrm", NS)
            parent_for_group = project(transform, parent, group=True) if transform is not None else parent
            props = shape.find("p:nvGrpSpPr/p:cNvPr", NS)
            hidden = hidden_parent or (props is not None and props.get("hidden") in {"1", "true"})
            yield from slide_objects(shape, parent_for_group, where, errors, root=False, hidden_parent=hidden)
            continue
        if kind not in {"sp", "pic", "cxnSp", "graphicFrame"}:
            continue
        props = shape.find(".//p:cNvPr", NS)
        hidden = hidden_parent or (props is not None and props.get("hidden") in {"1", "true"})
        name = props.get("name", "") if props is not None else ""
        paragraphs = ["".join(t.text or "" for t in p.findall(".//a:t", NS))
                      for p in shape.findall(".//a:p", NS)]
        text = " ".join(" ".join(paragraphs).split())
        transform = shape.find("p:spPr/a:xfrm", NS)
        if transform is None:
            transform = shape.find("p:xfrm", NS)
        if transform is None:
            if hidden:
                if text and is_footer(TextRow(text, (0, 0, 0, 0), name)):
                    errors.append(f"{where}, {name}: скрытый текст подвала")
                continue
            raise ValueError(f"Нет координат объекта: {name}")
        _, _, w, h = frame(transform)
        point = project(transform, parent)
        xs, ys = zip(*(point(px, py) for px in (0, w) for py in (0, h)))
        row = TextRow(text, (min(xs), min(ys), max(xs), max(ys)), name)
        if text and is_footer(row):
            invisible_run = any(
                run.find("a:rPr/a:noFill", NS) is not None
                or run.find("a:rPr/a:solidFill/*/a:alpha[@val='0']", NS) is not None
                for run in shape.findall(".//a:r", NS)
                if (run.findtext("a:t", namespaces=NS) or "").strip()
            )
            if hidden or invisible_run:
                errors.append(f"{where}, {name}: скрытый текст подвала")
        if hidden:
            continue
        dx, dy = outline_padding(shape, w, h)
        outer_x, outer_y = zip(*(point(px, py) for px in (-dx, w + dx) for py in (-dy, h + dy)))
        yield kind, root, row, (min(outer_x), min(outer_y), max(outer_x), max(outer_y))


def slide_rows(slide, width, height, where, errors, *, check_delivery_anchors=False):
    rows = []
    sx, sy = WIDTH / width, HEIGHT / height
    tree = slide.find("p:cSld/p:spTree", NS)
    for kind, root, row, outer in slide_objects(tree, lambda x, y: (x * sx, y * sy), where, errors):
        bleed = (root and not row.value and BLEED_BACKGROUNDS.get(row.name) == kind
                 and all(abs(a - b) <= PPTX_ROUNDING for a, b in zip(row.bounds, (0, 0, WIDTH, HEIGHT))))
        if not bleed:
            check_bounds(outer, f"{where}, {row.name or kind}", errors, PPTX_ROUNDING)
        if check_delivery_anchors:
            name = row.name.casefold()
            if not row.value and name in {"wordmark", "rocket tech", "знак rocket tech"}:
                expected = (SAFE[2] - 132, SAFE[1], SAFE[2], SAFE[1] + 20)
                if any(abs(actual - target) > PPTX_ROUNDING for actual, target in zip(row.bounds, expected)):
                    errors.append(f"{where}: знак Rocket Tech 132 × 20 должен стоять на верхней "
                                  f"и правой направляющих {GRID['margin_x']} px")
            if row.value and name in {"deck", "date", "название и дата"} and abs(row.bounds[0] - SAFE[0]) > PPTX_ROUNDING:
                errors.append(f"{where}: название или дата должны стоять по левой направляющей x={SAFE[0]}")
        if row.value:
            rows.append(row)
    check_footer_anchors(rows, where, errors)
    return rows


def chart_labels(archive, slide_path, slide):
    """Visible category/value labels in the public kit's native column and line charts."""
    refs = slide.findall(".//c:chart", NS)
    if not refs:
        return [], False
    parent, slide_name = posixpath.split(slide_path)
    relations = ET.fromstring(archive.read(f"{parent}/_rels/{slide_name}.rels"))
    targets = {r.attrib["Id"]: r.attrib["Target"] for r in relations}
    labels = []
    numeric_axis = False
    for ref in refs:
        target = posixpath.normpath(posixpath.join(parent, targets[ref.attrib[REL]])).lstrip("/")
        chart = ET.fromstring(archive.read(target))
        if chart.find(".//c:catAx", NS) is not None:
            numeric_axis = True
            for point in chart.findall(".//c:ser/c:cat//c:pt/c:v", NS):
                labels.extend(words(point.text or ""))
        if chart.find(".//c:dLbls/c:showVal[@val='1']", NS) is not None:
            for point in chart.findall(".//c:ser/c:val//c:pt/c:v", NS):
                labels.extend(words(point.text or ""))
    return labels, numeric_axis


def check_template_footers(archive, where, errors):
    for part in filter(TEMPLATE_PART.fullmatch, archive.namelist()):
        root = ET.fromstring(archive.read(part))
        for shape in root.findall(".//p:sp", NS):
            slot = shape.find(".//p:ph", NS)
            if slot is not None and slot.get("type") in FOOTER_PLACEHOLDERS and any(
                (node.text or "").strip() for node in shape.findall(".//a:t", NS)
            ):
                errors.append(f"{where}, {part}: скрытый текст шаблона подвала ({slot.get('type')})")


def pptx_slides(archive):
    presentation = ET.fromstring(archive.read("ppt/presentation.xml"))
    size = presentation.find("p:sldSz", NS)
    width, height = (int(size.get(key)) for key in ("cx", "cy"))
    rels = ET.fromstring(archive.read("ppt/_rels/presentation.xml.rels"))
    targets = {r.attrib["Id"]: r.attrib["Target"] for r in rels}
    paths = [posixpath.normpath(posixpath.join("ppt", targets[s.attrib[REL]])).lstrip("/")
             for s in presentation.findall("p:sldIdLst/p:sldId", NS)]
    return width, height, paths


def pptx_pages(path, labels, errors):
    total = sum(labels.values())
    found = Counter()
    charts = set()
    with ZipFile(path) as archive:
        check_template_footers(archive, path.name, errors)
        width, height, targets = pptx_slides(archive)
        pages = []
        for n, target in enumerate(targets, 1):
            xml = ET.fromstring(archive.read(target))
            visible_labels, numeric_axis = chart_labels(archive, target, xml)
            if numeric_axis:
                charts.add(n)
            where = f"{path.name} #{n}"
            rows = slide_rows(xml, width, height, where, errors)
            for row in rows:
                if row.name.casefold() in {"date", "deck"} and "ЭТАЛОН " in row.value:
                    found[row.value.split("ЭТАЛОН ", 1)[1]] += 1
            pages.append(check_page(rows, n, total, where, errors) + visible_labels)
        if found != labels:
            errors.append(f"{path.name}: пропущены эталоны {list((labels-found).elements())}, "
                          f"лишние {list((found-labels).elements())}")
        return pages, charts


def pdf_pages(path, total, extractor, errors):
    output = subprocess.run([extractor, "-enc", "UTF-8", "-bbox-layout", str(path), "-"],
                            stdout=subprocess.PIPE, check=True)
    pages = []
    for n, page in enumerate(ET.fromstring(output.stdout).findall(".//{*}page"), 1):
        sx, sy = WIDTH / float(page.get("width")), HEIGHT / float(page.get("height"))
        rows = [TextRow(" ".join(w.text or "" for w in line.findall("{*}word")),
                        (float(line.get("xMin")) * sx, float(line.get("yMin")) * sy,
                         float(line.get("xMax")) * sx, float(line.get("yMax")) * sy))
                for line in page.iterfind(".//{*}line")]
        pages.append(check_page(rows, n, total, f"{path.name} #{n}", errors, pdf=True))
    # Raw extraction preserves words in tracked headings that bbox-layout splits into letters.
    raw = subprocess.check_output([extractor, "-enc", "UTF-8", "-raw", str(path), "-"])
    texts = raw.decode("utf-8").split("\f")
    if not texts[-1].strip():
        texts.pop()
    if len(texts) != len(pages):
        raise ValueError(f"{path.name}: расходится число извлечённых страниц")
    return [words(value) for value in texts]


def pdf_difference(slide, page, path, number, numeric_axis, extractor):
    expected, actual = Counter(slide), Counter(page)
    missing, extra = expected - actual, actual - expected
    if missing or (extra and not numeric_axis):
        # Layout preserves cell boundaries where raw extraction may glue adjacent words.
        # Keep raw for tracked headings, which layout sometimes splits into letters.
        layout = subprocess.check_output([extractor, "-enc", "UTF-8", "-layout", "-f",
                                          str(number), "-l", str(number), str(path), "-"])
        layout_text = layout.decode("utf-8")
        layout_words = Counter(words(layout_text))
        layout_extra = layout_words - expected
        if not (expected - layout_words) and (not layout_extra or
                (numeric_axis and all(word.isdecimal() for word in layout_extra))):
            return Counter(), Counter()
        for line in layout_text.splitlines():
            tokens = words(line)
            for i, first in enumerate(tokens):
                if not missing[first]:
                    continue
                joined = first
                for j in range(i + 1, len(tokens)):
                    joined += tokens[j]
                    if not any(word.startswith(joined) for word in extra):
                        break
                    parts = Counter(tokens[i:j + 1])
                    if extra[joined] and not (parts - missing):
                        missing -= parts
                        extra -= Counter([joined])
                        break
    if numeric_axis:
        extra = Counter({word: count for word, count in extra.items() if not word.isdecimal()})
    return missing, extra


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", nargs="?", type=Path, default=PUBLIC,
                        help="папка с четырьмя файлами rocket-tech-{dark,light}.{pptx,pdf}")
    directory = parser.parse_args().directory
    labels = catalog_labels()
    total = sum(labels.values())
    if total < 51:
        raise ValueError("Каталоги с вариантами должны содержать минимум 51 слайд")
    errors = []
    extractor = shutil.which("pdftotext")
    if not extractor:
        raise ValueError("Для проверки публичных PDF нужен pdftotext (Poppler).")
    decks = {}
    for theme in ("dark", "light"):
        for fmt in ("pptx", "pdf"):
            path = directory / f"rocket-tech-{theme}.{fmt}"
            if fmt == "pptx":
                pages, charts = pptx_pages(path, labels, errors)
            else:
                pages = pdf_pages(path, total, extractor, errors)
            decks[theme, fmt] = pages
            if len(pages) != total:
                errors.append(f"{path.name}: {len(pages)} страниц, требуется {total}")
        for n, (slide, page) in enumerate(zip(decks[theme, "pptx"], decks[theme, "pdf"]), 1):
            missing, extra = pdf_difference(slide, page, directory / f"rocket-tech-{theme}.pdf",
                                            n, n in charts, extractor)
            if extra:
                errors.append(f"{theme} #{n}: лишний текст в PDF: {list(extra)[:8]}")
            if missing:
                errors.append(f"{theme} #{n}: в PDF отсутствует текст PPTX: {list(missing)[:8]}")
    for fmt in ("pptx", "pdf"):
        for n, (dark, light) in enumerate(zip(decks["dark", fmt], decks["light", fmt]), 1):
            if dark != light:
                errors.append(f"{fmt} #{n}: текст тёмной и светлой темы различается")
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Проверены публичные PPTX и PDF в обеих темах, по {total} страниц.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, KeyError, ValueError, BadZipFile, ET.ParseError, subprocess.CalledProcessError) as err:
        sys.exit(f"Проверка публичных шаблонов: {err}")
