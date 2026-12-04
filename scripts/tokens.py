#!/usr/bin/env python3
"""Токены Rocket Tech: проверка контраста и сборка CSS из tokens/tokens.json.

  python3 scripts/tokens.py check   # контраст пар «текст/фон» в обеих темах, код 1 при провале
  python3 scripts/tokens.py build   # tokens/tokens.css
"""
import json, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC, CSS = ROOT / "tokens" / "tokens.json", ROOT / "tokens" / "tokens.css"


def load():
    if not SRC.exists():
        sys.exit(f"нет файла {SRC}")
    try:
        t = json.loads(SRC.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        sys.exit(f"{SRC}: битый JSON ({e})")
    for key in ("primitives", "themes", "spacing", "radius", "typography", "grid", "contrast_pairs"):
        if key not in t:
            sys.exit(f"{SRC}: нет раздела «{key}»")
    return t


def hex_of(t, theme, token):
    ref = t["themes"][theme][token]
    return t["primitives"]["color"][ref]


def luminance(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def contrast(a, b):
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def brand_contrast_exception(t, theme, fg, bg):
    policy = t.get("brand_contrast_policy", {})
    roles, backgrounds = policy.get("roles", []), policy.get("backgrounds", [])
    forward = fg in roles and bg in backgrounds and t["themes"][theme][fg] == policy.get("primitive")
    reverse = bg in roles and fg in backgrounds and t["themes"][theme][bg] == policy.get("primitive")
    return bool(policy.get("reason") and theme == policy.get("theme") and (forward or reverse))


def check(t):
    assert round(contrast("#000000", "#FFFFFF"), 2) == 21.0  # самопроверка формулы
    themes = list(t["themes"])
    if sorted(t["themes"][themes[0]]) != sorted(t["themes"][themes[1]]):
        sys.exit("в темах разный набор токенов")
    for theme in themes:
        for token, ref in t["themes"][theme].items():
            if ref not in t["primitives"]["color"]:
                sys.exit(f"{theme}: {token} ссылается на несуществующий примитив {ref}")
    # Цветовое решение проверяется отдельно от контраста: старый тёмный оттенок
    # не должен возвращаться ради прохождения контрастной пары.
    policy = t.get("brand_contrast_policy", {})
    if policy:
        light = t["themes"][policy["theme"]]
        for role in [*policy["roles"], "bg/accent", "line/accent"]:
            if light[role] != policy["primitive"]:
                sys.exit(f"{policy['theme']}: {role} должен использовать {policy['primitive']}")
    fails = warnings = 0
    for fg, bg, need in t["contrast_pairs"]:
        for theme in themes:
            r = contrast(hex_of(t, theme, fg), hex_of(t, theme, bg))
            ok = r >= need
            waived = not ok and brand_contrast_exception(t, theme, fg, bg)
            warnings += waived
            fails += not ok and not waived
            status = 'ok ' if ok else ('WARN: бренд-исключение' if waived else 'FAIL')
            print(f"{status} {theme:5} {fg:22} на {bg:20} {r:5.2f} (нужно {need})")
    if fails:
        sys.exit(f"не прошли пары: {fails}")
    if warnings:
        print(f"контраст: {warnings} бренд-исключений ниже цели; остальные пары прошли")
    else:
        print("контраст: все пары прошли")


def build(t):
    var = lambda name: "--" + name.replace("/", "-")
    lines = ["/* Сгенерировано scripts/tokens.py из tokens/tokens.json — руками не править */"]
    themes = list(t["themes"])
    for i, theme in enumerate(themes):
        sel = ':root, [data-theme="dark"]' if i == 0 else f'[data-theme="{theme.lower()}"]'
        lines.append(f"{sel} {{")
        lines += [f"  {var('color/' + k)}: {hex_of(t, theme, k)};" for k in t["themes"][theme]]
        lines.append("}")
    lines.append(":root {")
    lines += [f"  --space-{k}: {v}px;" for k, v in t["spacing"].items()]
    lines += [f"  --radius-{k}: {v}px;" for k, v in t["radius"].items()]
    lines += [f"  --card-{k.replace('_', '-')}: {v}px;" for k, v in t.get("card_layout", {}).items()]
    fam = t["typography"]["families"]
    for role in ("display", "text"):
        lines.append(f'  --font-{role}: "{fam["Brand"][role]["family"]}", "{fam["Agent"][role]["family"]}", sans-serif;')
    lines.append("}")
    CSS.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"собрано {CSS.relative_to(ROOT)}")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "check"
    {"check": check, "build": build}.get(cmd, lambda _: sys.exit(f"неизвестная команда {cmd}"))(load())
