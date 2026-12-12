"""Build the blocksimr hex logo (SVG + PNGs).

Flat white pictogram on one strong colour, in the style of the tidyverse hex
stickers: three stacks of editor blocks rising from left to right, like genetic
gain over breeding cycles.

Run from the package root:  python tools/build_logo.py
Needs fontTools (outlines the wordmark, so the SVG never depends on installed
fonts) and Microsoft Edge (renders the PNGs).

Outputs:
  man/figures/logo.svg, logo.png       README / pkgdown logo
  inst/app/www/img/logo.svg            used inside the app (start page, About)
  inst/app/www/img/mark.svg            no name, for small sizes (top bar)
  inst/app/www/img/favicon.png         browser tab icon
"""
import math
import os
import subprocess
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Open Sans (SIL Open Font License), shipped with rmarkdown
FONT = r"C:\Program Files\R\R-4.5.1\library\rmarkdown\rmd\h\bootstrap\css\fonts\OpenSans.ttf"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

H = 600.0
W = H * math.sqrt(3) / 2          # pointy-top hex, standard sticker proportions
CX = W / 2
BG, BORDER, INK = "#E0702E", "#B5551C", "#FFFFFF"


def hex_points():
    pts = [(CX, 0), (W, H / 4), (W, 3 * H / 4), (CX, H), (0, 3 * H / 4), (0, H / 4)]
    return " ".join(f"{x:.2f},{y:.2f}" for x, y in pts)


def block_path(x, y, w, h, r, nx, nw, nd):
    """An editor statement block: notch in the top edge, tab under the bottom edge."""
    s = nd  # run of the notch's sloped sides
    d = f"M{x + r:.2f},{y:.2f}"
    d += f" L{x + nx:.2f},{y:.2f} L{x + nx + s:.2f},{y + nd:.2f} L{x + nx + nw - s:.2f},{y + nd:.2f} L{x + nx + nw:.2f},{y:.2f}"
    d += f" L{x + w - r:.2f},{y:.2f} Q{x + w:.2f},{y:.2f} {x + w:.2f},{y + r:.2f}"
    d += f" L{x + w:.2f},{y + h - r:.2f} Q{x + w:.2f},{y + h:.2f} {x + w - r:.2f},{y + h:.2f}"
    d += f" L{x + nx + nw:.2f},{y + h:.2f} L{x + nx + nw - s:.2f},{y + h + nd:.2f} L{x + nx + s:.2f},{y + h + nd:.2f} L{x + nx:.2f},{y + h:.2f}"
    d += f" L{x + r:.2f},{y + h:.2f} Q{x:.2f},{y + h:.2f} {x:.2f},{y + h - r:.2f}"
    d += f" L{x:.2f},{y + r:.2f} Q{x:.2f},{y:.2f} {x + r:.2f},{y:.2f} Z"
    return d


def stacks(base, w=104.0, h=50.0, gap=9.0, col_gap=16.0):
    """Stacks of 1, 2 and 3 blocks, bottoms aligned on `base`."""
    out = []
    for col, n in enumerate((1, 2, 3)):
        cx = CX + (col - 1) * (w + col_gap)
        for k in range(n):
            y = base - (k + 1) * h - k * gap
            d = block_path(cx - w / 2, y, w, h, r=h * 0.16, nx=w * 0.14, nw=w * 0.28, nd=h * 0.16)
            out.append(f'<path d="{d}" fill="{INK}"/>')
    return "".join(out)


def wordmark(text, size):
    font = TTFont(FONT)
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    scale = size / font["head"].unitsPerEm
    hmtx = font["hmtx"]
    paths, x = [], 0.0
    for n in [cmap[ord(c)] for c in text]:
        pen = SVGPathPen(gs)
        gs[n].draw(TransformPen(pen, (scale, 0, 0, -scale, x, 0)))
        paths.append(pen.getCommands())
        x += hmtx[n][0] * scale
    return " ".join(paths), x


def build(mark=False):
    if mark:  # bigger stacks, no name, thicker border: stays legible at 16-24 px
        art, text, border = stacks(base=420, w=124, h=62, gap=11, col_gap=18), "", 56
    else:
        art, border = stacks(base=352, w=110, h=54, gap=9, col_gap=16), 40
        glyphs, tw = wordmark("blocksimr", 90)
        text = f'<path d="{glyphs}" fill="{INK}" transform="translate({CX - tw / 2:.2f},470)"/>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.2f} {H:.0f}" width="{W:.0f}" height="{H:.0f}">
<title>blocksimr</title>
<defs><clipPath id="hex"><polygon points="{hex_points()}"/></clipPath></defs>
<g clip-path="url(#hex)">
  <polygon points="{hex_points()}" fill="{BG}"/>
  {art}
  {text}
  <polygon points="{hex_points()}" fill="none" stroke="{BORDER}" stroke-width="{border}"/>
</g>
</svg>
"""


def render_png(svg_path, png_path, width):
    """Render an SVG to PNG with headless Edge (transparent background)."""
    height = round(width * H / W)
    html = svg_path + ".html"
    with open(html, "w", encoding="utf-8") as f:
        f.write(f'<!doctype html><html><body style="margin:0;background:transparent">'
                f'<img src="{os.path.basename(svg_path)}" style="display:block;width:{width}px;height:{height}px">'
                f'</body></html>')
    subprocess.run([EDGE, "--headless", "--disable-gpu", "--hide-scrollbars",
                    "--default-background-color=00000000",
                    f"--window-size={width},{height}", f"--screenshot={png_path}",
                    "file:///" + html.replace("\\", "/")], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    os.remove(html)


if __name__ == "__main__":
    figs = os.path.join(ROOT, "man", "figures")
    img = os.path.join(ROOT, "inst", "app", "www", "img")
    for t in (figs, img):
        os.makedirs(t, exist_ok=True)
        with open(os.path.join(t, "logo.svg"), "w", encoding="utf-8", newline="\n") as f:
            f.write(build())
    with open(os.path.join(img, "mark.svg"), "w", encoding="utf-8", newline="\n") as f:
        f.write(build(mark=True))
    if "--no-png" not in sys.argv:
        render_png(os.path.join(figs, "logo.svg"), os.path.join(figs, "logo.png"), 480)
        render_png(os.path.join(img, "mark.svg"), os.path.join(img, "favicon.png"), 64)
    print("ok")
