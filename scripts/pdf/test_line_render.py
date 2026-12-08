import unittest
from PIL import Image, ImageDraw
from scripts.pdf.check_line_render import check_lines


class LineRenderTests(unittest.TestCase):
    def test_missing_axis_fails_even_when_bars_are_visible(self):
        image = Image.new("RGB", (400, 200), "black")
        draw = ImageDraw.Draw(image)
        for x in range(30, 370, 45):
            draw.rectangle((x, 30, x+30, 100), fill="#F27931")
        spec = {"width": 400, "height": 200,
                "lines": [{"id": "axis", "from": [10, 100], "to": [390, 100]}]}
        self.assertFalse(check_lines(image, spec)["passed"])
        draw.line((10, 100, 390, 100), fill=(72, 72, 72), width=1)
        self.assertTrue(check_lines(image, spec)["passed"])

    def test_scaled_vertical_axis_on_light_background(self):
        spec = {"width": 400, "height": 200, "background": [255, 255, 255],
                "lines": [{"id": "vertical", "from": [40, 10], "to": [40, 190]}]}
        image = Image.new("RGB", (800, 400), "white")
        self.assertFalse(check_lines(image, spec)["passed"])
        ImageDraw.Draw(image).line((80, 20, 80, 380), fill=(170, 170, 170), width=2)
        self.assertTrue(check_lines(image, spec)["passed"])

    def test_no_clear_samples_is_not_a_pass(self):
        image = Image.new("RGB", (400, 200), "#F27931")
        spec = {"width": 400, "height": 200,
                "lines": [{"id": "covered", "from": [10, 100], "to": [390, 100]}]}
        self.assertFalse(check_lines(image, spec)["passed"])


if __name__ == "__main__":
    unittest.main()
