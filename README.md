<div align="center">

# Nakkaş — Offline AI Metadata Remover, EXIF & GPS Scrubber, Before/After Splitter & Batch Image Converter

**Remove C2PA / AI-generation metadata · Strip EXIF & GPS · Split side-by-side Before/After photos · Convert HEIC to WebP, JPG, PNG, AVIF, PDF — 100% offline on Windows, macOS, Linux & Android**

[![Download v1.0.2](https://img.shields.io/github/v/release/jigerdev/nakkas-photo?color=blue&label=Download)](https://github.com/jigerdev/nakkas-photo/releases/latest)
[![CI & Multi-OS Release](https://github.com/jigerdev/nakkas-photo/actions/workflows/ci-and-release.yml/badge.svg)](https://github.com/jigerdev/nakkas-photo/actions/workflows/ci-and-release.yml)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20Android-0078D4)](#download-nakkaş-v100)
[![License: Free for Personal Use](https://img.shields.io/badge/License-Free%20for%20Personal%20Use%20%C2%B7%20Non--Commercial-red.svg)](LICENSE)

**Free for Personal Use · Source-Available · 100% Offline**

</div>

**Nakkaş** is a free, offline desktop, Android and command-line tool that **removes AI-generation and provenance metadata** from images — `C2PA` Content Credentials, `JUMBF` manifests, `SynthID` metadata tags, and generator traces from **ChatGPT / DALL-E / `gpt-image`, Google Gemini, Midjourney, Adobe Firefly, Stable Diffusion, ComfyUI, Automatic1111, InvokeAI and Flux (Black Forest Labs)**, including PNG `tEXt` / `iTXt` / `zTXt` prompt parameters and `XMP` / `IPTC` history. It **strips EXIF and GPS location data** (verified `0 GPS` tags), can write a clean paired camera EXIF profile (`Canon`, `Sony`, `Nikon`, `Apple iPhone`), **automatically splits side-by-side Before | After photos** into separate `-before` / `-after` files, and **batch-converts folders and ZIP archives** — including iPhone **`.HEIC` / `.HEIF`** — to **WebP, JPG, PNG, AVIF, TIFF, BMP, ICO, GIF and PDF**. Nothing is uploaded: every image is processed on your own device.

---

## Table of Contents

- [Download Nakkaş v1.0.2](#download-nakkaş-v100)
- [Which File Should I Download?](#which-file-should-i-download)
- [What Nakkaş Does](#what-nakkaş-does)
- [Nakkaş vs. Online Converters & Raw CLI Tools](#nakkaş-vs-online-converters--raw-cli-tools)
- [Processing Pipeline](#processing-pipeline)
- [Supported Formats & Metadata Audit Matrix](#supported-formats--metadata-audit-matrix)
- [Desktop Quick Start (Radial Wheel HUD)](#desktop-quick-start-radial-wheel-hud)
- [Command-Line (CLI) Reference](#command-line-cli-reference)
- [Auto-Update Security](#auto-update-security)
- [Frequently Asked Questions (FAQ)](#frequently-asked-questions-faq)
- [Build & Test from Source](#build--test-from-source)
- [License](#license)
- [Author](#author)

---

## Download Nakkaş v1.0.2

Self-contained packages — **no Python, ExifTool, or other runtime to install** for the desktop and Android apps. All files are on the [**v1.0.2 release page**](https://github.com/jigerdev/nakkas-photo/releases/tag/v1.0.2).

| Platform | Architecture / Target | Direct Download | Type |
| :--- | :--- | :--- | :--- |
| **Windows 11 / 10** | 64-bit (`x86_64`) | [**`nakkas-1.0.2-x86_64.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.exe) | Installer *(Recommended)* |
| **Windows 11 / 10** | 64-bit (`x86_64`) — no install | [**`nakkas-1.0.2-x86_64-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64-portable.exe) | Portable `.exe` |
| **Windows 11 on ARM** | ARM64 (`aarch64`) — Snapdragon / Surface | [**`nakkas-1.0.2-aarch64.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-aarch64.exe) | Installer |
| **Windows 11 on ARM** | ARM64 (`aarch64`) — no install | [**`nakkas-1.0.2-aarch64-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-aarch64-portable.exe) | Portable `.exe` |
| **Windows (Legacy)** | 32-bit (`x86`) | [**`nakkas-1.0.2-x86.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86.exe) | Installer |
| **Windows (Legacy)** | 32-bit (`x86`) — no install | [**`nakkas-1.0.2-x86-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86-portable.exe) | Portable `.exe` |
| **macOS** | Universal (Apple Silicon M1–M4 + Intel) | [**`nakkas-1.0.2-universal.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-universal.dmg) | Universal DMG *(Recommended)* |
| **macOS** | Apple Silicon (`aarch64`, M1–M4) | [**`nakkas-1.0.2-aarch64.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-aarch64.dmg) | DMG |
| **macOS** | Intel (`x86_64`) | [**`nakkas-1.0.2-x86_64.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.dmg) | DMG |
| **Android 7.0 – 16** | Universal (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`) | [**`nakkas-1.0.2-universal.apk`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-universal.apk) | Signed APK |
| **Linux** | Ubuntu / Debian / Mint (`x86_64`) | [**`nakkas-1.0.2-x86_64.deb`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.deb) | `.deb` package |
| **Linux** | Any 64-bit distro (`x86_64`) | [**`nakkas-1.0.2-x86_64.AppImage`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.AppImage) | Portable AppImage |
| **CLI** | Python source + batch scripts | [**`nakkas-1.0.2-cli.zip`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-cli.zip) | CLI archive (needs `uv` + ExifTool) |
| **Checksums** | All release files | [**`SHA256SUMS.txt`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/SHA256SUMS.txt) | SHA-256 list |

### Which File Should I Download?

> [!TIP]
> - **Windows PC or laptop:** `nakkas-1.0.2-x86_64.exe`. Can't install software (work/school PC)? Use `nakkas-1.0.2-x86_64-portable.exe`. Snapdragon / Surface Pro X → the `aarch64` files. Very old 32-bit Windows → the `x86` files.
> - **Mac:** `nakkas-1.0.2-universal.dmg` works on every Mac (M1–M4 and Intel). The `aarch64` / `x86_64` DMGs are smaller single-architecture builds.
> - **Android phone or tablet:** `nakkas-1.0.2-universal.apk` — open it and allow *Install unknown apps* for your browser or file manager.
> - **Linux:** Ubuntu / Debian / Mint → `.deb` (`sudo apt install ./nakkas-1.0.2-x86_64.deb`). Other distros → `.AppImage` (`chmod +x nakkas-1.0.2-x86_64.AppImage`).
> - **Developers / scripting:** `nakkas-1.0.2-cli.zip` (see [CLI reference](#command-line-cli-reference)).
>
> Verify any download with `sha256sum -c SHA256SUMS.txt --ignore-missing` (Linux/macOS) or `Get-FileHash .\<file> -Algorithm SHA256` (Windows PowerShell).

---

## What Nakkaş Does

### 1. AI Metadata & Provenance Remover (C2PA, JUMBF, PNG prompts)
- Decodes every image to fresh raw RGB pixels (EXIF orientation applied, alpha flattened onto white) and re-encodes it, so container data — `EXIF`, `XMP`, `IPTC`, Photoshop IRB, comments, `C2PA` / `JUMBF` boxes and PNG `tEXt` / `iTXt` / `zTXt` chunks — is not carried over. Only a clean sRGB ICC profile is kept.
- A second pass runs ExifTool `-all=` on the output before any new tags are written.
- The audit scans tags **and raw bytes** for markers such as `c2pa`, `jumb`, `c2cl`, `c2as`, `synthid`, `trainedAlgorithmicMedia`, `ChatGPT`, `gpt-image`, `DALL-E`, `OpenAI`, `Imagen`, `Midjourney`, `Adobe Firefly`, `Stable Diffusion` parameters (`Steps: `), `ComfyUI`, `Automatic1111`, `InvokeAI`, `Flux.1`, `Black Forest Labs`, `Ideogram`, `Leonardo.ai`, `Recraft`, `Krea.ai`, `RunwayML`, `Generative Fill` and `AI generated`.

> [!NOTE]
> Nakkaş removes **metadata**. It does not claim to detect or remove invisible pixel-level watermarks (for example the SynthID watermark itself); it removes metadata tags and markers that reference them.

### 2. Offline EXIF & GPS Privacy Scrubber + Camera EXIF Studio
- Every output is written with `-GPS:all=` and verified for **0 GPS tags**; device serials and editing history from the source are not copied.
- Optional camera profile (default on; disable with `--no-camera`): **Apple iPhone 15 Pro / 16 Pro, Canon EOS R6 Mark II, Sony α7 IV (`ILCE-7M4`), Nikon Z 6II** with matching lens EXIF/XMP/IPTC.
- Before/After pairs share one camera; the *after* shot is dated **6, 9 or 12 months** after the *before* shot (configurable with `--months`).
- Each run writes **`report.md`** and **`report.json`** listing AI traces removed, GPS-free status, camera, capture date, size and SHA-256 per file.
- Studio/rights fields (Artist, Copyright, XMP Rights) default to "Nakkas Studio" and can be set with `NAKKAS_BRAND_NAME`, `NAKKAS_SITE_URL` and other `NAKKAS_*` environment variables.

### 3. Automatic Before & After Side-by-Side Photo Splitter
- Images with **width / height ≥ 1.22** are treated as side-by-side composites: left half → `<name>-before`, right half → `<name>-after`.
- Bright center divider lines (up to 10 px each side) are shaved and both halves are kept the same width.
- Portrait and single photos in the same folder are left whole, so mixed folders are safe.

### 4. Offline Batch Image Converter (9 Output Formats + HEIC Input)
- Inputs: folders, single files, and `.zip` archives (path-traversal-safe extraction) of `JPG`, `PNG`, `WEBP`, `GIF`, `BMP`, `AVIF`, `TIFF`, `ICO` and iPhone **`HEIC` / `HEIF`**.
- Outputs: **`WEBP`** (iterative quality search to stay **≤ 780 KB** by default, `--max-kb`), **`JPG`**, **`PNG`**, **`AVIF`**, **`TIFF`**, **`BMP`**, **`ICO`** (multi-size 16, 32, 48, 64, 128, 256 px), **`GIF`** (256-color median-cut) and **`PDF`**.
- Default framing: 4:5 cover crop at 1200 × 1500 (`--fit cover`), or keep aspect ratio with a 1600 px long edge (`--fit keep`).

### 5. Cross-Platform Desktop, Android & CLI
- **Desktop (Windows, macOS, Linux):** Electron app with an embedded Python 3.12 + Pillow + pillow-heif + NumPy + ExifTool runtime.
- **Android:** fully on-device JavaScript engine (canvas decode, binary EXIF writer, ZIP reader/writer). HEIC input depends on the phone's built-in decoder; where the WebView cannot encode AVIF, a lossless PNG is written instead.
- **CLI:** the same Python engine as the desktop app, for scripting and automation.

---

## Nakkaş vs. Online Converters & Raw CLI Tools

| Capability | **Nakkaş** | Cloud / Online Image Converters | Manual ExifTool / ImageMagick Scripts |
| :--- | :---: | :---: | :---: |
| Privacy | ✅ 100% offline, no upload | ❌ Photos uploaded to a server | ✅ Offline |
| Pixel-level rebuild (drops C2PA / JUMBF / PNG chunks) | ✅ Decode → fresh RGB → re-encode + ExifTool pass | ⚠️ Varies, rarely documented | ⚠️ Possible, you write the script |
| Binary 0-AI / 0-GPS verification report | ✅ `report.md` + `report.json` | ❌ | ❌ Manual |
| Auto side-by-side Before/After splitting | ✅ `W/H ≥ 1.22`, divider shave | ❌ | ❌ |
| Paired camera EXIF + Before/After date interval | ✅ Canon, Sony, Nikon, iPhone | ❌ | ⚠️ Manual tag writing |
| 9 output formats + HEIC input in one batch | ✅ | ⚠️ Usually one format per job | ⚠️ Needs several tools |
| Radial pie-wheel hotkey HUD (`Ctrl/⌘+Shift+H`) | ✅ | ❌ | ❌ |
| Offline Android APK | ✅ | ⚠️ Browser upload | ❌ |
| SHA-256 verified auto-updater | ✅ Desktop | n/a | n/a |
| Setup | One installer | None (but uploads) | Install & maintain tools |

---

## Processing Pipeline

```mermaid
flowchart LR
    A["1. Input<br/>Folder / ZIP / HEIC"] --> B["2. Before/After Splitter<br/>W/H ≥ 1.22, center divider shave"]
    B --> C["3. Raw RGB Pixel Rebuild<br/>+ subtle sensor normalization"]
    C --> D["4. Two-Pass Container Scrub<br/>+ optional Camera EXIF"]
    D --> E["5. 9-Format Encoder<br/>0-AI / 0-GPS report + ZIP"]
```

---

## Supported Formats & Metadata Audit Matrix

| Format | Input | Output | Notes |
| :--- | :---: | :---: | :--- |
| `JPG` / `JPEG` | ✅ | ✅ | Camera EXIF + XMP + IPTC, quality search to size budget |
| `WEBP` | ✅ | ✅ | EXIF + XMP, ≤ 780 KB default budget |
| `PNG` | ✅ | ✅ | Lossless; prompt chunks (`tEXt` / `iTXt` / `zTXt`) not carried over |
| `AVIF` | ✅ | ✅ | Quality search to size budget |
| `TIFF` | ✅ | ✅ | Deflate compression, EXIF + IPTC |
| `HEIC` / `HEIF` | ✅ | — | iPhone photos via `libheif` (desktop / CLI) |
| `GIF` | ✅ | ✅ | 256-color median-cut palette |
| `BMP` | ✅ | ✅ | No metadata container |
| `ICO` | ✅ | ✅ | 16 → 256 px multi-resolution icon |
| `PDF` | — | ✅ | One image per page |

| Metadata / trace | Result in output |
| :--- | :--- |
| GPS latitude / longitude / altitude | Removed, verified `0 GPS` |
| C2PA manifests, JUMBF boxes (`c2pa`, `jumb`, `c2cl`, `c2as`) | Removed, binary scan |
| PNG generation parameters (ComfyUI workflow, A1111 `Steps:`) | Removed |
| XMP / IPTC history, Photoshop IRB, comments | Removed |
| Original EXIF (camera, serials, software) | Removed; optional new camera profile |
| ICC color profile | Replaced with clean sRGB |

---

## Desktop Quick Start (Radial Wheel HUD)

1. Install and launch Nakkaş; it lives in the system tray / menu bar.
2. Press **`Ctrl+Shift+H`** (Windows / Linux) or **`⌘+Shift+H`** (macOS) anywhere to open the **7-sector radial wheel**:
   *Start saved profile · Split side-by-side · CMS WebP pack · Camera + JPG pack · Combined / single keep · AI & GPS audit · Convert to all 9 formats.*
3. Drop a folder, photos or a `.zip` onto a sector (or pick one with the arrow keys and `Enter`). The wheel closes and a small progress pill in the bottom-right corner tracks the job.
4. Outputs go to `Nakkas-Outputs` on your Desktop (changeable in the app), with `report.md` / `report.json`.

The app also includes usage presets (*Web/CMS, Social 4:5, Messaging/Deck, Print/Archive, Full 9-format suite*), saved custom profiles, and a 4-step interactive guide.

---

## Command-Line (CLI) Reference

The CLI zip needs [`uv`](https://docs.astral.sh/uv/) and [ExifTool](https://exiftool.org) on your `PATH` (or `HH_EXIFTOOL_BIN` pointing to it). Run `./hh-photo` (macOS / Linux) or `hh-photo.bat` (Windows).

```bash
# Clean + convert a folder or ZIP (default: 4:5 JPG with camera EXIF)
./hh-photo process ./photos.zip -o ./out

# Remove AI/GPS metadata, split side-by-side Before/After, WebP under 780 KB, zip the result
./hh-photo process ./photos --split-side-by-side --format webp --max-kb 780 --zip

# Everything at once: every output stage + reports + ZIP
./hh-photo process ./photos --all

# Audit files, folders or ZIPs for AI traces, GPS and EXIF
./hh-photo verify ./out
```

| Option | Default | Description |
| :--- | :--- | :--- |
| `--format` | `jpg` | `jpg`, `webp`, `png`, `avif`, `tiff`, `bmp`, `ico`, `gif`, `pdf` |
| `--extra-formats` | — | Extra outputs, comma-separated or `all` |
| `--fit` | `cover` | `cover` (crop to `--size`) or `keep` (aspect ratio, `--max-edge`) |
| `--size` | `1200x1500` | Target size in `cover` mode |
| `--max-edge` | `1600` | Long edge in `keep` mode |
| `--max-kb` | `780` | Size budget per image (JPG / WebP / AVIF) |
| `--months` | `6,9,12` | Before → After interval pool in months |
| `--no-camera` | off | Write rights/studio info only, no camera EXIF |
| `--split-side-by-side` | off | Split wide composites into `-before` / `-after` |
| `--all` | off | Run every stage: split, CMS WebP, camera JPG, combined JPG, audit ZIP |
| `--stages` | — | Pick stages: `split,cms_webp,camera_jpg,combined_jpg,audit_zip` |
| `--no-noise` / `--no-micro-crop` | off | Disable sensor normalization / micro edge crop |
| `--zip` | off | Also pack the output folder as `.zip` |
| `--seed` | random | Reproducible results |

`hh-photo ./folder` without a sub-command runs `process`.

---

## Auto-Update Security

| | Desktop (Windows, macOS, Linux) | Android |
| :--- | :--- | :--- |
| Check | 4 s after launch, then every 6 h, against the GitHub Releases API | On launch and from the menu |
| Allowed hosts | HTTPS only: `api.github.com`, `github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com` | HTTPS GitHub Releases API |
| Integrity | Download hashed with SHA-256 and compared to `SHA256SUMS.txt`; a mismatch deletes the file and aborts | Opens the release APK download; Android verifies the APK signature on install |
| Install | One-click **Update Now** (Windows installer & portable, `.dmg`, `.deb`, `.AppImage`) | You confirm the install |

The update check is the only network request Nakkaş makes; your images never leave the device.

---

## Frequently Asked Questions (FAQ)

### How do I completely remove C2PA and AI-generation metadata from images offline?
Drop the images (or a ZIP) on any Nakkaş wheel sector, or run `hh-photo process ./images`. Each image is decoded to raw pixels, re-encoded, then scrubbed with ExifTool `-all=`, and `report.md` confirms `0` AI markers per file.

### Does stripping EXIF data remove PNG prompt chunks or JUMBF manifests?
Plain EXIF removal often does not: Stable Diffusion / ComfyUI prompts live in PNG `tEXt` / `iTXt` chunks and C2PA lives in JUMBF boxes. Nakkaş rebuilds the file from pixels, so none of those blocks are copied, and the binary scan checks for leftovers.

### How do I automatically split side-by-side Before and After photos in bulk?
Use the *Split side-by-side* sector or `--split-side-by-side`. Every image with width/height ≥ 1.22 becomes `<name>-before` and `<name>-after`; portrait images are kept whole.

### Can I convert iPhone HEIC photos to WebP, JPG, PNG or PDF offline on Windows and Android?
Yes. The desktop apps and CLI decode HEIC/HEIF with the bundled `libheif`. On Android, HEIC input works when the phone's built-in image decoder supports it.

### Does Nakkaş upload my photos to any server?
No. All processing runs locally. The only network traffic is the update check to GitHub Releases.

### How does automatic updating verify package authenticity?
On desktop, the updater only follows HTTPS URLs on GitHub hosts, hashes the download with SHA-256 and compares it with the release's `SHA256SUMS.txt`; a mismatch is rejected. On Android, Android's own APK signature check applies.

### Is Nakkaş free and open source?
Nakkaş is **free for personal, non-commercial use** and **source-available** — you can read the code here, but it is not an OSI open-source license. Commercial use and redistribution need written permission. See [License](#license).

### What does the verification report contain?
Per file: AI traces found in the source, AI-clean and GPS-free status of the output, camera, capture date, Before → After interval, dimensions, size, and source/output SHA-256.

---

## Build & Test from Source

```bash
# Python engine: 9 formats, Unicode paths, AI/GPS audit
uv run python -m unittest discover -s tests -v

# Desktop updater: SHA-256 and host allowlist
node win-app/test-updater.mjs

# Android engine: image, EXIF and ZIP
node android-app/test-engine.mjs
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). A plain-text summary is in [README.txt](README.txt).

---

## License

Copyright © 2026 **Yunus Emre Balçın**. All Rights Reserved.

Nakkaş is released under the [**Nakkaş Non-Commercial & No-Redistribution Software License v1.0**](LICENSE) — **Free for Personal Use · Source-Available · 100% Offline**:

- **Free personal use:** download and use official releases for personal, individual, non-commercial purposes.
- **No commercial use:** business, agency, client, SaaS or other revenue-generating use requires a separate written commercial license.
- **No redistribution:** do not mirror, re-upload, resell, or publish modified or unmodified copies, forks or rebuilds of the binaries or source.

Bundled third-party components (Electron, Python, Pillow, pillow-heif, NumPy, ExifTool, Solar Icons) keep their own licenses — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Author

Built by **[Yunus Emre Balçın](https://yemre.com.tr)**. Project page: [**Nakkaş on yemre.com.tr**](https://yemre.com.tr/projeler/nakkas/).

*Nakkaş is named after the miniature artists of the Ottoman palace workshops.*
