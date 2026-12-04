import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from zipfile import ZipFile

from reportlab.lib.colors import HexColor
from reportlab.pdfgen.canvas import Canvas


SLIDE_NS = 'http://schemas.openxmlformats.org/presentationml/2006/main'
DRAW_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main'
REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
SCRIPT = Path(__file__).with_name('check_slide_delivery.py')


def shape(name, text, x, y, width, height, *, hidden=False, align='l', id=2):
    hide = ' hidden="1"' if hidden else ''
    values = (round(v * 6350) for v in (x, y, width, height))
    left, top, cx, cy = values
    return f'''
        <p:sp><p:nvSpPr><p:cNvPr name="{name}" id="{id}"{hide}/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm><a:off x="{left}" y="{top}"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm></p:spPr>
        <p:txBody><a:bodyPr/><a:p><a:pPr algn="{align}"/><a:r><a:t>{text}</a:t></a:r></a:p></p:txBody></p:sp>'''


def write_pptx(path, footer, hidden, page_count, inset, note, metric):
    slides = ''.join(f'<p:sldId id="{255 + i}" r:id="rId{i}"/>' for i in range(1, page_count + 1))
    relationships = ''.join(f'<Relationship Id="rId{i}" Target="slides/slide{i}.xml"/>'
                            for i in range(1, page_count + 1))
    with ZipFile(path, 'w') as archive:
        archive.writestr('ppt/presentation.xml', f'<p:presentation xmlns:p="{SLIDE_NS}" xmlns:r="{REL_NS}">'
                         f'<p:sldIdLst>{slides}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>')
        archive.writestr('ppt/_rels/presentation.xml.rels', f'<Relationships>{relationships}</Relationships>')
        for i in range(1, page_count + 1):
            pieces = [
                shape('Rocket Tech', '', 1788 - inset, inset, 132, 20, id=2),
                shape('Header', 'TEST', inset, inset, 300, 30, id=3),
                shape('Deck', footer, inset, 1060 - inset, 400, 20, id=4),
                shape('Meta', f'{i:02} / {page_count}', 1860 - inset, 1060 - inset, 60, 20, align='r', id=5),
            ]
            if note:
                pieces.append(shape('Text 7', '* SOURCE TEXT CONTINUED HERE', 48, 942, 350, 50, id=7))
            if hidden:
                pieces.append(shape('Text 6', 'HIDDEN', 48, 1012, 200, 20, hidden=True, id=6))
            if metric is not None:
                pieces.append(shape('Metric', metric, 48, 250, 400, 90, id=8))
            archive.writestr(f'ppt/slides/slide{i}.xml',
                             f'<p:sld xmlns:p="{SLIDE_NS}" xmlns:a="{DRAW_NS}"><p:cSld><p:spTree>'
                             + ''.join(pieces) + '</p:spTree></p:cSld></p:sld>')


def write_pdf(path, footer, effect, page_count, inset, note, metric):
    canvas = Canvas(str(path), pagesize=(960, 540))
    for i in range(1, page_count + 1):
        canvas.setFillColor(HexColor('#000000'))
        canvas.rect(0, 0, 960, 540, stroke=0, fill=1)
        if effect in ('contrast', 'large'):
            canvas.setFillColor(HexColor('#F27931' if effect == 'contrast' else '#BBBBBB'))
            canvas.roundRect(120, 214, 200, 48, 9, stroke=0, fill=1)
            canvas.setFillColor(HexColor('#FFFFFF' if effect == 'contrast' else '#5E5E5E'))
            canvas.setFont('Helvetica', 9 if effect == 'contrast' else 24)
            canvas.drawString(150, 233, '100%')
        canvas.setFillColor(HexColor('#FFFFFF'))
        canvas.setFont('Helvetica', 12)
        canvas.drawString(inset / 2, 540 - inset / 2 - 12, 'TEST')
        canvas.drawString(648, 178, 'WORK PLAN DETAIL')
        if metric is not None:
            canvas.drawString(24, 375, metric)
        if effect in ('overlap', 'transparent'):
            canvas.saveState()
            canvas.setFillColor(HexColor('#1A1919'))
            if effect == 'transparent':
                canvas.setFillAlpha(0.25)
            canvas.rect(720, 166, 160, 34, stroke=0, fill=1)
            canvas.restoreState()
        if effect in ('light', 'same'):
            canvas.setFillColor(HexColor('#FFFFFF'))
            if effect == 'same':
                canvas.rect(160, 275, 270, 70, stroke=0, fill=1)
            canvas.setFont('Helvetica-Bold', 36)
            canvas.drawString(175, 295, 'IIIIII')
        canvas.setFont('Helvetica', 8)
        if note:
            canvas.drawString(24, 62, '* SOURCE TEXT')
            canvas.drawString(24, 46, 'CONTINUED HERE')
        if effect == 'accessibility':
            copy = canvas.beginText(inset / 2, inset / 2 + 4)
            copy.setTextRenderMode(3)
            copy.textOut(footer)
            canvas.drawText(copy)
        canvas.drawString(inset / 2, inset / 2 + 4, footer)
        page_right = 960 - inset / 2 - (6 if effect == 'pagination_inset' else 0)
        canvas.drawRightString(page_right, inset / 2 + 4, f'{i:02} / {page_count}')
        canvas.showPage()
    canvas.save()


