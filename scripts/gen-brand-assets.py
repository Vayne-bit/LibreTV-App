# Derives the JikanTV brand assets from the hand-picked logo source.
# Source: assets/brand/logo-source.png (1024x1024, flat cream background).
# Usage: python scripts/gen-brand-assets.py
from PIL import Image, ImageChops, ImageDraw, ImageFont
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "brand")
SRC = os.path.join(OUT, "logo-source.png")

CREAM = (247, 241, 231)
INK = (28, 27, 32)
MUTED = (107, 101, 92)
MASTER = 1024


def rounded_tile(img, radius, supersample=4):
    """RGBA copy of img with rounded corners, transparent outside."""
    side = img.size[0] * supersample
    mask = Image.new("L", (side, side), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, side - 1, side - 1), radius=radius * supersample, fill=255
    )
    out = img.convert("RGBA")
    out.putalpha(mask.resize(img.size, Image.LANCZOS))
    return out


def artwork(src):
    """Crop the swift + film strip glyph out of the flat cream background."""
    bg = Image.new("RGB", src.size, CREAM)
    diff = ImageChops.difference(src.convert("RGB"), bg).convert("L")
    bbox = diff.point(lambda v: 255 if v > 18 else 0).getbbox()
    if bbox is None:
        raise SystemExit("logo-source.png has no artwork on the expected cream background")
    return src.crop(bbox)


def build_banner(src):
    bw, bh = 640, 360
    banner = Image.new("RGB", (bw, bh), CREAM)
    glyph = artwork(src)
    gh = 214
    glyph = glyph.resize((round(glyph.width * gh / glyph.height), gh), Image.LANCZOS)
    banner.paste(glyph, (28, (bh - gh) // 2 - 4))
    draw = ImageDraw.Draw(banner)
    try:
        font_title = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 86)
        font_sub = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 22)
    except Exception:
        font_title = ImageFont.load_default()
        font_sub = ImageFont.load_default()
    draw.text((308, 110), "即看TV", font=font_title, fill=INK)
    draw.text((314, 226), "JIKANTV  ·  免费影视聚合", font=font_sub, fill=MUTED)
    return banner


def main():
    src = Image.open(SRC).convert("RGB")
    if src.size != (MASTER, MASTER):
        src = src.resize((MASTER, MASTER), Image.LANCZOS)

    # ---------- app icon master: full-bleed 1024, no transparent corners ----------
    src.save(os.path.join(OUT, "logo-master-1024.png"), optimize=True)

    # ---------- rounded tile mark (transparent corners) for README etc. ----------
    rounded_tile(src, radius=228).save(os.path.join(OUT, "logo-mark.png"), optimize=True)

    # ---------- public icons ----------
    pub = os.path.join(ROOT, "public", "image")
    for size, name in ((512, "logo-512.png"), (192, "logo-192.png"), (32, "favicon-32.png")):
        src.resize((size, size), Image.LANCZOS).save(os.path.join(pub, name), optimize=True)

    # ---------- TV / Android TV banner 640x360 ----------
    banner = build_banner(src)
    banner.save(os.path.join(OUT, "tv-banner.png"), optimize=True)

    # ---------- sanity checks ----------
    for path, size in (
        (os.path.join(OUT, "logo-master-1024.png"), (1024, 1024)),
        (os.path.join(OUT, "logo-mark.png"), (1024, 1024)),
        (os.path.join(pub, "logo-512.png"), (512, 512)),
        (os.path.join(pub, "logo-192.png"), (192, 192)),
        (os.path.join(pub, "favicon-32.png"), (32, 32)),
        (os.path.join(OUT, "tv-banner.png"), (640, 360)),
    ):
        assert Image.open(path).size == size, path
    mark = Image.open(os.path.join(OUT, "logo-mark.png"))
    assert mark.mode == "RGBA" and mark.getpixel((0, 0))[3] == 0 and mark.getpixel((512, 512))[3] == 255
    print("generated", OUT)


if __name__ == "__main__":
    main()
