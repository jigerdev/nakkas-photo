"""Pixel-level rebuild, micro-crop, natural CMOS sensor noise, and Standart CMS encoder."""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import io
from pathlib import Path
import random

import numpy as np
from PIL import Image, ImageCms, ImageFile, ImageOps

from .metadata import CMS_MAX_LONG_EDGE_PX
from .upscaler import upscale_array

ImageFile.LOAD_TRUNCATED_IMAGES = True
# Explicit decompression-bomb guard: warn above 120 MP, refuse above 240 MP.
Image.MAX_IMAGE_PIXELS = 120_000_000
try:
    import pillow_heif

    pillow_heif.register_heif_opener()
except Exception:
    pass

SRGB_ICC_BYTES: bytes = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()


@dataclass(frozen=True)
class TransformOptions:
    # Target size (width, height); None means keep original aspect ratio clamped to max_edge.
    target_size: tuple[int, int] | None = (1200, 1500)
    max_edge: int = 1600
    output_format: str = "jpg"  # "jpg" or "webp"
    max_bytes: int = 780 * 1024  # Safely under Standart CMS 800 KB MCP limit
    noise_sigma: float = 1.05  # Natural ISO 100-160 CMOS luminance shot-noise
    micro_crop_max_ratio: float = 0.007  # 0.3% - 0.7% asymmetric edge shift to break DCT/pHash/watermark grids
    upscale: str = "off"  # off | 2x | 4x super-resolution before crop/resize/texture
    sr_dir: Path | None = None  # realesrgan-ncnn-vulkan install dir (None: NAKKAS_SR_DIR or ~/.nakkas/sr)
    edge_ceiling: int = CMS_MAX_LONG_EDGE_PX  # raised only for upscaled non-CMS outputs


@dataclass(frozen=True)
class TransformResult:
    source_sha256: str
    output_sha256: str
    source_size: tuple[int, int]
    output_size: tuple[int, int]
    quality_used: int
    bytes_written: int
    sr_engine: str = "none"
    sr_status: str = "off"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _decode_to_fresh_rgb(path: Path) -> tuple[np.ndarray, tuple[int, int]]:
    """Decode any raster image (including HEIC/16-bit/CMYK/truncated), apply EXIF orientation safely, strip alpha onto white, and copy raw RGB pixels."""
    with Image.open(path) as src:
        try:
            if getattr(src, "n_frames", 1) > 1:
                src.seek(0)
        except Exception:
            pass
        try:
            oriented = ImageOps.exif_transpose(src)
        except Exception:
            oriented = src
        orig_size = oriented.size
        if oriented.mode in ("I;16", "I;16L", "I;16B", "I"):
            arr16 = np.asarray(oriented)
            if arr16.dtype == np.uint16:
                arr8 = (arr16 // 257).astype(np.uint8)
            else:
                arr8 = np.clip(arr16, 0, 255).astype(np.uint8)
            rgb_img = Image.fromarray(arr8, mode="L").convert("RGB")
        elif oriented.mode in ("RGBA", "LA") or (oriented.mode == "P" and "transparency" in oriented.info):
            rgba = oriented.convert("RGBA")
            white = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            rgb_img = Image.alpha_composite(white, rgba).convert("RGB")
        elif oriented.mode != "RGB":
            # Convert CMYK / Grayscale / float cleanly to sRGB 8-bit
            if oriented.mode == "CMYK" and "icc_profile" in oriented.info:
                try:
                    in_prof = ImageCms.ImageCmsProfile(io.BytesIO(oriented.info["icc_profile"]))
                    out_prof = ImageCms.createProfile("sRGB")
                    rgb_img = ImageCms.profileToProfile(oriented, in_prof, out_prof, outputMode="RGB")
                except Exception:
                    rgb_img = oriented.convert("RGB")
            else:
                rgb_img = oriented.convert("RGB")
        else:
            rgb_img = oriented
        # Copy into raw numpy buffer so zero Pillow .info/.text/.tag_v2 chunks survive in memory.
        arr = np.array(rgb_img, dtype=np.uint8, copy=True)
    return arr, orig_size


def _apply_micro_crop(arr: np.ndarray, rng: random.Random, max_ratio: float) -> np.ndarray:
    if max_ratio <= 0:
        return arr
    h, w, _ = arr.shape
    if h < 64 or w < 64:
        return arr
    min_r = max_ratio * 0.45
    top = max(1, int(round(h * rng.uniform(min_r, max_ratio))))
    bottom = max(1, int(round(h * rng.uniform(min_r, max_ratio))))
    left = max(1, int(round(w * rng.uniform(min_r, max_ratio))))
    right = max(1, int(round(w * rng.uniform(min_r, max_ratio))))
    if h - top - bottom < 32 or w - left - right < 32:
        return arr
    return arr[top : h - bottom, left : w - right]


def _resize_image(
    img: Image.Image,
    opts: TransformOptions,
    forced_size: tuple[int, int] | None = None,
) -> Image.Image:
    if forced_size is not None:
        return ImageOps.fit(
            img,
            forced_size,
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.45),
        )
    if opts.target_size is not None:
        tw, th = opts.target_size
        return ImageOps.fit(
            img,
            (tw, th),
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.45),
        )

    # Preserve aspect ratio while clamping longest edge <= CMS limit
    cap = min(opts.max_edge, opts.edge_ceiling)
    w, h = img.size
    longest = max(w, h)
    if longest > cap:
        scale = cap / float(longest)
        nw = max(2, int(round(w * scale)))
        nh = max(2, int(round(h * scale)))
    else:
        nw, nh = w, h
    # Keep even dimensions for clean 4:2:0 / 4:4:4 chroma subsampling blocks
    nw -= nw % 2
    nh -= nh % 2
    nw = max(2, nw)
    nh = max(2, nh)
    if (nw, nh) == img.size:
        return img
    return img.resize((nw, nh), resample=Image.Resampling.LANCZOS)


