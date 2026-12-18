================================================================================
NAKKAS v1.0.2 — README
Offline AI Metadata Remover, EXIF & GPS Scrubber, Before/After Splitter
and 9-Format Batch Image Converter
Free for Personal Use · Source-Available · 100% Offline
Official Repository: https://github.com/jigerdev/nakkas-photo
================================================================================

1. OVERVIEW
-----------
Nakkas is a free (personal use) offline tool for Windows, macOS, Linux,
Android and the command line. Every image is processed on your own device;
nothing is uploaded.

- Removes AI-generation and provenance metadata: C2PA Content Credentials,
  JUMBF manifests, SynthID metadata tags, and generator traces from ChatGPT /
  DALL-E / gpt-image, Google Gemini, Midjourney, Adobe Firefly, Stable
  Diffusion, ComfyUI, Automatic1111, InvokeAI and Flux, including PNG
  tEXt/iTXt/zTXt prompt chunks and XMP/IPTC history. Images are rebuilt from
  raw RGB pixels, then scrubbed again with ExifTool.
  (Metadata only: invisible pixel watermarks are not claimed to be removed.)
- Strips EXIF and GPS location data (verified 0 GPS tags) and can write a
  clean paired camera profile (Apple iPhone 15 Pro / 16 Pro, Canon EOS R6
  Mark II, Sony A7 IV, Nikon Z 6II) with a 6, 9 or 12 month Before -> After
  interval. Each run writes report.md and report.json.
- Splits side-by-side Before | After photos (width/height >= 1.22) into
  <name>-before and <name>-after files, shaving the center divider; portrait
  photos in the same folder stay whole.
- Batch-converts folders and .ZIP archives (including iPhone .HEIC/.HEIF) to
  9 formats: WEBP (<= 780 KB by default), JPG, PNG, AVIF, TIFF, BMP,
  ICO (16-256 px), GIF (256 colors) and PDF.
- Desktop: 7-sector radial wheel (Ctrl+Shift+H / Cmd+Shift+H), usage presets,
  saved profiles, a 4-step guide and a SHA-256 verified auto-updater.


2. WHICH FILE SHOULD I DOWNLOAD? (NO PYTHON OR EXIFTOOL TO INSTALL)
-------------------------------------------------------------------
Release page: https://github.com/jigerdev/nakkas-photo/releases/tag/v1.0.2

[Windows]
  * nakkas-1.0.2-x86_64.exe           -> Windows 10/11 64-bit Installer (Recommended)
  * nakkas-1.0.2-x86_64-portable.exe  -> Windows 10/11 64-bit Portable (no install)
  * nakkas-1.0.2-aarch64.exe          -> Windows 11 on ARM Installer (Snapdragon/Surface)
  * nakkas-1.0.2-aarch64-portable.exe -> Windows 11 on ARM Portable
  * nakkas-1.0.2-x86.exe              -> Legacy 32-bit Windows Installer
  * nakkas-1.0.2-x86-portable.exe     -> Legacy 32-bit Windows Portable

[macOS]
  * nakkas-1.0.2-universal.dmg        -> Every Mac: Apple Silicon M1-M4 + Intel (Recommended)
  * nakkas-1.0.2-aarch64.dmg          -> Apple Silicon only (M1 / M2 / M3 / M4)
  * nakkas-1.0.2-x86_64.dmg           -> Intel Mac only

[Android]
  * nakkas-1.0.2-universal.apk        -> Android 7.0 - 16, all CPUs
                                         (allow "Install unknown apps")

[Linux]
  * nakkas-1.0.2-x86_64.deb           -> Ubuntu / Debian / Mint
                                         sudo apt install ./nakkas-1.0.2-x86_64.deb
  * nakkas-1.0.2-x86_64.AppImage      -> Any 64-bit distro
                                         chmod +x nakkas-1.0.2-x86_64.AppImage

[CLI]
  * nakkas-1.0.2-cli.zip              -> Python CLI + batch scripts
                                         (needs uv and ExifTool on PATH)

[Checksums]
  * SHA256SUMS.txt                    -> sha256sum -c SHA256SUMS.txt --ignore-missing


3. QUICK USAGE
--------------
- Desktop: press Ctrl+Shift+H (Windows/Linux) or Cmd+Shift+H (macOS) to open
  the radial wheel. Drop a folder, photos or a .ZIP onto a sector. The wheel
  closes and a small bottom-right pill shows progress. Outputs go to
  Nakkas-Outputs on your Desktop.
- CLI:  ./hh-photo process ./photos --split-side-by-side --format webp --zip
        ./hh-photo verify ./output
- Updates: the desktop app checks GitHub Releases at launch and every 6 hours,
  verifies downloads against SHA256SUMS.txt and offers 1-click "Update Now".
  Android shows a banner that opens the new APK download. The update check is
  the only network request; your images never leave the device.


4. LICENSE (FREE FOR PERSONAL USE — NON-COMMERCIAL — NO REDISTRIBUTION)
----------------------------------------------------------------------
Copyright (c) 2026 Yunus Emre Balcin. All Rights Reserved.
Nakkas Non-Commercial & No-Redistribution Software License v1.0
(source-available, not open source).

- FREE PERSONAL USE: Download and use official GitHub releases for personal,
  individual, non-commercial purposes.
- NO COMMERCIAL USE: Business, agency, client, SaaS or other
  revenue-generating use requires a prior written commercial license.
- NO REDISTRIBUTION: Do not mirror, re-upload, resell, repackage, or publish
  modified or unmodified copies, forks or rebuilds of this software or code.

See LICENSE and THIRD_PARTY_NOTICES.md for the full terms.


5. AUTHOR
---------
Yunus Emre Balcin — https://yemre.com.tr
Project page: https://yemre.com.tr/projeler/nakkas/
================================================================================
