#!/usr/bin/env python3
"""Generate DactyloVox PWA PNG icons (192/512/maskable/apple-touch) with Pillow.
Android Chrome requires PNG icons for the install prompt; SVG alone is not enough."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "img"
BG = (7, 11, 22)
GOLD = (245, 197, 66)
# Hand-bar strokes in a 512 coordinate space, echoing public/img/icon.svg
BARS = [((150, 380), (150, 210)), ((222, 380), (222, 128)), ((294, 380), (294, 144)),
        ((366, 380), (366, 192)), ((118, 296), (102, 240))]


NAVY = (11, 29, 61)
SKY = (125, 211, 252)
FINGERS = [((150, 340), (150, 230)), ((206, 340), (206, 176)),
           ((262, 340), (262, 196)), ((318, 340), (318, 244))]


def draw(size: int, scale: float = 1.0) -> Image.Image:
    """Logo B: gold hand sign + sky sound waves in a navy circle."""
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    s = size / 512 * scale
    off = (size - 512 * s) / 2
    def X(v): return off + v * s
    d.ellipse([X(32), X(32), X(480), X(480)], fill=NAVY, outline=GOLD, width=max(3, int(10 * s)))
    w = max(4, int(34 * s))
    for (x1, y1), (x2, y2) in FINGERS:
        d.line([X(x1), X(y1), X(x2), X(y2)], fill=GOLD, width=w)
        for x, y in ((x1, y1), (x2, y2)):
            r = w / 2
            d.ellipse([X(x) - r, X(y) - r, X(x) + r, X(y) + r], fill=GOLD)
    d.arc([X(150), X(306), X(318), X(392)], start=0, end=180, fill=GOLD, width=w)
    ww = max(3, int(22 * s))
    d.arc([X(306), X(176), X(466), X(336)], start=-52, end=52, fill=SKY, width=ww)
    d.arc([X(286), X(126), X(486), X(386)], start=-52, end=52, fill=SKY, width=ww)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    draw(192).save(OUT / "icon-192.png")
    draw(512).save(OUT / "icon-512.png")
    draw(512, scale=0.72).save(OUT / "icon-maskable-512.png")  # artwork inside maskable safe zone
    draw(180).save(OUT / "apple-touch-icon.png")
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