def _apply_sensor_isp_texture(arr: np.ndarray, seed: int, sigma: float) -> np.ndarray:
    """Simulate subtle real CMOS luminance/chroma photon noise and +/-0.25% WB micro-gain."""
    if sigma <= 0:
        return arr
    np_rng = np.random.default_rng(seed)
    flt = arr.astype(np.float32)

    # Tiny natural white-balance / exposure micro-variation (+/- 0.25%)
    wb_gains = np_rng.uniform(0.9975, 1.0025, size=(1, 1, 3)).astype(np.float32)
    flt *= wb_gains

    # Correlated luminance shot-noise (slightly stronger in midtones/highlights like photon noise) + faint chroma read-noise
    h, w, _ = flt.shape
    luma_scale = 0.65 + 0.35 * (flt.mean(axis=2, keepdims=True) / 255.0)
    luma_noise = np_rng.normal(0.0, sigma, size=(h, w, 1)).astype(np.float32) * luma_scale
    chroma_noise = np_rng.normal(0.0, sigma * 0.32, size=(h, w, 3)).astype(np.float32)

    out = np.clip(np.rint(flt + luma_noise + chroma_noise), 0, 255).astype(np.uint8)
    return out


ALL_OUTPUT_FORMATS = ("jpg", "webp", "png", "avif", "tiff", "bmp", "ico", "gif", "pdf")


def normalize_output_format(fmt: str) -> str:
    f = fmt.lower().strip().lstrip(".")
    if f in ("jpeg", "jfif"):
        return "jpg"
    if f == "tif":
        return "tiff"
    if f not in ALL_OUTPUT_FORMATS:
        raise ValueError(f"Desteklenmeyen çıktı formatı: {fmt}")
    return f


def _encode_within_budget(img: Image.Image, fmt: str, max_bytes: int, rng: random.Random) -> tuple[bytes, int]:
    fmt = normalize_output_format(fmt)
    if fmt == "png":
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True, compress_level=9, icc_profile=SRGB_ICC_BYTES)
        return buf.getvalue(), 100
    if fmt == "tiff":
        buf = io.BytesIO()
        img.save(buf, format="TIFF", compression="tiff_adobe_deflate", icc_profile=SRGB_ICC_BYTES)
        return buf.getvalue(), 100
    if fmt == "bmp":
        buf = io.BytesIO()
        img.save(buf, format="BMP")
        return buf.getvalue(), 100
    if fmt == "gif":
        buf = io.BytesIO()
        pal = img.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
        pal.save(buf, format="GIF", optimize=True)
        return buf.getvalue(), 100
    if fmt == "ico":
        buf = io.BytesIO()
        ico_base = ImageOps.fit(img, (256, 256), method=Image.Resampling.LANCZOS)
        ico_base.save(
            buf,
            format="ICO",
            sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
        )
        return buf.getvalue(), 100
    if fmt == "pdf":
        buf = io.BytesIO()
        img.save(
            buf,
            format="PDF",
            resolution=150.0,
            title="Nakkas Studio Clinical Visual",
            author="Nakkas Studio",
            creator="Nakkas Studio (nakkas.studio)",
            producer="https://github.com/jigerdev/nakkas",
        )
        return buf.getvalue(), 100

    if fmt == "avif":
        qualities = [rng.randint(84, 87), 80, 76, 72, 66, 60]
    elif fmt == "jpg":
        qualities = [rng.randint(91, 94), 89, 86, 83, 80, 76, 72]
    else:
        qualities = [rng.randint(89, 92), 89, 86, 83, 80, 76, 72]

    last_bytes = b""
    last_q = qualities[-1]

    for q in qualities:
        buf = io.BytesIO()
        if fmt == "webp":
            img.save(
                buf,
                format="WEBP",
                quality=q,
                method=6,
                icc_profile=SRGB_ICC_BYTES,
            )
        elif fmt == "avif":
            img.save(
                buf,
                format="AVIF",
                quality=q,
                icc_profile=SRGB_ICC_BYTES,
            )
        else:
            # subsampling=2 (4:2:0) at <=86 or 0 (4:4:4) at >=89 mimics real camera JPEG encoders while hitting size budget.
            subsampling = 0 if q >= 90 else 2
            img.save(
                buf,
                format="JPEG",
                quality=q,
                subsampling=subsampling,
                optimize=True,
                progressive=False,
                icc_profile=SRGB_ICC_BYTES,
            )
        data = buf.getvalue()
        last_bytes = data
        last_q = q
        if len(data) <= max_bytes:
            return data, q

    return last_bytes, last_q


