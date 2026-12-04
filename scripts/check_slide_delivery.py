"""Проверка итоговой пары Rocket Tech. Аргументы — PDF и редактируемый PPTX."""
import argparse
import re
import sys
from collections import Counter
from functools import lru_cache
from math import isclose
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import BadZipFile, ZipFile

from check_public_templates import (
    HEIGHT, TOKENS, WIDTH, TextRow, check_page, check_template_footers, is_footer, pptx_slides,
    slide_rows, words,
)
from tokens import contrast


LIGHT_NUMBER = TOKENS["primitives"]["color"][TOKENS["accent_number"]["light"]["color"]].upper()
WHITE = (255, 255, 255)
SOURCE_NOTE = re.compile(r"^(?:[*†‡]|(?:источник(?:и)?|сноска|примечание|sources?|footnote)\b)", re.I)
NUMBER_LABEL = r"[+−-]?\s*[0-9]+(?:[.,][0-9]+)?(?:\s*%)?"
STANDALONE_NUMBER = re.compile(rf"(?:от\s+|до\s+)?({NUMBER_LABEL})", re.I)
NUMBER_IN_TEXT = re.compile(rf"(?<![\w.,])({NUMBER_LABEL})(?!\w|[.,][0-9]|\s*%)")


def footer_words(rows):
    return Counter(word for row in rows if is_footer(row) for word in words(row.value))


def normalized_number(value):
    return "".join(value.split()).replace("−", "-").replace(",", ".")


def missing_number_labels(pptx_rows, pdf_rows):
    expected = Counter(
        normalized_number(match[1]) for row in pptx_rows
        if not is_footer(row) and (match := STANDALONE_NUMBER.fullmatch(row.value))
    )
    actual = Counter(
        normalized_number(match[1]) for row in pdf_rows if not is_footer(row)
        for match in NUMBER_IN_TEXT.finditer(row.value)
    )
    return expected - actual


def check_pptx(path, errors):
    with ZipFile(path) as archive:
        check_template_footers(archive, "PPTX", errors)
        width, height, targets = pptx_slides(archive)
        slides = []
        for number, target in enumerate(targets, 1):
            where = f"PPTX #{number:02}"
            slide = ET.fromstring(archive.read(target))
            rows = slide_rows(slide, width, height, where, errors, check_delivery_anchors=True)
            rows = [TextRow(row.value, row.bounds, "Footnote")
                    if not is_footer(row) and row.bounds[1] >= TOKENS["grid"]["content_bottom"]
                    and SOURCE_NOTE.match(row.value) else row for row in rows]
            check_page(rows, number, len(targets), where, errors, require_pagination=False)
            slides.append(rows)
        return width / height, slides


def page_text_rows(page, pptx_footer):
    sx, sy = WIDTH / page.width, HEIGHT / page.height
    rows = []
    # Artifact Tool can emit a coincident accessibility text copy. Its glyphs
    # are represented once for text comparison, at their original coordinates.
    text_page = page.dedupe_chars(tolerance=.15)
    for line in text_page.extract_text_lines(return_chars=False):
        text = line["text"].strip()
        if not text:
            continue
        bounds = ((line["x0"] - page.bbox[0]) * sx, (line["top"] - page.bbox[1]) * sy,
                  (line["x1"] - page.bbox[0]) * sx, (line["bottom"] - page.bbox[1]) * sy)
        x0, y0, x1, y1 = bounds
        center_y = (y0 + y1) / 2
        # A long source can start above the generic footer zone and wrap into it.
        footer = any(left - 2 <= x0 and x1 <= right + 2 and top - 2 <= center_y <= bottom + 2
                     for _, (left, top, right, bottom), _ in pptx_footer)
        rows.append(TextRow(text, bounds, "Footer" if footer else ""))
    return rows


