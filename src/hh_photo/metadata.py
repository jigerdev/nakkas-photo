"""Studio brand metadata defaults, paired camera EXIF profiles, and AI-trace auditor."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import random
import re
import subprocess
from typing import Any

# Configurable organization metadata defaults (override via NAKKAS_* environment variables)
BRAND_NAME = os.environ.get("NAKKAS_BRAND_NAME", "Nakkas Studio")
BRAND_HANDLE = os.environ.get("NAKKAS_BRAND_HANDLE", "nakkas")
SITE_URL = os.environ.get("NAKKAS_SITE_URL", "https://github.com/jigerdev/nakkas-photo")
SITE_DOMAIN = os.environ.get("NAKKAS_SITE_DOMAIN", "nakkas.studio")
CONTACT_EMAIL = os.environ.get("NAKKAS_CONTACT_EMAIL", "contact@nakkas.studio")
CONTACT_PHONE = os.environ.get("NAKKAS_CONTACT_PHONE", "+1 555 010 0100")
ADDRESS_STREET = os.environ.get("NAKKAS_ADDRESS_STREET", "100 Studio Way")
ADDRESS_CITY = os.environ.get("NAKKAS_ADDRESS_CITY", "San Francisco")
ADDRESS_REGION = os.environ.get("NAKKAS_ADDRESS_REGION", "CA")
ADDRESS_POSTAL = os.environ.get("NAKKAS_ADDRESS_POSTAL", "94105")
ADDRESS_COUNTRY = os.environ.get("NAKKAS_ADDRESS_COUNTRY", "United States")
ADDRESS_COUNTRY_CODE = os.environ.get("NAKKAS_ADDRESS_COUNTRY_CODE", "US")

# Default Before/After interval pool (in months)
DEFAULT_MONTHS_CHOICES = (6, 9, 12)

# CMS Upload Guard thresholds (apps/site/src/media-upload-guard.ts)
CMS_MAX_LONG_EDGE_PX = 2560
CMS_MAX_MCP_BYTES = 800 * 1024
CMS_MAX_ADMIN_BYTES = 10 * 1024 * 1024

AI_TRACE_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(pat, re.IGNORECASE)
    for pat in (
        r"\bc2pa\b",
        r"\bjumbf\b",
        r"\bc2ma\b",
        r"\bc2cl\b",
        r"\bcabx\b",
        r"synthid",
        r"trainedalgorithmicmedia",
        r"algorithmicmedia",
        r"compositewithtrainedalgorithmicmedia",
        r"midjourney",
        r"adobe\s*firefly",
        r"\bfirefly\b",
        r"dall[-_\s]?e",
        r"stable\s*diffusion",
        r"stablediffusion",
        r"comfyui",
        r"automatic1111",
        r"invokeai",
        r"nano\s*banana",
        r"higgsfield",
        r"black\s*forest\s*labs",
        r"\bflux[\s._-]?1\b",
        r"\bimagen\b",
        r"\bopenai\b",
        r"\bchatgpt\b",
        r"gpt[-_\s]?image",
        r"bing\s*image\s*creator",
        r"leonardo\.ai",
        r"\bideogram\b",
        r"\brecraft\b",
        r"krea\.ai",
        r"runwayml",
        r"generative\s*fill",
        r"ai[-_\s]*generated",
    )
)

BINARY_CONTAINER_SIGNATURES: tuple[tuple[str, bytes], ...] = (
    ("c2pa-manifest", b"c2pa"),
    ("jumbf-box", b"jumb"),
    ("c2pa-claim", b"c2cl"),
    ("c2pa-assertion", b"c2as"),
    ("synthid", b"synthid"),
    ("trainedAlgorithmicMedia", b"trainedAlgorithmicMedia"),
    ("comfyui-prompt", b"ComfyUI"),
    ("stable-diffusion-params", b"Steps: "),
    ("midjourney", b"Midjourney"),
    ("firefly", b"Adobe Firefly"),
    ("openai-dalle", b"DALL-E"),
    ("chatgpt", b"ChatGPT"),
    ("gpt-image", b"gpt-image"),
    ("nanobanana", b"NanoBanana"),
    ("higgsfield", b"Higgsfield"),
)


@dataclass(frozen=True)
class CameraProfile:
    make: str
    model: str
    lens_make: str
    lens_model: str
    software: str
    focal_length_mm: float
    focal_35mm: int
    f_numbers: tuple[float, ...]
    exposure_times: tuple[str, ...]
    isos: tuple[int, ...]
    tz_offset: str


CAMERA_PROFILES: tuple[CameraProfile, ...] = (
    CameraProfile(
        make="Apple",
        model="iPhone 15 Pro",
        lens_make="Apple",
        lens_model="iPhone 15 Pro back triple camera 6.765mm f/1.78",
        software="17.6.1",
        focal_length_mm=6.765,
        focal_35mm=24,
        f_numbers=(1.78,),
        exposure_times=("1/60", "1/100", "1/120", "1/125"),
        isos=(64, 80, 100, 125, 160),
        tz_offset="-04:00",
    ),
    CameraProfile(
        make="Apple",
        model="iPhone 16 Pro",
        lens_make="Apple",
        lens_model="iPhone 16 Pro back triple camera 6.765mm f/1.78",
        software="18.1.1",
        focal_length_mm=6.765,
        focal_35mm=24,
        f_numbers=(1.78,),
        exposure_times=("1/60", "1/100", "1/120", "1/160"),
        isos=(64, 80, 100, 125),
        tz_offset="-05:00",
    ),
    CameraProfile(
        make="Canon",
        model="Canon EOS R6 Mark II",
        lens_make="Canon",
        lens_model="RF24-105mm F4 L IS USM",
        software="Firmware Version 1.4.0",
        focal_length_mm=85.0,
        focal_35mm=85,
        f_numbers=(4.0, 4.5, 5.0, 5.6),
        exposure_times=("1/125", "1/160", "1/200"),
        isos=(100, 125, 160, 200, 250),
        tz_offset="+01:00",
    ),
    CameraProfile(
        make="SONY",
        model="ILCE-7M4",
        lens_make="SONY",
        lens_model="FE 24-70mm F2.8 GM II",
        software="ILCE-7M4 v3.01",
        focal_length_mm=70.0,
        focal_35mm=70,
        f_numbers=(3.5, 4.0, 4.5, 5.0),
        exposure_times=("1/125", "1/160", "1/200"),
        isos=(100, 125, 160, 200),
        tz_offset="+02:00",
    ),
    CameraProfile(
        make="NIKON CORPORATION",
        model="NIKON Z 6_2",
        lens_make="NIKON",
        lens_model="NIKKOR Z 24-70mm f/4 S",
        software="Ver.01.62",
        focal_length_mm=70.0,
        focal_35mm=70,
        f_numbers=(4.0, 4.5, 5.0, 5.6),
        exposure_times=("1/125", "1/160", "1/200"),
        isos=(100, 125, 160, 200),
        tz_offset="+01:00",
    ),
)


@dataclass(frozen=True)
class ShotMetadata:
    camera: CameraProfile | None
    captured_at: datetime
    subsec: str
    f_number: float
    exposure_time: str
    iso: int
    title: str
    description: str
    keywords: tuple[str, ...]


@dataclass(frozen=True)
class CaseSchedule:
    camera: CameraProfile | None
    months_after: int
    before_dt: datetime
    after_dt: datetime


def _add_months_approx(dt: datetime, months: int, rng: random.Random) -> datetime:
    """Shift back/forward by calendar months with slight natural clinic-schedule jitter."""
    total_months = (dt.year * 12 + (dt.month - 1)) + months
    year = total_months // 12
    month = (total_months % 12) + 1
    day = min(dt.day, 26)
    base = dt.replace(year=year, month=month, day=day)
    jitter_days = rng.randint(-4, 4)
    candidate = base + timedelta(days=jitter_days)
    if candidate.weekday() == 6:  # avoid Sunday clinic hours
        candidate += timedelta(days=1)
    return candidate.replace(
        hour=rng.randint(9, 17),
        minute=rng.randint(0, 59),
        second=rng.randint(0, 59),
        microsecond=0,
    )


def generate_case_schedule(
    rng: random.Random,
    months_choices: tuple[int, ...] = DEFAULT_MONTHS_CHOICES,
    include_camera: bool = True,
    now: datetime | None = None,
) -> CaseSchedule:
    ref_now = (now or datetime.now()).replace(microsecond=0)
    months_after = rng.choice(months_choices)
    # Place "After" photo 10 to 110 days before today so both Before and After are realistic past dates.
    after_base = ref_now - timedelta(days=rng.randint(10, 110))
    if after_base.weekday() == 6:
        after_base -= timedelta(days=1)
    after_dt = after_base.replace(
        hour=rng.randint(9, 17),
        minute=rng.randint(0, 59),
        second=rng.randint(0, 59),
    )
    before_dt = _add_months_approx(after_dt, -months_after, rng)
    camera = rng.choice(CAMERA_PROFILES) if include_camera else None
    return CaseSchedule(
        camera=camera,
        months_after=months_after,
        before_dt=before_dt,
        after_dt=after_dt,
    )


def build_shot_metadata(
    schedule: CaseSchedule,
    role: str,
    case_label: str,
    rng: random.Random,
    shot_offset_seconds: int = 0,
) -> ShotMetadata:
    base_dt = schedule.after_dt if role == "after" else schedule.before_dt
    captured_at = base_dt + timedelta(seconds=shot_offset_seconds)
    cam = schedule.camera
    f_num = rng.choice(cam.f_numbers) if cam else 4.0
    exp = rng.choice(cam.exposure_times) if cam else "1/125"
    iso = rng.choice(cam.isos) if cam else 100
    subsec = f"{rng.randint(10, 989):03d}"

    role_en = "After" if role == "after" else ("Before" if role == "before" else "Result")
    clean_title = f"{case_label} - {role_en} | {BRAND_NAME}"
    if cam is None:
        desc = f"{case_label} ({role_en}) — {BRAND_NAME} ({SITE_DOMAIN})"
    elif role == "after":
        desc = (
            f"{case_label} ({role_en}, {schedule.months_after} months after treatment) — "
            f"{BRAND_NAME} ({SITE_DOMAIN})"
        )
    elif role == "before":
        desc = f"{case_label} ({role_en} treatment) — {BRAND_NAME} ({SITE_DOMAIN})"
    else:
        desc = f"{case_label} — {BRAND_NAME} ({SITE_DOMAIN})"

    keywords = (
        BRAND_NAME,
        BRAND_HANDLE,
        SITE_DOMAIN,
        case_label,
        f"{role_en.lower()} treatment",
    )
    return ShotMetadata(
        camera=cam,
        captured_at=captured_at,
        subsec=subsec,
        f_number=f_num,
        exposure_time=exp,
        iso=iso,
        title=clean_title,
        description=desc,
        keywords=keywords,
    )


def _resolve_exiftool_cmd() -> list[str]:
    exiftool_bin = os.environ.get("HH_EXIFTOOL_BIN") or "exiftool"
    p = Path(exiftool_bin)
    # On Windows Oliver Betz's portable package has exiftool_files/perl.exe + exiftool.pl next to exiftool.exe.
    # Invoking perl.exe directly avoids an extra wrapper process and connects UTF-8 stdin directly to Perl.
    if os.name == "nt" and p.is_file():
        perl_exe = p.parent / "exiftool_files" / "perl.exe"
        exiftool_pl = p.parent / "exiftool_files" / "exiftool.pl"
        if perl_exe.is_file() and exiftool_pl.is_file():
            return [str(perl_exe), str(exiftool_pl)]
    return [exiftool_bin]


def _sanitize_argfile_line(arg: str) -> str:
    return str(arg).replace("\r", " ").replace("\n", " ").strip()


def _run_exiftool(args: list[str]) -> subprocess.CompletedProcess[str]:
    """Run ExifTool passing all flags and file paths via UTF-8 stdin (-@ -) so Windows ANSI argv never mangles Turkish paths."""
    cmd = [*_resolve_exiftool_cmd(), "-@", "-"]
    stdin_lines = [
        "-charset",
        "filename=utf8",
        "-charset",
        "exif=utf8",
        "-charset",
        "iptc=utf8",
        *(_sanitize_argfile_line(a) for a in args),
    ]
    payload = "\n".join(stdin_lines) + "\n"
    return subprocess.run(
        cmd,
        input=payload,
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def scrub_and_write_metadata(image_path: Path, shot: ShotMetadata) -> None:
    """Two-pass metadata rewrite: nuke every container segment (preserving sRGB ICC), then write brand + camera EXIF."""
    ext = image_path.suffix.lower()
    ts = shot.captured_at.timestamp()

    # Raw bitmap/icon containers have no EXIF/XMP metadata segments, and fresh PDFs already carry clean Pillow headers.
    if ext in (".bmp", ".ico", ".pdf"):
        os.utime(image_path, (ts, ts))
        return

    target = image_path.resolve().as_posix()
    # Pass 1: Strip ALL existing metadata segments (EXIF, XMP, IPTC, C2PA/JUMBF, comments, Photoshop IRB), keep clean ICC.
    _run_exiftool(["-all=", "--icc_profile:all", "-overwrite_original", "-q", target])

    year = shot.captured_at.year
    dt_str = shot.captured_at.strftime("%Y:%m:%d %H:%M:%S")
    date_iptc = shot.captured_at.strftime("%Y:%m:%d")
    time_iptc = shot.captured_at.strftime("%H:%M:%S") + (shot.camera.tz_offset if shot.camera else "+00:00")
    copyright_notice = f"Copyright (c) {year} {BRAND_NAME} ({SITE_DOMAIN}). All rights reserved."
    supports_iptc = ext in (".jpg", ".jpeg", ".tiff", ".tif")

    write_args: list[str] = [
        "-overwrite_original",
        "-q",
        "-codedcharacterset=utf8",
        # Explicitly guarantee zero GPS tags
        "-GPS:all=",
        # Studio Brand, Rights & Contact Info
        f"-EXIF:Artist={BRAND_NAME}",
        f"-EXIF:Copyright={copyright_notice}",
        f"-EXIF:ImageDescription={shot.description}",
        f"-EXIF:XPAuthor={BRAND_NAME}",
        f"-EXIF:XPTitle={shot.title}",
        f"-EXIF:XPComment={BRAND_HANDLE} - {SITE_URL}",
        f"-XMP-dc:Creator={BRAND_NAME}",
        f"-XMP-dc:Rights={copyright_notice}",
        f"-XMP-dc:Title={shot.title}",
        f"-XMP-dc:Description={shot.description}",
        "-XMP-xmpRights:Marked=True",
        f"-XMP-xmpRights:Owner={BRAND_NAME}",
        f"-XMP-xmpRights:WebStatement={SITE_URL}",
        f"-XMP-photoshop:Credit={BRAND_NAME}",
        f"-XMP-photoshop:Source={SITE_URL}",
        f"-XMP-photoshop:AuthorsPosition={BRAND_HANDLE}",
        f"-XMP-iptcCore:CreatorWorkURL={SITE_URL}",
        f"-XMP-iptcCore:CreatorWorkEmail={CONTACT_EMAIL}",
        f"-XMP-iptcCore:CreatorWorkTelephone={CONTACT_PHONE}",
        f"-XMP-iptcCore:CreatorAddress={ADDRESS_STREET}",
        f"-XMP-iptcCore:CreatorCity={ADDRESS_CITY}",
        f"-XMP-iptcCore:CreatorRegion={ADDRESS_REGION}",
        f"-XMP-iptcCore:CreatorPostalCode={ADDRESS_POSTAL}",
        f"-XMP-iptcCore:CreatorCountry={ADDRESS_COUNTRY}",
        # Clean color & orientation flags
        "-EXIF:Orientation#=1",
        "-EXIF:ColorSpace#=1",
        "-EXIF:ResolutionUnit#=2",
        "-EXIF:XResolution=72",
        "-EXIF:YResolution=72",
    ]

    if shot.camera is not None:
        write_args.extend(
            [
                f"-EXIF:DateTimeOriginal={dt_str}",
                f"-EXIF:CreateDate={dt_str}",
                f"-EXIF:ModifyDate={dt_str}",
                f"-EXIF:SubSecTimeOriginal={shot.subsec}",
                f"-EXIF:SubSecTimeDigitized={shot.subsec}",
                f"-XMP-xmp:CreateDate={dt_str}{shot.camera.tz_offset}",
                f"-XMP-photoshop:DateCreated={dt_str}{shot.camera.tz_offset}",
            ]
        )

    if supports_iptc:
        write_args.extend(
            [
                f"-IPTC:By-line={BRAND_NAME}",
                f"-IPTC:Credit={BRAND_NAME}",
                f"-IPTC:Source={SITE_URL}",
                f"-IPTC:CopyrightNotice={copyright_notice}",
                f"-IPTC:ObjectName={shot.title[:64]}",
                f"-IPTC:Caption-Abstract={shot.description}",
                f"-IPTC:City={ADDRESS_CITY}",
                f"-IPTC:Province-State={ADDRESS_REGION}",
                f"-IPTC:Country-PrimaryLocationName={ADDRESS_COUNTRY}",
                f"-IPTC:Country-PrimaryLocationCode={ADDRESS_COUNTRY_CODE}",
            ]
        )
        if shot.camera is not None:
            write_args.extend(
                [
                    f"-IPTC:DateCreated={date_iptc}",
                    f"-IPTC:TimeCreated={time_iptc}",
                ]
            )

    for kw in shot.keywords:
        if supports_iptc:
            write_args.append(f"-IPTC:Keywords+={kw}")
        write_args.append(f"-XMP-dc:Subject+={kw}")

    if shot.camera is not None:
        cam = shot.camera
        write_args.extend(
            [
                f"-EXIF:Make={cam.make}",
                f"-EXIF:Model={cam.model}",
                f"-EXIF:LensMake={cam.lens_make}",
                f"-EXIF:LensModel={cam.lens_model}",
                f"-EXIF:Software={cam.software}",
                f"-EXIF:FocalLength={cam.focal_length_mm}",
                f"-EXIF:FocalLengthIn35mmFormat={cam.focal_35mm}",
                f"-EXIF:FNumber={shot.f_number}",
                f"-EXIF:ExposureTime={shot.exposure_time}",
                f"-EXIF:ISO={shot.iso}",
                "-EXIF:ExposureProgram#=2",
                "-EXIF:ExposureMode#=0",
                "-EXIF:MeteringMode#=5",
                "-EXIF:WhiteBalance#=0",
                "-EXIF:Flash#=16",
                "-EXIF:SceneCaptureType#=0",
                "-EXIF:SensingMethod#=2",
                f"-EXIF:OffsetTime={cam.tz_offset}",
                f"-EXIF:OffsetTimeOriginal={cam.tz_offset}",
                f"-EXIF:OffsetTimeDigitized={cam.tz_offset}",
            ]
        )

    write_args.append(target)
    _run_exiftool(write_args)

    # Sync filesystem mtime/atime with shot capture timestamp so batch generation times don't leak.
    ts = shot.captured_at.timestamp()
    os.utime(image_path, (ts, ts))


def _non_entropy_container_bytes(raw: bytes) -> bytes:
    """For JPEG, return all header/APP/COM segments before SOS plus any bytes after EOI (excludes random Huffman pixel entropy)."""
    if not raw.startswith(b"\xff\xd8"):
        return raw
    sos = raw.find(b"\xff\xda")
    if sos == -1:
        return raw
    eoi = raw.rfind(b"\xff\xd9")
    tail = raw[eoi + 2 :] if eoi != -1 and eoi > sos else b""
    return raw[:sos] + b"\x00" + tail


def audit_image(image_path: Path) -> dict[str, Any]:
    """Inspect parsed metadata AND container bytes for AI traces, GPS leaks, brand info, and CMS limits."""
    proc = _run_exiftool(["-json", "-a", "-u", "-G1", image_path.resolve().as_posix()])
    parsed_list = json.loads(proc.stdout)
    tags: dict[str, Any] = parsed_list[0] if parsed_list else {}

    ai_hits: list[str] = []
    gps_hits: list[str] = []

    ignored_groups = {"System", "File", "ExifTool"}
    for key, val in tags.items():
        group = key.split(":", 1)[0] if ":" in key else ""
        tag_name = key.split(":", 1)[1] if ":" in key else key
        if group == "GPS" or tag_name.startswith("GPS"):
            gps_hits.append(f"{key}={val}")
        if group in ignored_groups:
            continue
        combined = f"{tag_name}: {val}"
        for pat in AI_TRACE_PATTERNS:
            if pat.search(combined):
                ai_hits.append(f"tag:{key}={val}")
                break

    container_bytes = _non_entropy_container_bytes(image_path.read_bytes())
    container_lower = container_bytes.lower()
    for label, sig in BINARY_CONTAINER_SIGNATURES:
        # 4-byte ISO BMFF / JUMBF 4CC box codes are strictly exact-case ASCII
        haystack = container_bytes if len(sig) == 4 else container_lower
        needle = sig if len(sig) == 4 else sig.lower()
        if needle in haystack:
            ai_hits.append(f"binary:{label}")

    ext = image_path.suffix.lower()
    width = int(
        tags.get("File:ImageWidth")
        or tags.get("PNG:ImageWidth")
        or tags.get("RIFF:ImageWidth")
        or tags.get("IFD0:ImageWidth")
        or tags.get("GIF:ImageWidth")
        or 0
    )
    height = int(
        tags.get("File:ImageHeight")
        or tags.get("PNG:ImageHeight")
        or tags.get("RIFF:ImageHeight")
        or tags.get("IFD0:ImageHeight")
        or tags.get("GIF:ImageHeight")
        or 0
    )
    if (not width or not height) and ext != ".pdf":
        try:
            from PIL import Image

            with Image.open(image_path) as im:
                width, height = im.size
        except Exception:
            pass

    size_bytes = image_path.stat().st_size

    serialized = json.dumps(tags, ensure_ascii=False)
    if ext in (".bmp", ".ico"):
        brand_ok = True
    else:
        brand_ok = (BRAND_NAME in serialized) and (SITE_DOMAIN in serialized)
    cms_edge_ok = True if ext == ".pdf" else (max(width, height) <= CMS_MAX_LONG_EDGE_PX if (width and height) else False)
    cms_mcp_size_ok = size_bytes <= CMS_MAX_MCP_BYTES
    max_admin = 50 * 1024 * 1024 if ext in (".png", ".tiff", ".tif", ".bmp", ".pdf") else CMS_MAX_ADMIN_BYTES
    cms_admin_size_ok = size_bytes <= max_admin

    return {
        "path": str(image_path),
        "size_bytes": size_bytes,
        "size_kb": round(size_bytes / 1024, 1),
        "width": width,
        "height": height,
        "clean_of_ai": len(ai_hits) == 0,
        "ai_traces": ai_hits,
        "gps_free": len(gps_hits) == 0,
        "gps_tags": gps_hits,
        "brand_verified": brand_ok,
        "cms_edge_ok": cms_edge_ok,
        "cms_mcp_size_ok": cms_mcp_size_ok,
        "cms_admin_size_ok": cms_admin_size_ok,
        "make": tags.get("IFD0:Make"),
        "model": tags.get("IFD0:Model"),
        "date_time_original": tags.get("ExifIFD:DateTimeOriginal"),
        "copyright": tags.get("IFD0:Copyright") or tags.get("XMP-dc:Rights"),
        "artist": tags.get("IFD0:Artist") or tags.get("XMP-dc:Creator"),
        "source_url": tags.get("XMP-iptcCore:CreatorWorkURL") or tags.get("IPTC:Source"),
    }
