"""Generate Nakkaş launcher icons from win-app/build/icon.png.

Run from repo root:  uv run --no-project --with pillow python android-app/scripts/gen_icons.py
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "win-app" / "build" / "icon.png"
RES = ROOT / "android-app" / "app" / "src" / "main" / "res"
BG = (0x0D, 0x11, 0x19, 255)
DENSITIES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

ADAPTIVE_XML = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
"""


def fit(src: Image.Image, size: int, scale: float) -> Image.Image:
    """Icon centred on a transparent square, occupying `scale` of the edge."""
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = max(1, round(size * scale))
    canvas.alpha_composite(src.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2, (size - inner) // 2))
    return canvas


def on_bg(src: Image.Image, size: int, round_mask: bool) -> Image.Image:
    big = size * 4  # supersample the mask edge
    base = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    mask = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(mask)
    if round_mask:
        draw.ellipse((0, 0, big - 1, big - 1), fill=255)
    else:
        draw.rounded_rectangle((0, 0, big - 1, big - 1), radius=big // 5, fill=255)
    base.paste(Image.new("RGBA", (big, big), BG), (0, 0), mask)
    base.alpha_composite(fit(src, big, 0.78 if round_mask else 0.84))
    return base.resize((size, size), Image.LANCZOS)


def main() -> None:
    src = Image.open(SRC).convert("RGBA")
    for dens, px in DENSITIES.items():
        out = RES / f"mipmap-{dens}"
        out.mkdir(parents=True, exist_ok=True)
        on_bg(src, px, False).save(out / "ic_launcher.png", optimize=True)
        on_bg(src, px, True).save(out / "ic_launcher_round.png", optimize=True)
        # adaptive foreground: 108dp canvas, art inside the 66dp safe zone
        fit(src, px * 108 // 48, 66 / 108).save(out / "ic_launcher_foreground.png", optimize=True)
    v26 = RES / "mipmap-anydpi-v26"
    v26.mkdir(parents=True, exist_ok=True)
    for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
        (v26 / name).write_text(ADAPTIVE_XML, encoding="utf-8")
    print("icons written to", RES)


if __name__ == "__main__":
    main()
