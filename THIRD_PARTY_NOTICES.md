# Third-Party Open-Source Notices

Nakkaş original code and assets are Copyright © 2026 Yunus Emre Balçın (All Rights Reserved) under the [Nakkaş Non-Commercial & No-Redistribution License](LICENSE).

Prebuilt packages bundle the following unmodified third-party open-source runtime components, which remain governed by their respective upstream licenses:

- **Electron** — MIT License (`https://github.com/electron/electron`)
- **Python (`python-build-standalone`)** — PSF License v2 (`https://github.com/astral-sh/python-build-standalone`)
- **Pillow** — MIT-CMU / HPND License (`https://github.com/python-pillow/Pillow`)
- **Pillow-HEIF** — Apache License 2.0 (`https://github.com/bigcat88/pillow_heif`)
- **NumPy** — BSD 3-Clause License (`https://github.com/numpy/numpy`)
- **Solar Icon Set (480 Design / Iconify)** — Creative Commons Attribution 4.0 International (`CC BY 4.0`, `https://github.com/480-Design/Solar-Icon-Set`)
- **ExifTool by Phil Harvey** — Invoked as an unmodified standalone subprocess tool under the Perl Artistic License / GNU GPL (`https://exiftool.org`)

## Optional AI Upscaling Engine (downloaded on demand)

Not bundled in the installers. When you click "AI Motorunu İndir", Nakkaş downloads the official, unmodified `realesrgan-ncnn-vulkan-20220424` release zip from `github.com/xinntao/Real-ESRGAN` (v0.2.5.0), verifies its pinned SHA-256 and extracts only the executable, the `realesrgan-x4plus` model files (and `vcomp140.dll` on Windows) into the app's user-data folder. These components are permissively licensed (no GPL/AGPL):

- **Real-ESRGAN** (incl. `realesrgan-x4plus` model weights) — BSD 3-Clause License, Copyright (c) 2021, Xintao Wang (`https://github.com/xinntao/Real-ESRGAN`)
- **realesrgan-ncnn-vulkan** — MIT License, Copyright (c) 2021 Xintao Wang (`https://github.com/xinntao/Real-ESRGAN-ncnn-vulkan`)
- **NCNN** — BSD 3-Clause License, Copyright (C) 2017 THL A29 Limited, a Tencent company (`https://github.com/Tencent/ncnn`)
- **Microsoft OpenMP runtime (`vcomp140.dll`, Windows only)** — redistributable Visual C++ runtime file shipped inside the upstream Windows zip, under the Microsoft Visual C++ Redistributable license terms
