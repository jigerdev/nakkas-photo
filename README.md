<div align="center">

# Nakkaş

**100% Offline AI/GPS Metadata Sanitizer, Before/After Splitter, Camera EXIF Studio & 9-Format Batch Image Converter**

[![License: MIT](https://img.shields.io/badge/License-MIT-brightgreen.svg)](LICENSE)
[![CI & Multi-OS Release](https://github.com/jigerdev/nakkas-photo/actions/workflows/ci-and-release.yml/badge.svg)](https://github.com/jigerdev/nakkas-photo/actions/workflows/ci-and-release.yml)
[![Latest Release](https://img.shields.io/github/v/release/jigerdev/nakkas-photo?color=blue&label=Download)](https://github.com/jigerdev/nakkas-photo/releases/latest)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Android%20%7C%20Linux-0078D4)](#downloads)

</div>

---

**Nakkaş** (*named after the master miniature & visual artisans of the Ottoman imperial atelier*) is a free, open-source, cross-platform visual processing studio that runs **100% offline** across **Windows (`x86_64`, `ARM64`, `32-bit x86`, `Portable`), macOS (`Universal`, `Apple Silicon`, `Intel`), Android (`Universal APK`), Linux (`.deb`, `.AppImage`), and CLI**.

It strips AI generation provenance and tracking metadata (**C2PA, JUMBF, SynthID markers, ChatGPT / `gpt-image`, Gemini, Midjourney, Adobe Firefly, ComfyUI, Stable Diffusion, XMP/PNG prompts, and GPS coordinates**) down to raw pixels, automatically splits side-by-side **Before | After** composites along the center divider, writes consistent camera/studio EXIF profiles, and converts batches into **9 image & document formats (`WEBP`, `JPG`, `PNG`, `AVIF`, `TIFF`, `BMP`, `ICO`, `GIF`, `PDF`)** with native iPhone **`.HEIC` / `.HEIF`** input support.

---

## Downloads

Grab the prebuilt, zero-dependency package for your device from [**Releases (`v1.0.0`)**](https://github.com/jigerdev/nakkas-photo/releases/latest):

| Platform | Architecture / Target | Direct Download | Type |
| :--- | :--- | :--- | :--- |
| **Windows** | 64-bit (`x86_64`) — Windows 10 / 11 | [**`nakkas-1.0.0-x86_64.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86_64.exe) | Installer *(Recommended)* |
| **Windows** | 64-bit (`x86_64`) — No Install | [**`nakkas-1.0.0-x86_64-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86_64-portable.exe) | Portable `.exe` |
| **Windows** | ARM64 (`aarch64`) — Snapdragon / Surface | [**`nakkas-1.0.0-aarch64.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-aarch64.exe) | Installer |
| **Windows** | ARM64 (`aarch64`) — No Install | [**`nakkas-1.0.0-aarch64-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-aarch64-portable.exe) | Portable `.exe` |
| **Windows** | 32-bit (`x86`) — Legacy Windows | [**`nakkas-1.0.0-x86.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86.exe) | Installer |
| **Windows** | 32-bit (`x86`) — No Install | [**`nakkas-1.0.0-x86-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86-portable.exe) | Portable `.exe` |
| **macOS** | Universal (`Apple Silicon M1–M4 + Intel`) | [**`nakkas-1.0.0-universal.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-universal.dmg) | Universal DMG *(Recommended)* |
| **macOS** | Apple Silicon (`aarch64` — M1 / M2 / M3 / M4) | [**`nakkas-1.0.0-aarch64.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-aarch64.dmg) | DMG |
| **macOS** | Intel (`x86_64`) | [**`nakkas-1.0.0-x86_64.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86_64.dmg) | DMG |
| **Android** | Universal (`arm64-v8a`, `armeabi-v7a`, `x86_64`) | [**`nakkas-1.0.0-universal.apk`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-universal.apk) | Android 7.0 – 16 APK |
| **Linux** | Debian / Ubuntu / Mint / Deepin (`x86_64`) | [**`nakkas-1.0.0-x86_64.deb`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86_64.deb) | `.deb` Package |
| **Linux** | Any Distro (`x86_64`) | [**`nakkas-1.0.0-x86_64.AppImage`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-x86_64.AppImage) | Portable AppImage |
| **CLI** | Cross-Platform Python Archive | [**`nakkas-1.0.0-cli.zip`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.0/nakkas-1.0.0-cli.zip) | CLI Bundle |

---

## Key Features

- **Annular Sector / Pie Wheel HUD (`Ctrl+Shift+H` / `⌘+Shift+H` / Touch):**
  - 7-sector rounded-fillet radial wheel with spring physics, Solar Bold-Duotone glass-medallion micro-animated icons, and a non-blocking bottom-right background progress pill.
- **Zero-Server, Zero-Dependency Architecture:**
  - Desktop installers ship with a self-contained **Python 3.12 + Pillow + Pillow-HEIF (`libheif`) + NumPy + ExifTool** runtime. The Android app runs a pure client-side binary image, EXIF, and ZIP engine completely offline on-device.
- **Pixel-Level AI & GPS Trace Sanitization:**
  - Decodes images into clean RGB arrays, strips 100% of container metadata (`C2PA`, `JUMBF`, `XMP`, `IPTC`, `PNG tEXt/iTXt`, `GPS`), applies subtle sensor normalization, and verifies `0 AI traces` & `0 GPS tags` with an automated `report.md` / `report.json` audit report.
- **Smart Side-by-Side Before | After Auto-Splitter:**
  - Detects vertical dividers/gutters across composite wide images (`W/H >= 1.22`), trims center border artifacts, and pairs `before` / `after` shots with deterministic camera profiles and `+6–12 month` capture intervals while keeping portrait images intact.
- **9 Output Formats + Smart Usage Advisor & Memory Profiles:**
  - Convert batches into `WEBP`, `JPG`, `PNG`, `AVIF`, `TIFF`, `BMP`, `ICO`, `GIF`, and `PDF`, with built-in purpose presets (*Web/CMS, Social 4:5, Messaging/Deck, Print/Archive, Full 9-Format Suite*), persistent custom profiles, and a 4-step interactive live-preview guide.
- **Built-In SHA-256 Verified Auto-Updater:**
  - Automatically checks GitHub Releases for new versions in the background, notifies with a 1-click **"Update Now"** banner & system tray alert, verifies the downloaded package against `SHA256SUMS.txt`, and upgrades in place across Windows (Installer & Portable), macOS (`.dmg`), Linux (`.deb` & `.AppImage`), and Android (`.apk`).

---

## Building from Source

### 1. Core Python Engine & Unit Tests (`src/hh_photo`)

```bash
# Run full pipeline test suite (9 formats, AI/GPS audit, Unicode paths, Zip-Slip protection)
uv run python -m unittest discover -s tests -v

# Run CLI batch conversion
./hh-photo "/path/to/photos-or-archive.zip" -o ./output/batch --all --fit keep --zip
```

Optional environment variables customize organization XMP/IPTC tags when needed:
`NAKKAS_BRAND_NAME`, `NAKKAS_BRAND_HANDLE`, `NAKKAS_SITE_URL`, `NAKKAS_SITE_DOMAIN`, `NAKKAS_CONTACT_EMAIL`, `NAKKAS_CONTACT_PHONE`.

### 2. Desktop App (`win-app` — Windows, macOS, Linux)

```bash
cd win-app
npm install
npm start
```

### 3. Android App (`android-app` — Android 7.0+ Universal APK)

```bash
node android-app/test-engine.mjs
cd android-app && gradle assembleRelease
```

---

## License

Released under the [**MIT License**](LICENSE) — free for personal and commercial use. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for bundled open-source runtime attributions.
