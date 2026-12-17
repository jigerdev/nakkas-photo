#!/usr/bin/env python3
"""Build complete Windows 11 x64 HH-Photo-Studio-Setup-1.0.0.exe installer natively on Linux."""

from __future__ import annotations

import os
from pathlib import Path
import shutil
import subprocess
import sys

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
WIN_APP = ROOT / "win-app"
BUILD_DIR = WIN_APP / "build"
DIST_DIR = WIN_APP / "dist"
OUT_DELIVERY_DIR = ROOT / "output" / "hh-53-teslim"


def render_wizard_bitmaps() -> None:
    """Create crisp 24-bit BMP banners for NSIS Modern UI 2 Welcome (164x314) and Header (150x57)."""
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    icon = Image.open(BUILD_DIR / "icon.png").convert("RGBA")

    # Welcome / Finish sidebar (164 x 314)
    w_im = Image.new("RGB", (164, 314), (13, 25, 48))
    px = w_im.load()
    for y in range(314):
        t = y / 313.0
        for x in range(164):
            px[x, y] = (
                int(10 + 14 * (1 - t)),
                int(24 + 48 * (1 - t)),
                int(52 + 88 * (1 - t)),
            )
    d = ImageDraw.Draw(w_im)
    d.ellipse([82 - 72, 118 - 72, 82 + 72, 118 + 72], outline=(76, 194, 255), width=2)
    d.ellipse([82 - 54, 118 - 54, 82 + 54, 118 + 54], outline=(55, 214, 154), width=1)
    ic_big = icon.resize((96, 96), Image.Resampling.LANCZOS)
    w_im.paste(ic_big, (34, 70), ic_big)
    w_im.save(BUILD_DIR / "welcome.bmp", format="BMP")

    # Header banner (150 x 57)
    h_im = Image.new("RGB", (150, 57), (15, 32, 62))
    hpx = h_im.load()
    for y in range(57):
        for x in range(150):
            tx = x / 149.0
            hpx[x, y] = (int(242 - 220 * tx), int(246 - 200 * tx), int(252 - 165 * tx))
    ic_sm = icon.resize((42, 42), Image.Resampling.LANCZOS)
    h_im.paste(ic_sm, (98, 8), ic_sm)
    h_im.save(BUILD_DIR / "header.bmp", format="BMP")
    print("[ok] NSIS Modern UI 2 wizard bitmaps generated.")


def sync_hh_photo_into_runtime() -> None:
    dst = WIN_APP / "vendor" / "runtime-win-x64" / "python" / "Lib" / "site-packages" / "hh_photo"
    if dst.exists():
        shutil.rmtree(dst)
    shutil.copytree(ROOT / "src" / "hh_photo", dst)
    print(f"[ok] Synced latest hh_photo -> {dst}")


def find_makensis() -> tuple[Path, Path]:
    nsis_cache = Path.home() / ".cache" / "electron-builder" / "nsis"
    candidates = sorted(nsis_cache.glob("nsis-*/linux/makensis"))
    if not candidates:
        raise FileNotFoundError("makensis not found in ~/.cache/electron-builder/nsis/")
    bin_path = candidates[-1]
    return bin_path, bin_path.parent.parent


def main() -> None:
    win_rt = WIN_APP / "vendor" / "runtime-win-x64"
    legacy_rt = WIN_APP / "vendor" / "runtime"
    if not (win_rt / "python" / "python.exe").exists():
        if (legacy_rt / "python" / "python.exe").exists():
            shutil.move(str(legacy_rt), str(win_rt))
        else:
            subprocess.run([sys.executable, str(WIN_APP / "scripts" / "prepare-win-runtime.py")], check=True)
            if (legacy_rt / "python" / "python.exe").exists() and not win_rt.exists():
                shutil.move(str(legacy_rt), str(win_rt))

    sync_hh_photo_into_runtime()
    render_wizard_bitmaps()

    print("[step] Packing Windows x64 Electron app (win-unpacked) + patching PE icon & VersionInfo...")
    subprocess.run(
        ["npx", "electron-builder", "--win", "dir", "--x64"],
        cwd=WIN_APP,
        check=True,
    )

    unpacked_dir = DIST_DIR / "win-unpacked"
    if not (unpacked_dir / "Nakkas.exe").exists():
        raise FileNotFoundError(f"Expected unpacked exe missing: {unpacked_dir / 'Nakkas.exe'}")

    OUT_DELIVERY_DIR.mkdir(parents=True, exist_ok=True)
    out_exe = OUT_DELIVERY_DIR / "nakkas-1.0.0-x86_64.exe"

    makensis_bin, nsis_dir = find_makensis()
    print(f"[step] Building NSIS Modern UI 2 Turkish Setup -> {out_exe}")
    env = {**os.environ, "NSISDIR": str(nsis_dir)}
    subprocess.run(
        [
            str(makensis_bin),
            "-V2",
            f"-DBUILD_DIR={BUILD_DIR}",
            f"-DUNPACKED_DIR={unpacked_dir}",
            f"-DOUT_EXE={out_exe}",
            str(BUILD_DIR / "setup.nsi"),
        ],
        cwd=WIN_APP,
        env=env,
        check=True,
    )

    size_mb = out_exe.stat().st_size / (1024 * 1024)
    print(f"[SUCCESS] Windows 11 Setup ready: {out_exe} ({size_mb:.1f} MB)")


if __name__ == "__main__":
    main()
