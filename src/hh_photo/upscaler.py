"""Optional 2x/4x super-resolution: realesrgan-ncnn-vulkan (Vulkan GPU) with a clean Pillow LANCZOS fallback."""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading

import numpy as np
from PIL import Image, ImageFilter

SR_FACTORS = {"off": 1, "2x": 2, "4x": 4}
SR_EDGE_CAPS = {"off": 0, "2x": 4096, "4x": 6400}
SR_MAX_INPUT_PX = 4_200_000  # above ~4 MP the photo is already hi-res; skipping keeps 50+ photo batches far from OOM
SR_TIMEOUT_S = 90
SR_TILES = (200, 128)  # second pass with smaller tiles when the GPU runs out of VRAM
# realesr-general-x4v3 is preferred when someone provides its ncnn files; upstream ncnn zips ship realesrgan-x4plus.
SR_MODELS = ("realesr-general-x4v3", "realesrgan-x4plus")

ENGINE_NCNN = "realesrgan_ncnn_vulkan"
ENGINE_FALLBACK = "pillow_lanczos_fallback"
ENGINE_NONE = "none"

_GPU_LOCK = threading.Lock()  # single GPU queue: never run two ncnn processes at once


@dataclass(frozen=True)
class UpscaleResult:
    arr: np.ndarray
    engine: str  # realesrgan_ncnn_vulkan | pillow_lanczos_fallback | none
    status: str  # off | upscaled | skipped_already_hires | engine_missing | engine_failed


def default_sr_dir() -> Path:
    env = os.environ.get("NAKKAS_SR_DIR")
    return Path(env).expanduser() if env else Path.home() / ".nakkas" / "sr"


def find_engine(sr_dir: Path | None) -> tuple[Path, Path, str] | None:
    """Return (binary, models_dir, model_name) if a usable install exists in sr_dir."""
    root = Path(sr_dir) if sr_dir else default_sr_dir()
    binary = root / ("realesrgan-ncnn-vulkan.exe" if sys.platform == "win32" else "realesrgan-ncnn-vulkan")
    # The binary refuses a model path whose name lacks "models" ("unknown model dir type").
    models = root / "models"
    if not binary.is_file():
        return None
    for name in SR_MODELS:
        if (models / f"{name}.param").is_file() and (models / f"{name}.bin").is_file():
            return binary, models, name
    return None


def _run_ncnn(arr: np.ndarray, binary: Path, models: Path, model: str) -> np.ndarray | None:
    h, w, _ = arr.shape
    with tempfile.TemporaryDirectory(prefix="nakkas-sr-") as td:
        src = Path(td) / "in.png"
        dst = Path(td) / "out.png"
        Image.fromarray(arr, mode="RGB").save(src, format="PNG", compress_level=1)
        for tile in SR_TILES:
            dst.unlink(missing_ok=True)
            cmd = [str(binary), "-i", str(src), "-o", str(dst), "-m", str(models), "-n", model, "-s", "4", "-t", str(tile)]
            try:
                subprocess.run(
                    cmd,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    timeout=SR_TIMEOUT_S,
                    check=False,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                )
            except subprocess.TimeoutExpired:
                return None  # a smaller tile would only be slower
            except OSError:
                return None  # wrong arch / not executable
            # The binary can exit 0 without a GPU, so trust only a correctly sized output file.
            if dst.is_file():
                try:
                    with Image.open(dst) as im:
                        if im.size == (w * 4, h * 4):
                            return np.array(im.convert("RGB"), dtype=np.uint8, copy=True)
                except Exception:
                    pass
    return None


def _pillow_upscale(arr: np.ndarray, factor: int) -> np.ndarray:
    h, w, _ = arr.shape
    img = Image.fromarray(arr, mode="RGB").resize((w * factor, h * factor), resample=Image.Resampling.LANCZOS)
    img = img.filter(ImageFilter.UnsharpMask(radius=1.1, percent=115, threshold=2))
    return np.array(img, dtype=np.uint8, copy=True)


def upscale_array(arr: np.ndarray, mode: str, sr_dir: Path | None = None) -> UpscaleResult:
    factor = SR_FACTORS[mode]
    if factor == 1:
        return UpscaleResult(arr, ENGINE_NONE, "off")
    h, w, _ = arr.shape
    if w * h > SR_MAX_INPUT_PX:
        return UpscaleResult(arr, ENGINE_NONE, "skipped_already_hires")

    engine = find_engine(sr_dir)
    if engine is None:
        return UpscaleResult(_pillow_upscale(arr, factor), ENGINE_FALLBACK, "engine_missing")
    with _GPU_LOCK:
        out = _run_ncnn(arr, *engine)
    if out is None:
        return UpscaleResult(_pillow_upscale(arr, factor), ENGINE_FALLBACK, "engine_failed")
    if factor == 2:
        # One 4x model for both modes: 4x then a clean 0.5x LANCZOS is sharper than a native 2x pass.
        out = np.array(Image.fromarray(out, mode="RGB").resize((w * 2, h * 2), resample=Image.Resampling.LANCZOS), dtype=np.uint8)
    return UpscaleResult(out, ENGINE_NCNN, "upscaled")