class DeliveryTest(unittest.TestCase):
    def run_delivery(self, *, effect=None, footer='TEST DECK', pdf_footer=None, hidden=False,
                     pdf_pages=1, pptx_pages=1, inset=48, note=False,
                     pdf_metric=None, pptx_metric=None):
        with tempfile.TemporaryDirectory() as tmp:
            pdf, pptx = Path(tmp) / 'test.pdf', Path(tmp) / 'test.pptx'
            write_pdf(pdf, footer if pdf_footer is None else pdf_footer, effect, pdf_pages, inset, note, pdf_metric)
            write_pptx(pptx, footer, hidden, pptx_pages, inset, note, pptx_metric)
            return subprocess.run([sys.executable, str(SCRIPT), str(pdf), str(pptx)],
                                  text=True, capture_output=True, check=False)

    def test_clean_delivery(self):
        result = self.run_delivery()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('PDF и PPTX', result.stdout)

    def test_detects_text_covered_by_later_paint(self):
        result = self.run_delivery(effect='overlap')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('перекрыт', result.stderr)

    def test_visible_text_behind_transparency_is_not_hidden(self):
        result = self.run_delivery(effect='transparent')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_detects_low_contrast_on_rounded_card(self):
        result = self.run_delivery(effect='contrast')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('2.78:1', result.stderr)

    def test_large_text_uses_3_to_1_limit(self):
        result = self.run_delivery(effect='large')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_does_not_treat_white_ink_as_a_white_background(self):
        result = self.run_delivery(effect='light')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_detects_white_text_on_a_white_background(self):
        result = self.run_delivery(effect='same')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('1.00:1', result.stderr)

    def test_matches_visible_source_even_when_first_line_above_footer_zone(self):
        result = self.run_delivery(note=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_deduplicates_an_accessibility_text_copy_at_the_same_position(self):
        result = self.run_delivery(effect='accessibility')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_detects_right_inset_pagination_in_render(self):
        result = self.run_delivery(effect='pagination_inset')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('правый край пагинации', result.stderr)

    def test_detects_mixed_case_and_hidden_generic_footer(self):
        result = self.run_delivery(footer='Test deck', hidden=True)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('строчные буквы', result.stderr)
        self.assertIn('скрытый текст подвала', result.stderr)

    def test_detects_different_footers(self):
        result = self.run_delivery(pdf_footer='OTHER DECK')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('текст подвала различается', result.stderr)

    def test_detects_an_accent_number_missing_from_pdf(self):
        result = self.run_delivery(pptx_metric='42,5 %', pdf_metric='42 %')
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('PDF #01: в тексте PDF отсутствует числовое значение PPTX', result.stderr)

    def test_accepts_matching_number_with_different_spacing(self):
        result = self.run_delivery(pptx_metric='42,5\u00a0%', pdf_metric='42,5%')
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_does_not_accept_old_margin_even_inside_safe_area(self):
        result = self.run_delivery(inset=56)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('48 px', result.stderr)

    def test_detects_different_page_counts(self):
        result = self.run_delivery(pdf_pages=2, pptx_pages=1)
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn('Число страниц', result.stderr)


if __name__ == '__main__':
    unittest.main()
