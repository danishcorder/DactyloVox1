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


def draw(size: int, scale: float = 1.0) -> Image.Image:
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    s = size / 512 * scale
    off = (size - 512 * s) / 2
    w = max(4, int(40 * s))
    for (x1, y1), (x2, y2) in BARS:
        d.line([off + x1 * s, off + y1 * s, off + x2 * s, off + y2 * s], fill=GOLD, width=w)
        for x, y in ((x1, y1), (x2, y2)):
            r = w / 2
            d.ellipse([off + x * s - r, off + y * s - r, off + x * s + r, off + y * s + r], fill=GOLD)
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
