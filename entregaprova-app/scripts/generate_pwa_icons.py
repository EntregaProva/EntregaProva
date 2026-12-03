"""Gera os PNGs do PWA a partir da logo do site. Requer Pillow."""

from itertools import groupby
from pathlib import Path

from PIL import Image


PUBLIC = Path(__file__).resolve().parents[1] / "public"
BACKGROUND = "#EAF3FF"


def extract_mark(logo: Image.Image) -> Image.Image:
    alpha = logo.getchannel("A")
    columns = (bool(alpha.crop((x, 0, x + 1, logo.height)).getbbox()) for x in range(logo.width))
    offset = 0
    for occupied, group in groupby(columns):
        width = sum(1 for _ in group)
        if occupied:
            mark = logo.crop((offset, 0, offset + width, logo.height))
            return mark.crop(mark.getbbox())
        offset += width
    raise ValueError("A logo não contém um símbolo visível.")


def make_icon(mark: Image.Image, name: str, size: int, ratio: float) -> None:
    symbol = mark.copy()
    extent = round(size * ratio)
    symbol.thumbnail((extent, extent), Image.Resampling.LANCZOS)
    icon = Image.new("RGB", (size, size), BACKGROUND)
    anchor = ((size - symbol.width) // 2, (size - symbol.height) // 2)
    icon.paste(symbol, anchor, symbol.getchannel("A"))
    icon.save(PUBLIC / "icons" / f"entregaprova-v2-{name}.png", optimize=True)


if __name__ == "__main__":
    with Image.open(PUBLIC / "logo-entregaprova.png") as source:
        mark = extract_mark(source.convert("RGBA"))
    for pixels in (192, 512):
        make_icon(mark, str(pixels), pixels, 0.70)
        make_icon(mark, f"maskable-{pixels}", pixels, 0.62)
    make_icon(mark, "apple-180", 180, 0.68)
