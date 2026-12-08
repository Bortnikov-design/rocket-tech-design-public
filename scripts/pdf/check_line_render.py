"""Read-only check of horizontal/vertical lines in a rendered PDF page.

Usage: python check_line_render.py page.png checks.json
Spec: {width, height, background: [r,g,b], lines: [{id, from: [x,y], to: [x,y]}]}.
Only samples with clear background on both sides are counted, so bars cannot
stand in for a missing axis. Source geometry and rendered pixels stay outside Git.
"""
import argparse
import json
import math
from PIL import Image


def check_lines(image, spec):
    image = image.convert("RGB")
    sx, sy = image.width / spec["width"], image.height / spec["height"]
    background = tuple(spec.get("background", [0, 0, 0]))
    result = []

    def contrast(x, y):
        if not (0 <= x < image.width and 0 <= y < image.height):
            return None
        return max(abs(a - b) for a, b in zip(image.getpixel((x, y)), background))

    for line in spec["lines"]:
        x1, y1 = line["from"]; x2, y2 = line["to"]
        horizontal = abs(y2-y1) < .01
        vertical = abs(x2-x1) < .01
        if horizontal == vertical:
            raise ValueError(f"Expected a nonzero horizontal or vertical line: {line['id']}")
        length = math.hypot((x2-x1)*sx, (y2-y1)*sy)
        count = max(3, int(length/4))
        eligible = visible = 0
        for i in range(1, count):
            t = i/count
            x = round((x1+(x2-x1)*t)*sx)
            y = round((y1+(y2-y1)*t)*sy)
            dx, dy = (0, 1) if horizontal else (1, 0)
            sides = [contrast(x+dx*k, y+dy*k) for k in [-4, 4]]
            if any(value is None or value > 4 for value in sides):
                continue
            eligible += 1
            center = [contrast(x+dx*k, y+dy*k) for k in [-1, 0, 1]]
            visible += max(value or 0 for value in center) > spec.get("minimumContrast", 3)
        fraction = visible/eligible if eligible else 0
        passed = eligible >= spec.get("minimumSamples", 10) and fraction >= spec.get("minimumVisibleFraction", .95)
        result.append({"id": line["id"], "passed": passed, "eligible": eligible,
                       "visible": visible, "visibleFraction": round(fraction, 4)})
    return {"passed": bool(result) and all(row["passed"] for row in result), "lines": result}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("image"); parser.add_argument("spec")
    args = parser.parse_args()
    with open(args.spec) as stream:
        spec = json.load(stream)
    with Image.open(args.image) as image:
        report = check_lines(image, spec)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    raise SystemExit(0 if report["passed"] else 1)
