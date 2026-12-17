================================================================================
NAKKAS PHOTO STUDIO v1.0.0 — README
100% Offline AI/GPS Metadata Sanitizer, Before/After Splitter & 9-Format Studio
Official Repository: https://github.com/jigerdev/nakkas-photo
================================================================================

1. OVERVIEW
-----------
Nakkas is a self-contained, cross-platform photo sanitization, EXIF camera
studio, side-by-side Before/After splitter, and 9-format batch image converter
for Windows, macOS, Android, Linux, and CLI.

All image processing runs 100% offline on your device:
- Strips AI provenance & tracking tags (C2PA, JUMBF, SynthID markers, ChatGPT,
  Gemini, Midjourney, Adobe Firefly, ComfyUI, Stable Diffusion, XMP/PNG prompts,
  and GPS coordinates) down to clean RGB pixels.
- Splits wide side-by-side (Before | After) composite images automatically along
  the center gutter while preserving single/portrait photos in mixed folders.
- Writes consistent camera EXIF profiles and +6 to 12 month Before/After dates,
  producing a full audit report (report.md and report.json).
- Converts batches into 9 output formats: WEBP, JPG, PNG, AVIF, TIFF, BMP, ICO,
  GIF, and PDF (with native iPhone .HEIC / .HEIF input support).
- Includes a 7-sector Radial Pie Wheel HUD (Ctrl+Shift+H / Cmd+Shift+H), Smart
  Usage Advisor presets, persistent memory profiles, a 4-step interactive live
  guide, and a built-in SHA-256 verified Auto-Updater.


2. DOWNLOAD & INSTALLATION (NO EXTERNAL DEPENDENCIES REQUIRED)
--------------------------------------------------------------
Official Downloads: https://github.com/jigerdev/nakkas-photo/releases/latest

[Windows]
  * nakkas-1.0.0-x86_64.exe           -> Windows 10/11 64-bit Installer (Recommended)
  * nakkas-1.0.0-x86_64-portable.exe  -> Windows 10/11 64-bit Portable (No install)
  * nakkas-1.0.0-aarch64.exe          -> Windows 11 ARM64 Installer (Snapdragon/Surface)
  * nakkas-1.0.0-aarch64-portable.exe -> Windows 11 ARM64 Portable
  * nakkas-1.0.0-x86.exe              -> Legacy 32-bit Windows Installer
  * nakkas-1.0.0-x86-portable.exe     -> Legacy 32-bit Windows Portable

[macOS]
  * nakkas-1.0.0-universal.dmg        -> Universal DMG (Apple Silicon M1-M4 + Intel)
  * nakkas-1.0.0-aarch64.dmg          -> Apple Silicon DMG (M1 / M2 / M3 / M4)
  * nakkas-1.0.0-x86_64.dmg           -> Intel Mac DMG

[Android]
  * nakkas-1.0.0-universal.apk        -> Android 7.0 - 16 Universal APK (All CPUs)

[Linux]
  * nakkas-1.0.0-x86_64.deb           -> Ubuntu / Debian / Mint / Deepin package
  * nakkas-1.0.0-x86_64.AppImage      -> Portable AppImage (chmod +x nakkas-*.AppImage)


3. QUICK USAGE
--------------
- Desktop Shortcut: Press Ctrl+Shift+H (Windows/Linux) or Cmd+Shift+H (macOS)
  anywhere to summon the 7-sector Pie Wheel HUD.
- Drag & Drop: Drop any folder, multiple photos, or a .ZIP archive directly onto
  a wheel sector or onto the desktop shortcut. The wheel closes immediately and
  a non-blocking bottom-right pill tracks live progress.
- Auto-Update: Nakkas automatically checks GitHub Releases for updates, verifies
  SHA-256 checksums against SHA256SUMS.txt, and offers a 1-click "Update Now"
  upgrade inside the app and system tray.


4. LICENSE (NON-COMMERCIAL USE ONLY — NO REDISTRIBUTION)
--------------------------------------------------------
Copyright (c) 2026 Yunus Emre Balcin. All Rights Reserved.

- FREE PERSONAL USE: Free to download and use from official GitHub Releases for
  personal, individual, non-commercial use only.
- NO COMMERCIAL USE: Commercial, corporate, agency, enterprise, SaaS, or
  revenue-generating use is STRICTLY PROHIBITED without a prior written
  commercial license from the Copyright Holder.
- NO REDISTRIBUTION: Copying, mirroring, redistributing, reselling, repackaging,
  or publishing modified or unmodified copies of this software or source code
  is STRICTLY PROHIBITED.

See LICENSE and THIRD_PARTY_NOTICES.md for full legal terms.
================================================================================