def _split_side_by_side_array(arr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Split a combined Left=Before / Right=After array and shave any center bright divider line."""
    h, w, _ = arr.shape
    if w < 8:
        return arr.copy(), arr.copy()
    mid = w // 2
    flt = arr.astype(np.float32)

    max_shave = min(10, max(1, mid - 2))
    left_trim = mid
    while left_trim > mid - max_shave:
        col = flt[:, left_trim - 1, :]
        if col.mean() > 236.0 and col.std() < 10.0:
            left_trim -= 1
        else:
            break

    right_trim = mid
    while right_trim < mid + max_shave:
        col = flt[:, right_trim, :]
        if col.mean() > 236.0 and col.std() < 10.0:
            right_trim += 1
        else:
            break

    # Keep both halves equal width so Before and After share identical geometry
    half_w = max(2, min(left_trim, w - right_trim))
    before_arr = arr[:, :half_w].copy()
    after_arr = arr[:, w - half_w :].copy()
    return before_arr, after_arr


def _process_rgb_array_to_file(
    raw_rgb: np.ndarray,
    orig_size: tuple[int, int],
    src_hash: str,
    dst_path: Path,
    opts: TransformOptions,
    rng: random.Random,
    forced_size: tuple[int, int] | None = None,
) -> TransformResult:
    sr = upscale_array(raw_rgb, opts.upscale, opts.sr_dir)
    cropped = _apply_micro_crop(sr.arr, rng, opts.micro_crop_max_ratio)
    clean_pil = Image.fromarray(cropped, mode="RGB")
    resized_pil = _resize_image(clean_pil, opts, forced_size=forced_size)

    textured_arr = _apply_sensor_isp_texture(
        np.array(resized_pil, dtype=np.uint8, copy=True),
        seed=rng.getrandbits(32),
        sigma=opts.noise_sigma,
    )
    final_pil = Image.fromarray(textured_arr, mode="RGB")

    encoded_bytes, q_used = _encode_within_budget(
        final_pil,
        fmt=opts.output_format,
        max_bytes=opts.max_bytes,
        rng=rng,
    )
    dst_path.parent.mkdir(parents=True, exist_ok=True)
    dst_path.write_bytes(encoded_bytes)
    out_hash = hashlib.sha256(encoded_bytes).hexdigest()

    return TransformResult(
        source_sha256=src_hash,
        output_sha256=out_hash,
        source_size=orig_size,
        output_size=final_pil.size,
        quality_used=q_used,
        bytes_written=len(encoded_bytes),
        sr_engine=sr.engine,
        sr_status=sr.status,
    )


def transform_image_pixels(
    src_path: Path,
    dst_path: Path,
    opts: TransformOptions,
    rng: random.Random,
    forced_size: tuple[int, int] | None = None,
) -> TransformResult:
    src_hash = sha256_file(src_path)
    raw_rgb, orig_size = _decode_to_fresh_rgb(src_path)
    return _process_rgb_array_to_file(raw_rgb, orig_size, src_hash, dst_path, opts, rng, forced_size=forced_size)


def split_and_transform_side_by_side(
    src_path: Path,
    before_dst: Path,
    after_dst: Path,
    opts: TransformOptions,
    rng: random.Random,
) -> tuple[TransformResult, TransformResult]:
    """Split a side-by-side Before|After image into two separate sanitized photos with locked dimensions."""
    src_hash = sha256_file(src_path)
    raw_rgb, _ = _decode_to_fresh_rgb(src_path)
    before_rgb, after_rgb = _split_side_by_side_array(raw_rgb)
    half_orig = (before_rgb.shape[1], before_rgb.shape[0])

    b_res = _process_rgb_array_to_file(before_rgb, half_orig, src_hash, before_dst, opts, rng)
    locked = b_res.output_size if opts.target_size is None else None
    a_res = _process_rgb_array_to_file(after_rgb, half_orig, src_hash, after_dst, opts, rng, forced_size=locked)
    return b_res, a_res