def pdf_rgb(value):
    """PDFMiner reports Gray, RGB or CMYK components in the PDF range of 0–1."""
    if isinstance(value, (int, float)):
        value = (value,) * 3
    if not isinstance(value, (tuple, list)):
        return None
    if len(value) == 1:
        value *= 3
    if len(value) == 4:
        cyan, magenta, yellow, black = value
        value = tuple((1 - color) * (1 - black) for color in (cyan, magenta, yellow))
    if len(value) != 3 or not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in value):
        return None
    return tuple(round(v * 255) for v in value)


@lru_cache(maxsize=256)
def hex_color(rgb):
    return "#" + "".join(f"{channel:02X}" for channel in rgb)


@lru_cache(maxsize=512)
def ratio(foreground, background):
    return contrast(hex_color(foreground), hex_color(background))


def paint_order(container):
    from pdfminer.layout import LTFigure

    for element in container:
        if isinstance(element, LTFigure):
            yield from paint_order(element)
        else:
            yield element


def page_ink(page):
    from pdfminer.layout import LTChar, LTCurve

    glyphs, fills = [], []
    for order, element in enumerate(paint_order(page.layout)):
        if not isinstance(element, (LTChar, LTCurve)):
            continue
        box = element.bbox
        if isinstance(element, LTChar) and any(c.isalnum() or c in "%$€₽" for c in element.get_text()):
            color = pdf_rgb(element.graphicstate.ncolor)
            if color is not None and box[2] > box[0] and box[3] > box[1]:
                glyphs.append((order, box, color, round(element.size * HEIGHT / page.height, 2)))
        elif isinstance(element, LTCurve) and element.fill:
            color = pdf_rgb(element.non_stroking_color)
            if color is not None and box[2] > box[0] and box[3] > box[1]:
                fills.append((order, box, color))
    return glyphs, fills


def intersection(a, b):
    left, bottom = max(a[0], b[0]), max(a[1], b[1])
    right, top = min(a[2], b[2]), min(a[3], b[3])
    return (left, bottom, right, top) if left < right and bottom < top else None


def area(box):
    return (box[2] - box[0]) * (box[3] - box[1])


def sample_pixels(pixels, box):
    left, bottom, right, top = box
    height = pixels.height
    width = pixels.width
    for row in range(7):
        y = int(height * (1 - (bottom + (top - bottom) * (row + .5) / 7) / pixels.page_height))
        for column in range(7):
            x = int(width * (left + (right - left) * (column + .5) / 7) / pixels.page_width)
            if 0 <= x < width and 0 <= y < height:
                yield pixels.image[x, y]


class PagePixels:
    def __init__(self, page):
        image = page.to_image(width=WIDTH, force_mediabox=True).original.convert("RGB")
        self.image = image.load()
        self.width, self.height = image.size
        self.page_width, self.page_height = page.width, page.height


def close_to(pixel, color):
    return max(abs(one - other) for one, other in zip(pixel, color)) <= 9


def share(samples, color):
    return sum(close_to(pixel, color) for pixel in samples) / max(len(samples), 1)


def inspect_glyph(glyph, fills, pixels):
    order, box, foreground, size = glyph
    # Bounding boxes locate candidate fills. Agreement with the rendered pixels
    # excludes most cases of transparent paint and empty corners of vector shapes.
    nearby = [(i, overlap, bg) for i, shape, bg in fills
              if (overlap := intersection(box, shape)) is not None]
    glyph_area = area(box)
    for i, overlap, bg in reversed(nearby):
        if i <= order or area(overlap) < .60 * glyph_area:
            continue
        samples = list(sample_pixels(pixels, overlap))
        if share(samples, bg) >= .91 and (foreground == bg or share(samples, foreground) <= .04):
            return ("overlap", i)

    minimum = 3.0 if size >= 36 else 4.5
    earlier = [bg for i, overlap, bg in reversed(nearby) if i < order and area(overlap) >= .55 * glyph_area]
    earlier.append(WHITE)  # PDF's unpainted paper.
    if all(ratio(foreground, bg) >= minimum for bg in earlier):
        return None
    samples = list(sample_pixels(pixels, box))
    for bg in dict.fromkeys(earlier):
        if share(samples, bg) < .45:
            continue
        if bg == foreground:
            left, bottom, right, top = box
            gap = (top - bottom) / 8
            above = list(sample_pixels(pixels, (left, top, right, top + gap)))
            below = list(sample_pixels(pixels, (left, bottom - gap, right, bottom)))
            if min(share(above, bg), share(below, bg), share(samples, bg)) < .90:
                continue
        value = ratio(foreground, bg)
        if value >= minimum:
            return None
        if size >= 36 and hex_color(foreground) == LIGHT_NUMBER and bg == WHITE:
            return None  # The design rules explicitly approve this large Light accent fill.
        return ("contrast", foreground, bg, minimum)
    return None


