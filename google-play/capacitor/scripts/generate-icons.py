"""Regenerate launcher icons and splash screens from the Play store icon.

Usage: python3 scripts/generate-icons.py [path-to-play-icon-512.png]
Default icon path: ../store-assets/play-icon-512.png
"""
import pathlib
import sys

from PIL import Image

root = pathlib.Path(__file__).resolve().parent.parent
icon_path = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root.parent / "store-assets" / "play-icon-512.png"
icon = Image.open(icon_path).convert("RGBA")

for density, size in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
    out = root / f"android/app/src/main/res/mipmap-{density}"
    out.mkdir(parents=True, exist_ok=True)
    for name in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png"):
        icon.resize((size, size), Image.LANCZOS).save(out / name)

splash_sizes = {
    "drawable-port-mdpi": (320, 480), "drawable-port-hdpi": (480, 800),
    "drawable-port-xhdpi": (720, 1280), "drawable-port-xxhdpi": (960, 1600),
    "drawable-port-xxxhdpi": (1280, 1920), "drawable-land-mdpi": (480, 320),
    "drawable-land-hdpi": (800, 480), "drawable-land-xhdpi": (1280, 720),
    "drawable-land-xxhdpi": (1600, 960), "drawable-land-xxxhdpi": (1920, 1280),
    "drawable": (720, 1280),
}
for name, (w, h) in splash_sizes.items():
    bg = Image.new("RGBA", (w, h), (250, 246, 238, 255))
    s = min(w, h) // 2
    bg.alpha_composite(icon.resize((s, s), Image.LANCZOS), ((w - s) // 2, (h - s) // 2))
    out = root / f"android/app/src/main/res/{name}"
    out.mkdir(parents=True, exist_ok=True)
    bg.convert("RGB").save(out / "splash.png")

print("icons + splash generated")
