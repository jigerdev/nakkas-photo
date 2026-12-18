#!/usr/bin/env python3
"""Prepare embedded runtimes & build native installers for ALL 3 OSes: Windows (.exe), Linux (.AppImage + .deb), macOS (.dmg + .zip for arm64 & x64)."""

from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[2]
WIN_APP = ROOT / "win-app"
VENDOR_DIR = WIN_APP / "vendor"
CACHE_DIR = VENDOR_DIR / "cache"
BUILD_DIR = WIN_APP / "build"
DIST_DIR = WIN_APP / "dist"
OUT_DELIVERY = ROOT / "output" / "hh-53-teslim"

PBS_RELEASE = "20261215"
PBS_PYVER = "3.12.16"
EXIFTOOL_VER = "13.69"
EXIFTOOL_PERL_URL = f"https://github.com/exiftool/exiftool/archive/refs/tags/{EXIFTOOL_VER}.tar.gz"

UNIX_TARGETS = {
    "linux-x64": {
        "pbs_url": f"https://github.com/astral-sh/python-build-standalone/releases/download/{PBS_RELEASE}/cpython-{PBS_PYVER}%2B{PBS_RELEASE}-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz",
        "wheel_tags": ("manylinux_2_28_x86_64", "manylinux_2_27_x86_64", "manylinux_2_17_x86_64", "manylinux2014_x86_64"),
    },
    "mac-arm64": {
        "pbs_url": f"https://github.com/astral-sh/python-build-standalone/releases/download/{PBS_RELEASE}/cpython-{PBS_PYVER}%2B{PBS_RELEASE}-aarch64-apple-darwin-install_only_stripped.tar.gz",
        "wheel_tags": ("macosx_11_0_arm64", "macosx_12_0_arm64", "macosx_14_0_arm64"),
    },
    "mac-x64": {
        "pbs_url": f"https://github.com/astral-sh/python-build-standalone/releases/download/{PBS_RELEASE}/cpython-{PBS_PYVER}%2B{PBS_RELEASE}-x86_64-apple-darwin-install_only_stripped.tar.gz",
        "wheel_tags": ("macosx_10_9_x86_64", "macosx_10_13_x86_64", "macosx_10_15_x86_64", "macosx_11_0_x86_64", "macosx_14_0_x86_64", "universal2"),
    },
}


def download(url: str, dest: Path, min_bytes: int = 200_000) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size >= min_bytes:
        print(f"[cache] {dest.name} ({dest.stat().st_size // 1024} KB)")
        return dest
    last_err: Exception | None = None
    for attempt in range(1, 7):
        try:
            print(f"[download attempt {attempt}] {url} -> {dest.name}")
            req = urllib.request.Request(url, headers={"User-Agent": "curl/8.5.0"})
            with urllib.request.urlopen(req, timeout=240) as resp, open(dest, "wb") as out:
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


def fetch_pypi_wheel(pkg: str, wheel_tags: tuple[str, ...], cache_subdir: Path) -> Path:
    cache_subdir.mkdir(parents=True, exist_ok=True)
    prefix = pkg.lower().replace("-", "_")
    existing = list(cache_subdir.glob(f"{prefix}-*.whl"))
    if existing:
        return existing[0]

    meta_url = f"https://pypi.org/pypi/{pkg.replace('_', '-')}/json"
    with urllib.request.urlopen(meta_url, timeout=60) as r:
        data = json.load(r)

    # Search latest release first, falling back to recent releases if latest lacks a tag (e.g. macOS x86_64)
    versions = [data["info"]["version"]] + sorted(data["releases"].keys(), reverse=True)[:12]
    for ver in versions:
        files = data["releases"].get(ver, [])
        candidates = [
            f
            for f in files
            if f["filename"].endswith(".whl")
            and ("cp312" in f["filename"] or "abi3" in f["filename"])
            and any(tag in f["filename"] for tag in wheel_tags)
        ]
        if candidates:
            whl = candidates[0]
            return download(whl["url"], cache_subdir / whl["filename"], min_bytes=100_000)

    raise RuntimeError(f"Could not find cp312 wheel for {pkg} matching tags {wheel_tags}")


