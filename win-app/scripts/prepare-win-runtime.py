#!/usr/bin/env python3
"""Prepare self-contained Windows runtimes (x64, arm64, ia32) with Embedded Python 3.12.16 + Pillow/NumPy/HEIF + ExifTool + HH Photo Studio .ico."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import shutil
import tarfile
import time
import urllib.request
import zipfile

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
WIN_APP = ROOT / "win-app"
CACHE_DIR = WIN_APP / "vendor" / "cache"
BUILD_DIR = WIN_APP / "build"
ASSETS_DIR = WIN_APP / "assets"

PBS_BASE = "https://github.com/astral-sh/python-build-standalone/releases/download/20261215"
EXIFTOOL_VER = "13.69"

WIN_ARCH_CONFIG = {
    "x64": {
        "pbs_url": f"{PBS_BASE}/cpython-3.12.16%2B20261215-x86_64-pc-windows-msvc-install_only_stripped.tar.gz",
        "pbs_cache": "pbs-win-x64-3.12.16.tar.gz",
        "wheel_tag": "win_amd64",
        "packages": ("pillow", "pillow_heif", "numpy"),
        "exif_bits": "64",
    },
    "arm64": {
        "pbs_url": f"{PBS_BASE}/cpython-3.12.16%2B20261215-aarch64-pc-windows-msvc-install_only_stripped.tar.gz",
        "pbs_cache": "pbs-win-arm64-3.12.16.tar.gz",
        "wheel_tag": "win_arm64",
        "packages": ("pillow", "pillow_heif", "numpy"),
        "exif_bits": "64",
    },
    "ia32": {
        "pbs_url": f"{PBS_BASE}/cpython-3.12.16%2B20261215-i686-pc-windows-msvc-install_only_stripped.tar.gz",
        "pbs_cache": "pbs-win-ia32-3.12.16.tar.gz",
        "wheel_tag": "win32",
        "packages": ("pillow", "numpy"),  # shortcut: pillow_heif has no 32-bit x86 wheel; upgrade if upstream adds win32
        "exif_bits": "32",
    },
}


def download(url: str, dest: Path, min_bytes: int = 500_000) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size >= min_bytes:
        print(f"[cache] {dest.name} ({dest.stat().st_size // 1024} KB)")
        return dest
    last_err: Exception | None = None
    for attempt in range(1, 7):
        try:
            print(f"[download attempt {attempt}] {url} -> {dest.name}")
            req = urllib.request.Request(url, headers={"User-Agent": "curl/8.5.0"})
            with urllib.request.urlopen(req, timeout=180) as resp, open(dest, "wb") as out:
                shutil.copyfileobj(resp, out)
            if dest.stat().st_size < min_bytes:
                raise RuntimeError(f"Downloaded file unexpectedly small: {dest} ({dest.stat().st_size} bytes)")
            print(f"[ok] {dest.name} ({dest.stat().st_size // 1024} KB)")
            return dest
        except Exception as exc:
            last_err = exc
            if dest.exists():
                dest.unlink(missing_ok=True)
            wait_s = min(40, 3 * attempt * attempt)
            print(f"[retry] {dest.name} failed ({exc}); sleeping {wait_s}s...")
            time.sleep(wait_s)
    raise RuntimeError(f"Failed to download {url} after 6 attempts: {last_err}")


def setup_embedded_python(target_rt_dir: Path | None = None, arch: str = "x64") -> None:
    cfg = WIN_ARCH_CONFIG[arch]
    rt_base = target_rt_dir or (WIN_APP / "vendor" / f"runtime-win-{arch}")
    py_tar = download(cfg["pbs_url"], CACHE_DIR / cfg["pbs_cache"], min_bytes=5_000_000)
    py_dir = rt_base / "python"
    if py_dir.exists():
        shutil.rmtree(py_dir)
    rt_base.mkdir(parents=True, exist_ok=True)

    with tarfile.open(py_tar, "r:gz") as tf:
        tf.extractall(rt_base, filter="data")

    assert (py_dir / "python.exe").exists(), f"python.exe missing in {py_dir}"
    site_packages = py_dir / "Lib" / "site-packages"
    site_packages.mkdir(parents=True, exist_ok=True)

    wheel_tag = cfg["wheel_tag"]
    wheels_dir = CACHE_DIR / f"wheels_{wheel_tag}"
    wheels_dir.mkdir(parents=True, exist_ok=True)

    for pkg in cfg["packages"]:
        if not list(wheels_dir.glob(f"{pkg}-*.whl")):
            meta_url = f"https://pypi.org/pypi/{pkg.replace('_', '-')}/json"
            with urllib.request.urlopen(meta_url, timeout=60) as r:
                data = json.load(r)
            ver = data["info"]["version"]
            files = data["releases"][ver]
            candidates = [
                f
                for f in files
                if f["filename"].endswith(".whl")
                and ("cp312" in f["filename"] or "abi3" in f["filename"])
                and f["filename"].endswith(f"{wheel_tag}.whl")
            ]
            if not candidates:
                raise RuntimeError(f"No {wheel_tag} cp312 wheel found on PyPI for {pkg} {ver}")
            whl = candidates[0]
            download(whl["url"], wheels_dir / whl["filename"], min_bytes=100_000)

    for whl_path in sorted(wheels_dir.glob("*.whl")):
        print(f"[wheel-win-{arch}] extracting {whl_path.name}")
        with zipfile.ZipFile(whl_path) as zf:
            zf.extractall(site_packages)

    # pip moves "<pkg>.data/platlib|purelib/*" into site-packages; plain unzip doesn't (libheif DLLs live there on Windows)
    for data_dir in site_packages.glob("*.data"):
        for sub in ("platlib", "purelib"):
            for item in (data_dir / sub).glob("*") if (data_dir / sub).is_dir() else []:
                target = site_packages / item.name
                if target.is_dir():
                    shutil.rmtree(target)
                elif target.exists():
                    target.unlink()
                shutil.move(str(item), str(target))
        shutil.rmtree(data_dir, ignore_errors=True)

    for test_dir in site_packages.rglob("tests"):
        if test_dir.is_dir() and "numpy" in str(test_dir):
            shutil.rmtree(test_dir, ignore_errors=True)

    dst_pkg = site_packages / "hh_photo"
    if dst_pkg.exists():
        shutil.rmtree(dst_pkg)
    shutil.copytree(ROOT / "src" / "hh_photo", dst_pkg)
    print(f"[ok] Standalone Windows ({arch}) Python 3.12.16 + wheels + hh_photo -> {py_dir}")


def setup_exiftool(target_rt_dir: Path | None = None, arch: str = "x64") -> None:
    bits = WIN_ARCH_CONFIG[arch]["exif_bits"]
    rt_base = target_rt_dir or (WIN_APP / "vendor" / f"runtime-win-{arch}")
    et_url = f"https://sourceforge.net/projects/exiftool/files/exiftool-{EXIFTOOL_VER}_{bits}.zip/download"
    et_zip = download(et_url, CACHE_DIR / f"exiftool-{EXIFTOOL_VER}_{bits}.zip")
    et_dir = rt_base / "exiftool"
    if et_dir.exists():
        shutil.rmtree(et_dir)
    et_dir.mkdir(parents=True, exist_ok=True)

    tmp_extract = CACHE_DIR / f"_et_extract_{bits}"
    if tmp_extract.exists():
        shutil.rmtree(tmp_extract)
    with zipfile.ZipFile(et_zip) as zf:
        zf.extractall(tmp_extract)

    children = [c for c in tmp_extract.iterdir()]
    src_root = children[0] if (len(children) == 1 and children[0].is_dir()) else tmp_extract

    exe_found = False
    for item in src_root.iterdir():
        if item.is_file() and item.name.lower().startswith("exiftool") and item.suffix.lower() == ".exe":
            shutil.copy2(item, et_dir / "exiftool.exe")
            exe_found = True
        elif item.is_dir() and item.name == "exiftool_files":
            shutil.copytree(item, et_dir / "exiftool_files")

    shutil.rmtree(tmp_extract, ignore_errors=True)
    if not exe_found:
        raise RuntimeError(f"exiftool.exe could not be extracted from Windows {bits}-bit archive.")
    print(f"[ok] Windows {bits}-bit ExifTool {EXIFTOOL_VER} ({arch}) -> {et_dir / 'exiftool.exe'}")


def generate_app_icons() -> None:
    """Render supersampled 1024->256px Windows 11 Fluent 2 squircle icon + multi-size .ico + tray PNG."""
    BUILD_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    S = 1024
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = 76
    draw.rounded_rectangle([pad, pad + 16, S - pad, S - pad + 16], radius=220, fill=(5, 12, 28, 130))

    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    px = grad.load()
    for y in range(pad, S - pad):
        ty = (y - pad) / float(S - 2 * pad)
        for x in range(pad, S - pad):
            tx = (x - pad) / float(S - 2 * pad)
            r = int(12 + 18 * (1 - ty) + 14 * tx)
            g = int(38 + 92 * (1 - ty) + 55 * tx)
            b = int(86 + 135 * (1 - ty) + 34 * tx)
            px[x, y] = (min(255, r), min(255, g), min(255, b), 255)

    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([pad, pad, S - pad, S - pad], radius=216, fill=255)
    img = Image.alpha_composite(img, Image.composite(grad, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle([pad + 4, pad + 4, S - pad - 4, S - pad - 4], radius=212, outline=(120, 215, 255, 115), width=8)

    cx, cy = S // 2, S // 2
    orbit_r = 278
    draw.ellipse([cx - orbit_r, cy - orbit_r, cx + orbit_r, cy + orbit_r], outline=(96, 205, 255, 95), width=10)

    for i in range(6):
        ang = math.radians(-90 + i * 60)
        nx = int(cx + orbit_r * math.cos(ang))
        ny = int(cy + orbit_r * math.sin(ang))
        nr = 44
        fill_c = (76, 194, 255, 245) if i < 5 else (210, 230, 255, 210)
        draw.ellipse([nx - nr - 8, ny - nr - 8, nx + nr + 8, ny + nr + 8], fill=(0, 120, 212, 75))
        draw.ellipse([nx - nr, ny - nr, nx + nr, ny + nr], fill=fill_c, outline=(255, 255, 255, 220), width=6)

    core_r = 162
    draw.ellipse([cx - core_r - 18, cy - core_r - 18, cx + core_r + 18, cy + core_r + 18], fill=(76, 194, 255, 70))
    draw.ellipse([cx - core_r, cy - core_r, cx + core_r, cy + core_r], fill=(14, 30, 58, 245), outline=(125, 220, 255, 245), width=12)

    inner_r = 112
    draw.pieslice([cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r], start=90, end=270, fill=(44, 118, 198, 225))
    draw.pieslice([cx - inner_r, cy - inner_r, cx + inner_r, cy + inner_r], start=-90, end=90, fill=(56, 214, 178, 245))
    draw.line([(cx, cy - inner_r - 14), (cx, cy + inner_r + 14)], fill=(255, 255, 255, 255), width=14)

    icon_512 = img.resize((512, 512), Image.Resampling.LANCZOS)
    icon_256 = img.resize((256, 256), Image.Resampling.LANCZOS)
    icon_256.save(ASSETS_DIR / "icon.png", format="PNG")
    icon_512.save(BUILD_DIR / "icon.png", format="PNG")
    img.resize((64, 64), Image.Resampling.LANCZOS).save(ASSETS_DIR / "tray.png", format="PNG")

    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    icon_256.save(BUILD_DIR / "icon.ico", format="ICO", sizes=ico_sizes)
    print(f"[ok] Multi-res Windows 11 .ico + tray PNG -> {BUILD_DIR / 'icon.ico'}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--arch", default="x64", choices=["x64", "arm64", "ia32", "all"])
    args = ap.parse_args()
    archs = ("x64", "arm64", "ia32") if args.arch == "all" else (args.arch,)
    for a in archs:
        rt = WIN_APP / "vendor" / f"runtime-win-{a}"
        setup_embedded_python(rt, arch=a)
        setup_exiftool(rt, arch=a)
    generate_app_icons()
    print(f"ALL WINDOWS RUNTIME ASSETS READY ({', '.join(archs)}).")