def check_page_ink(page, where, errors):
    glyphs, fills = page_ink(page)
    if not glyphs:
        errors.append(f"{where}: нет читаемого текстового слоя для проверки рендера")
        return
    pixels = PagePixels(page)
    groups = {}
    for glyph in glyphs:
        issue = inspect_glyph(glyph, fills, pixels)
        if issue:
            groups.setdefault(issue, []).append(glyph[1])
    for key, boxes in groups.items():
        x, _, _, top = boxes[0]
        place = f"x≈{x * WIDTH / page.width:.0f}, y≈{(page.height - top) * HEIGHT / page.height:.0f}"
        if key[0] == "overlap":
            if len(boxes) > 1:
                errors.append(f"{where}: текст перекрыт заливкой ({len(boxes)} знаков, {place})")
        else:
            _, foreground, bg, minimum = key
            errors.append(f"{where}: контраст {ratio(foreground, bg):.2f}:1, требуется {minimum:g}:1 "
                          f"({hex_color(foreground)} на {hex_color(bg)}, {place})")


def check_delivery(pdf_path, pptx_path):
    import pdfplumber

    errors = []
    aspect, slides = check_pptx(pptx_path, errors)
    with pdfplumber.open(pdf_path) as pdf:
        total = len(pdf.pages)
        if not total or total != len(slides):
            errors.append(f"Число страниц различается или равно нулю (PDF {total}, PPTX {len(slides)})")
        for index, page in enumerate(pdf.pages):
            where = f"PDF #{index + 1:02}"
            if not isclose(page.width / page.height, aspect, rel_tol=.001):
                errors.append(f"{where}: соотношение сторон отличается от PPTX")
            pptx_rows = slides[index] if index < len(slides) else []
            footer = [row for row in pptx_rows if is_footer(row)]
            rows = page_text_rows(page, footer)
            check_page(rows, index + 1, total, where, errors, pdf=True, require_pagination=False)
            if index < len(slides):
                if footer_words(rows) != footer_words(footer):
                    errors.append(f"{where}: текст подвала различается между PDF и PPTX")
                missing = missing_number_labels(pptx_rows, rows)
                for value, count in missing.items():
                    errors.append(f"{where}: в тексте PDF отсутствует числовое значение PPTX {value} (×{count})")
            check_page_ink(page, where, errors)
            page.close()
    return total, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    parser.add_argument("pptx", type=Path)
    args = parser.parse_args()
    try:
        total, errors = check_delivery(args.pdf, args.pptx)
    except ModuleNotFoundError as e:
        print(f"Не найден модуль {e.name}. Используй Python из встроенного окружения Codex с pdfplumber.",
              file=sys.stderr)
        return 2
    except (OSError, KeyError, ValueError, BadZipFile, ET.ParseError) as e:
        print(f"Не удалось прочитать пару PDF и PPTX. {e}", file=sys.stderr)
        return 2
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"PDF и PPTX прошли автоматическую проверку. Слайдов: {total}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