def ensure_executable(p: Path) -> None:
    if p.exists() and not p.is_symlink():
        mode = p.stat().st_mode
        p.chmod(mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def prepare_perl_exiftool_master() -> Path:
    tar_path = download(EXIFTOOL_PERL_URL, CACHE_DIR / f"Image-ExifTool-{EXIFTOOL_VER}.tar.gz", min_bytes=1_000_000)
    master = CACHE_DIR / f"exiftool-perl-{EXIFTOOL_VER}"
    if (master / "exiftool").exists():
        return master
    if master.exists():
        shutil.rmtree(master)
    tmp_dir = CACHE_DIR / "_et_perl_tmp"
    if tmp_dir.exists():
        shutil.rmtree(tmp_dir)
    with tarfile.open(tar_path, "r:gz") as tf:
        tf.extractall(tmp_dir, filter="data")
    extracted = next(p for p in tmp_dir.iterdir() if p.is_dir() and (p / "exiftool").exists())
    master.mkdir(parents=True, exist_ok=True)
    shutil.copy2(extracted / "exiftool", master / "exiftool")
    shutil.copytree(extracted / "lib", master / "lib")
    ensure_executable(master / "exiftool")
    shutil.rmtree(tmp_dir, ignore_errors=True)
    return master


def prepare_win_x64_runtime() -> None:
    win_rt = VENDOR_DIR / "runtime-win-x64"
    # Ensure full python-build-standalone Windows Python (has Lib/os.py, no python312._pth) + pillow_heif
    has_full_pbs = (win_rt / "python" / "Lib" / "os.py").exists()
    has_heif = (win_rt / "python" / "Lib" / "site-packages" / "pillow_heif").exists()
    if not (has_full_pbs and has_heif and (win_rt / "exiftool" / "exiftool.exe").exists()):
        subprocess.run(["python3", str(WIN_APP / "scripts" / "prepare-win-runtime.py")], check=True)

    dst_pkg = win_rt / "python" / "Lib" / "site-packages" / "hh_photo"
    if dst_pkg.exists():
        shutil.rmtree(dst_pkg)
    shutil.copytree(ROOT / "src" / "hh_photo", dst_pkg)
    print(f"[ok] Windows x64 runtime ready -> {win_rt}")


def prepare_unix_runtime(target_key: str, cfg: dict, perl_exiftool_master: Path) -> None:
    rt_dir = VENDOR_DIR / f"runtime-{target_key}"
    py_dir = rt_dir / "python"
    site_packages = py_dir / "lib" / "python3.12" / "site-packages"

    has_heif = (site_packages / "pillow_heif").exists()
    if not ((py_dir / "bin" / "python3").exists() and has_heif):
        if rt_dir.exists():
            shutil.rmtree(rt_dir)
        rt_dir.mkdir(parents=True, exist_ok=True)

        tar_file = download(cfg["pbs_url"], CACHE_DIR / f"pbs-{target_key}-{PBS_PYVER}.tar.gz", min_bytes=5_000_000)
        with tarfile.open(tar_file, "r:gz") as tf:
            tf.extractall(rt_dir, filter="data")
        assert (py_dir / "bin" / "python3").exists(), f"Missing bin/python3 in {py_dir}"

        whl_cache = CACHE_DIR / f"wheels-{target_key}"
        for pkg in ("pillow", "pillow_heif", "numpy"):
            whl = fetch_pypi_wheel(pkg, cfg["wheel_tags"], whl_cache)
            print(f"[{target_key}] unpacking {whl.name}")
            with zipfile.ZipFile(whl) as zf:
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

        # Prune numpy tests to keep AppImage / DMG lean
        for test_dir in site_packages.rglob("tests"):
            if test_dir.is_dir() and "numpy" in str(test_dir):
                shutil.rmtree(test_dir, ignore_errors=True)

    # Ensure executable bits on python binaries
    for b in (py_dir / "bin").glob("python*"):
        ensure_executable(b)

    # Copy pure-Perl ExifTool 13.69
    et_dst = rt_dir / "exiftool"
    if et_dst.exists():
        shutil.rmtree(et_dst)
    shutil.copytree(perl_exiftool_master, et_dst)
    ensure_executable(et_dst / "exiftool")

    # Sync latest hh_photo
    dst_pkg = site_packages / "hh_photo"
    if dst_pkg.exists():
        shutil.rmtree(dst_pkg)
    shutil.copytree(ROOT / "src" / "hh_photo", dst_pkg)
    print(f"[ok] {target_key} runtime ready -> {rt_dir}")


def build_windows_installer() -> Path:
    from build_setup_helpers import run_windows_nsis
    return run_windows_nsis()


def main() -> None:
    OUT_DELIVERY.mkdir(parents=True, exist_ok=True)
    perl_et = prepare_perl_exiftool_master()
    prepare_win_x64_runtime()
    for t_key, cfg in UNIX_TARGETS.items():
        prepare_unix_runtime(t_key, cfg, perl_et)

    # Verify Linux embedded runtime actually executes hh_photo --help on this machine!
    chk = subprocess.run(
        [str(VENDOR_DIR / "runtime-linux-x64" / "python" / "bin" / "python3"), "-m", "hh_photo.cli", "--help"],
        env={**os.environ, "HH_EXIFTOOL_BIN": str(VENDOR_DIR / "runtime-linux-x64" / "exiftool" / "exiftool")},
        capture_output=True,
        text=True,
        check=True,
    )
    assert "hh-photo" in chk.stdout
    print("[verified] Embedded Linux x64 Python 3.12 + Pillow + NumPy + ExifTool runs standalone!")

    # 1) Build Linux AppImage & .deb
    print("\n=== [1/3] BUILDING LINUX (.AppImage + .deb) ===")
    subprocess.run(["npx", "electron-builder", "--linux", "AppImage", "deb", "--x64"], cwd=WIN_APP, check=True)
    for f in DIST_DIR.glob("*.AppImage"):
        dst = OUT_DELIVERY / "nakkas-1.0.0-x86_64.AppImage"
        shutil.copy2(f, dst)
        ensure_executable(dst)
        print(f"[DELIVERED] {dst} ({dst.stat().st_size / (1024*1024):.1f} MB)")
    for f in DIST_DIR.glob("*.deb"):
        dst = OUT_DELIVERY / "nakkas-1.0.0-x86_64.deb"
        shutil.copy2(f, dst)
        print(f"[DELIVERED] {dst} ({dst.stat().st_size / (1024*1024):.1f} MB)")

    # 2) Build macOS (Apple Silicon arm64 + Intel x64) .app zip bundles
    print("\n=== [2/3] BUILDING MACOS (Apple Silicon arm64 + Intel x64) ===")
    subprocess.run(["npx", "electron-builder", "--mac", "zip", "--arm64", "--x64"], cwd=WIN_APP, check=True)
    for f in sorted(DIST_DIR.glob("*-mac*.zip")):
        arch_tag = "aarch64" if "arm64" in f.name else "x86_64"
        dst = OUT_DELIVERY / f"nakkas-1.0.0-{arch_tag}-macos.zip"
        shutil.copy2(f, dst)
        print(f"[DELIVERED] {dst} ({dst.stat().st_size / (1024*1024):.1f} MB)")

    # 3) Build Windows 10/11 Setup (.exe)
    print("\n=== [3/3] BUILDING WINDOWS 10/11 SETUP (.exe) ===")
    subprocess.run([sys.executable, str(WIN_APP / "scripts" / "build-setup.py")], check=True)

    print("\nALL 3 OPERATING SYSTEM PACKAGES BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    main()
