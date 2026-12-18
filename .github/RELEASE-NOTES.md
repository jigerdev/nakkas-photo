## Downloads

**Nakkaş v1.0.2** — offline AI metadata remover (C2PA, JUMBF, PNG prompts), EXIF & GPS scrubber, automatic Before/After side-by-side splitter, and 9-format batch image converter with iPhone HEIC input for Windows, macOS, Linux and Android.

> **Free for Personal Use · Source-Available · 100% Offline:** Desktop and Android packages are self-contained (no Python or ExifTool to install). Not sure which file to pick? See [Which File Should I Download?](https://github.com/jigerdev/nakkas-photo#which-file-should-i-download).

### Windows (Windows 10 / 11 / Legacy 32-bit)

| Package | Architecture | Type |
| :--- | :--- | :--- |
| [**`nakkas-1.0.2-x86_64.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.exe) | **64-bit (`x86_64`) — Standard Windows 10 / 11** | **Installer (Recommended)** |
| [**`nakkas-1.0.2-x86_64-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64-portable.exe) | 64-bit (`x86_64`) — Standard Windows 10 / 11 | Portable (No Install) |
| [**`nakkas-1.0.2-aarch64.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-aarch64.exe) | ARM64 (`aarch64`) — Windows 11 on ARM / Snapdragon / Surface | Installer |
| [**`nakkas-1.0.2-aarch64-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-aarch64-portable.exe) | ARM64 (`aarch64`) — Windows 11 on ARM | Portable (No Install) |
| [**`nakkas-1.0.2-x86.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86.exe) | 32-bit (`x86`) — Legacy 32-bit Windows | Installer |
| [**`nakkas-1.0.2-x86-portable.exe`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86-portable.exe) | 32-bit (`x86`) — Legacy 32-bit Windows | Portable (No Install) |

### macOS (Apple Silicon & Intel)

| Package | Architecture | Type |
| :--- | :--- | :--- |
| [**`nakkas-1.0.2-universal.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-universal.dmg) | **Universal (`Apple Silicon M1–M4 + Intel`)** | **Universal DMG (Recommended)** |
| [**`nakkas-1.0.2-aarch64.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-aarch64.dmg) | Apple Silicon (`aarch64` — M1 / M2 / M3 / M4) | DMG Disk Image |
| [**`nakkas-1.0.2-x86_64.dmg`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.dmg) | Intel (`x86_64`) | DMG Disk Image |

### Android (Phones & Tablets)

| Package | Compatibility | Type |
| :--- | :--- | :--- |
| [**`nakkas-1.0.2-universal.apk`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-universal.apk) | **Android 7.0 – 16 (`arm64-v8a`, `armeabi-v7a`, `x86`, `x86_64`)** | **Signed Universal APK (Recommended)** |

### Linux & CLI

| Package | Distribution / Target | Type |
| :--- | :--- | :--- |
| [**`nakkas-1.0.2-x86_64.deb`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.deb) | **Ubuntu / Debian / Linux Mint / Deepin (`x86_64`)** | **`.deb` Package (Recommended)** |
| [**`nakkas-1.0.2-x86_64.AppImage`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-x86_64.AppImage) | Any 64-bit Linux Distribution | Portable AppImage (`chmod +x`) |
| [**`nakkas-1.0.2-cli.zip`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/nakkas-1.0.2-cli.zip) | Cross-Platform Python CLI & Batch Scripts (needs `uv` + ExifTool) | Portable CLI Archive |
| [**`SHA256SUMS.txt`**](https://github.com/jigerdev/nakkas-photo/releases/download/v1.0.2/SHA256SUMS.txt) | All Release Binaries | SHA-256 Checksums |

---

## Highlights in Nakkaş 1.0.2

- **7-Sector Radial Wheel HUD & Background Pill:** Global hotkey overlay (`Ctrl+Shift+H` / `⌘+Shift+H`) and touch wheel with spring animations and Solar Bold-Duotone glass-medallion icons.
- **AI Metadata & GPS Scrubber:** Rebuilds every image from raw pixels and removes C2PA / JUMBF manifests, XMP, IPTC, PNG `tEXt`/`iTXt`/`zTXt` prompt chunks, and GPS coordinates; optional paired camera EXIF profiles (Canon, Sony, Nikon, iPhone) with `report.md` & `report.json` verification.
- **Auto Before | After Side-by-Side Splitter:** Splits wide composites (`W/H ≥ 1.22`) into `-before` / `-after` files and shaves the center divider, while keeping portrait photos whole in mixed folders.
- **9 Output Formats + `.HEIC` Input:** Batch conversion to `WEBP`, `JPG`, `PNG`, `AVIF`, `TIFF`, `BMP`, `ICO`, `GIF`, and `PDF`, with Smart Usage Advisor presets, persistent memory profiles, and an interactive 4-step guide.
- **SHA-256 Verified Auto-Updater:** Desktop builds check GitHub Releases in the background and install a 1-click update after verifying it against `SHA256SUMS.txt` (Windows installer & portable, macOS, `.deb`, `.AppImage`); Android shows an update banner that opens the new APK download.

> **License Notice:** Free for personal, non-commercial end-user use only (source-available, not open source). Commercial use and redistribution are strictly prohibited. See [`LICENSE`](https://github.com/jigerdev/nakkas-photo/blob/main/LICENSE).

Built by [Yunus Emre Balçın](https://yemre.com.tr) · [Project page](https://yemre.com.tr/projeler/nakkas/)
