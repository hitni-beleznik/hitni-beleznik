#!/usr/bin/env python3
"""tokens.json -> tokens.css (CSS custom properties, light + dark) and tailwind-theme.css (Tailwind v4 @theme)."""
import json, sys, os
here = os.path.dirname(os.path.abspath(__file__))
t = json.load(open(os.path.join(here, "tokens.json")))
def block(colors): return "\n".join(f"  --color-{k}: {v};" for k, v in colors.items())
L = [":root {", block(t["color"])]
L.append(f"  --font-sans: {t['font']['sans']};\n  --font-mono: {t['font']['mono']};")
for k, v in t["type"].items():
    L.append(f"  --text-{k}: {v['size']/16:.4g}rem;\n  --text-{k}--line-height: {v['line']/v['size']:.4g};\n  --text-{k}--font-weight: {v['weight']};")
for i, v in enumerate(t["space"]): L.append(f"  --space-{i}: {v/16:.4g}rem;")
for k, v in t["radius"].items(): L.append(f"  --radius-{k}: {v}px;")
for k, v in t["shadow"].items(): L.append(f"  --shadow-{k}: {v};")
L.append(f"  --motion-fast: {t['motion']['fast']};\n  --motion-base: {t['motion']['base']};\n  --ease: {t['motion']['ease']};")
for k, v in t["layout"].items():
    if isinstance(v, (int, float)): L.append(f"  --layout-{k}: {v}px;")
L.append("  color-scheme: light;\n}")
dark = block(t["color_dark"])
L.append("@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"]) {\n" + dark.replace("  --", "    --") + "\n    color-scheme: dark;\n  }\n}")
L.append(":root[data-theme=\"dark\"] {\n" + dark + "\n  color-scheme: dark;\n}")
L.append("@media (prefers-reduced-motion: reduce) {\n  :root { --motion-fast: 0ms; --motion-base: 0ms; }\n}")
open(os.path.join(here, "tokens.css"), "w").write("/* generated from tokens.json by gen_css.py; do not edit by hand */\n" + "\n".join(L) + "\n")
# Tailwind v4: map roles so classes read bg-surface, text-muted, border-input, bg-grade-5 ...
tw = ["/* generated; import after tokens.css. Tailwind v4 */", "@import \"tailwindcss\";", "@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));", "@theme inline {"]
for k in t["color"]: tw.append(f"  --color-{k}: var(--color-{k});")
tw += ["  --font-sans: var(--font-sans);", "  --font-mono: var(--font-mono);"]
for k in t["type"]: tw.append(f"  --text-{k}: var(--text-{k});\n  --text-{k}--line-height: var(--text-{k}--line-height);")
for k in t["radius"]: tw.append(f"  --radius-{k}: var(--radius-{k});")
for k in t["shadow"]: tw.append(f"  --shadow-{k}: var(--shadow-{k});")
tw.append("  --spacing: 0.25rem;\n}")
open(os.path.join(here, "tailwind-theme.css"), "w").write("\n".join(tw) + "\n")
print("ok", len(t["color"]), "colour roles")
