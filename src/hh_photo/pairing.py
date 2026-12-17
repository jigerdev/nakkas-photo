"""Smart Before/After pair discovery, AI-filename sanitization, and SEO slug assignment."""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
import re
import unicodedata
import zipfile

SUPPORTED_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".jfif",
    ".png",
    ".webp",
    ".avif",
    ".heic",
    ".heif",
    ".bmp",
    ".tif",
    ".tiff",
    ".gif",
    ".ico",
}

SKIP_DIR_NAMES = {
    "__macosx",
    "system volume information",
    "$recycle.bin",
    "node_modules",
    ".git",
    ".svn",
    ".venv",
    "nakkas-outputs",
}

TR_CHAR_MAP = str.maketrans(
    {
        "İ": "i",
        "I": "i",
        "ı": "i",
        "Ş": "s",
        "ş": "s",
        "Ğ": "g",
        "ğ": "g",
        "Ü": "u",
        "ü": "u",
        "Ö": "o",
        "ö": "o",
        "Ç": "c",
        "ç": "c",
    }
)

# Generator / export junk tokens that must NEVER survive into SEO filenames or EXIF titles
JUNK_FILENAME_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        r"gemini[\s._-]*generated[\s._-]*image",
        r"\bgemini\b",
        r"chatgpt[\s._-]*image",
        r"\bchatgpt\b",
        r"\bopenai\b",
        r"dall[-_\s]?e",
        r"midjourney",
        r"comfyui",
        r"automatic1111",
        r"stable[\s._-]*diffusion",
        r"nano[\s._-]*banana",
        r"higgsfield",
        r"\bfirefly\b",
        r"\bflux[\s._-]*1?\b",
        r"\bimagen\b",
        r"\bideogram\b",
        r"\bleonardo\b",
        r"\brecraft\b",
        r"\bkrea\b",
        r"\brunway\b",
        r"whatsapp\s+image(?:\s+\d+){3}\s+at(?:\s+\d+){2,4}",
        r"\bwhatsapp\b",
        r"\bscreenshot\b",
        r"\buntitled\b",
        r"\bunnamed\b",
        r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b",
        r"\b[0-9a-f]{16,64}\b",
    )
)

BEFORE_WORDS = {"before", "oncesi", "once", "pre", "bfr"}
AFTER_WORDS = {"after", "sonrasi", "sonra", "post", "aft"}
ANGLE_WORDS = {"on", "sag", "sol", "tepe", "arka", "yan", "front", "left", "right", "top", "back", "side"}


def clean_folder_name(raw: str) -> str:
    txt = raw.replace("Studio", "Studio").replace("Befor-After", "Before-After")
    txt = re.sub(r"[·•]\s*\d+\s*g[öo]rsel\b", " ", txt, flags=re.IGNORECASE)
    return clean_human_text(txt, strip_hashes=True)


def extract_subject_key(rel_path: Path) -> tuple[Path, str, str]:
    """Group multi-angle side-by-side images (e.g. 'banu ön.png', 'banu sağ.png') under one patient/case key."""
    out_parts = [
        (slugify(clean_folder_name(p))[:32].strip("-") or f"folder-{i+1}")
        for i, p in enumerate(rel_path.parent.parts)
        if p not in (".", "")
    ][:3]
    out_dir = Path(*out_parts) if out_parts else Path(".")
    stem_slug = (slugify(clean_human_text(rel_path.stem, strip_hashes=True))[:48].strip("-")) or "case"
    tokens = [t for t in stem_slug.split("-") if t]

    # Strip trailing copy numbers and angle words to find shared patient/procedure subject
    subj = list(tokens)
    while len(subj) > 1 and (subj[-1].isdigit() or subj[-1] in ANGLE_WORDS):
        subj.pop()
    if len(subj) >= 2 and subj[-1] == "in":  # e.g. "Nermin_in sol" -> "nermin"
        subj.pop()
    subject_key = "-".join(subj) if subj else stem_slug
    return out_dir, subject_key, stem_slug


@dataclass(frozen=True)
class ImageItem:
    source_path: Path
    rel_path: Path
    role: str  # "before", "after", or "single"
    output_rel_dir: Path
    output_stem: str
    case_label: str


@dataclass(frozen=True)
class CaseGroup:
    case_id: str
    case_label: str
    items: tuple[ImageItem, ...]
    paired: bool


def slugify(text: str) -> str:
    mapped = text.translate(TR_CHAR_MAP)
    norm = unicodedata.normalize("NFKD", mapped).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", norm.lower()).strip("-")
    return re.sub(r"-{2,}", "-", slug)


def clean_human_text(raw: str, strip_hashes: bool = True) -> str:
    # Replace underscores/hyphens/dots from double extensions with spaces BEFORE word-boundary matching
    cleaned = re.sub(r"\.(jpe?g|png|webp|avif|tiff?|bmp)\b", " ", raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"[._\-]+", " ", cleaned)
    for pat in JUNK_FILENAME_PATTERNS:
        if not strip_hashes and pat.pattern.startswith(r"\b[0-9a-f]"):
            continue
        cleaned = pat.sub(" ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def human_title_from_slug(slug: str) -> str:
    if not slug:
        return "Nakkas Studio Case"
    words = []
    for w in slug.split("-"):
        if w.isdigit():
            words.append(f"{int(w):02d}")
        else:
            words.append(w.capitalize())
    return " ".join(words)


def safe_extract_zip(zip_path: Path, dest_dir: Path) -> Path:
    """Extract ZIP archive safely with Zip-Slip path traversal validation."""
    dest_resolved = dest_dir.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        for member in zf.infolist():
            name = member.filename
            if name.startswith("__MACOSX/") or Path(name).name.startswith("._"):
                continue
            target = (dest_dir / name).resolve()
            if not target.is_relative_to(dest_resolved):
                raise ValueError(f"Unsafe path in ZIP archive: {name}")
            try:
                if member.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(member, "r") as src, target.open("wb") as dst:
                        while chunk := src.read(65536):
                            dst.write(chunk)
            except OSError:
                # one entry Windows can't create (MAX_PATH, reserved name, ':' in name) must not sink the whole archive
                continue
    return dest_dir


def discover_images(root: Path, exclude_dirs: set[Path] | None = None) -> list[Path]:
    try:
        if root.is_file():
            return [root] if root.suffix.lower() in SUPPORTED_EXTENSIONS and root.stat().st_size > 0 else []
    except OSError:
        return []

    excl_resolved: set[Path] = set()
    for ex in exclude_dirs or set():
        try:
            excl_resolved.add(ex.resolve())
        except OSError:
            pass

    found: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(root, topdown=True, onerror=lambda _e: None):
        cur_dir = Path(dirpath)
        kept_dirs: list[str] = []
        for d in sorted(dirnames):
            if d.startswith(".") or d.lower() in SKIP_DIR_NAMES:
                continue
            cand = cur_dir / d
            try:
                cand_res = cand.resolve()
                if any(cand_res == ex or ex in cand_res.parents for ex in excl_resolved):
                    continue
            except OSError:
                continue
            kept_dirs.append(d)
        dirnames[:] = kept_dirs

        for fn in sorted(filenames):
            if fn.startswith(".") or fn.startswith("~$"):
                continue
            p = cur_dir / fn
            if p.suffix.lower() not in SUPPORTED_EXTENSIONS:
                continue
            try:
                if p.is_file() and p.stat().st_size > 0:
                    found.append(p)
            except OSError:
                continue
    return found


def _detect_role_and_key(rel_path: Path) -> tuple[str | None, Path, str]:
    """Return (role, logical_case_dir, stem_without_role) preserving hash IDs for accurate pair matching."""
    parent = rel_path.parent
    raw_stem = clean_human_text(rel_path.stem, strip_hashes=False)
    stem_slug = slugify(raw_stem)
    tokens = [t for t in stem_slug.split("-") if t]

    role: str | None = None
    kept_tokens: list[str] = []

    for idx, tok in enumerate(tokens):
        if role is None and tok in BEFORE_WORDS:
            role = "before"
            continue
        if role is None and tok in AFTER_WORDS:
            role = "after"
            continue
        # Match trailing/leading "b" / "a" or "b1" / "a1" only at token boundaries
        if role is None and (idx == 0 or idx == len(tokens) - 1):
            if tok == "b":
                role = "before"
                continue
            if tok == "a":
                role = "after"
                continue
            m = re.fullmatch(r"([ba])(\d{1,3})", tok)
            if m:
                role = "before" if m.group(1) == "b" else "after"
                kept_tokens.append(m.group(2))
                continue
        kept_tokens.append(tok)

    # Check if parent folder itself is named Before / After (e.g., "Dental Bridge/Before/1.png")
    logical_dir = parent
    if parent.name:
        parent_slug = slugify(parent.name)
        if parent_slug in BEFORE_WORDS:
            role = role or "before"
            logical_dir = parent.parent
        elif parent_slug in AFTER_WORDS:
            role = role or "after"
            logical_dir = parent.parent

    key_stem = "-".join(kept_tokens)
    return role, logical_dir, key_stem


def _natural_key(path: Path) -> list[int | str]:
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", path.name)]


def build_case_groups(root: Path, files: list[Path], output_ext: str) -> list[CaseGroup]:
    """Match Before/After pairs across filenames, Before/After folders, and 2-image case folders."""
    base_dir = root.parent if root.is_file() else root

    # First pass: classify each file
    classified: list[tuple[Path, Path, str | None, Path, str]] = []
    for f in files:
        rel = f.relative_to(base_dir)
        role, logical_dir, key_stem = _detect_role_and_key(rel)
        classified.append((f, rel, role, logical_dir, key_stem))

    # Bucket by logical_dir to detect 2-photo case folders when neither filename carries before/after
    by_dir: dict[Path, list[int]] = {}
    for idx, (_, _, role, logical_dir, _) in enumerate(classified):
        if role is None:
            by_dir.setdefault(logical_dir, []).append(idx)

    mutable = [list(item) for item in classified]
    for logical_dir, indices in by_dir.items():
        all_in_dir = [i for i, item in enumerate(classified) if item[3] == logical_dir]
        if len(indices) == 2 and len(all_in_dir) == 2:
            sorted_pair = sorted(indices, key=lambda i: _natural_key(classified[i][0]))
            mutable[sorted_pair[0]][2] = "before"
            mutable[sorted_pair[0]][4] = "case"
            mutable[sorted_pair[1]][2] = "after"
            mutable[sorted_pair[1]][4] = "case"

    # Second pass: pair up (logical_dir, key_stem)
    pair_buckets: dict[tuple[Path, str], dict[str, list[tuple[Path, Path]]]] = {}
    singles: list[tuple[Path, Path, Path, str]] = []

    for f_obj, rel_obj, role_obj, ldir_obj, kstem_obj in mutable:
        f = Path(f_obj)
        rel = Path(rel_obj)
        ldir = Path(ldir_obj)
        role = role_obj if isinstance(role_obj, str) else None
        kstem = str(kstem_obj)
        if role in ("before", "after"):
            bucket = pair_buckets.setdefault((ldir, kstem), {"before": [], "after": []})
            bucket[role].append((f, rel))
        else:
            singles.append((f, rel, ldir, kstem))

    used_output_paths: set[Path] = set()

    def unique_stem(out_dir: Path, desired_stem: str) -> str:
        candidate = desired_stem
        n = 2
        while (out_dir / f"{candidate}.{output_ext}") in used_output_paths:
            candidate = f"{desired_stem}-{n}"
            n += 1
        used_output_paths.add(out_dir / f"{candidate}.{output_ext}")
        return candidate

    def make_out_dir_and_prefix(ldir: Path, kstem: str, fallback_idx: int) -> tuple[Path, str, str]:
        slug_parts = [
            (slugify(clean_folder_name(p))[:32].strip("-") or f"folder-{i+1}")
            for i, p in enumerate(ldir.parts)
            if p not in (".", "")
        ][:3]
        out_dir = Path(*slug_parts) if slug_parts else Path(".")
        context_slug = slug_parts[-1] if slug_parts else ""
        # Strip any leftover hex/UUID tokens that were kept only for pairing
        seo_kstem = slugify(clean_human_text(kstem, strip_hashes=True))
        clean_kstem = seo_kstem if seo_kstem and seo_kstem != "case" else ""

        if context_slug and clean_kstem:
            if clean_kstem.startswith(context_slug):
                base_slug = clean_kstem
            elif clean_kstem.isdigit():
                base_slug = f"{context_slug}-case-{int(clean_kstem):02d}"
            else:
                base_slug = f"{context_slug}-{clean_kstem}"
        elif context_slug:
            base_slug = context_slug
        elif clean_kstem:
            if clean_kstem.isdigit():
                base_slug = f"nakkas-case-{int(clean_kstem):02d}"
            else:
                base_slug = clean_kstem
        else:
            base_slug = f"nakkas-case-{fallback_idx:02d}"

        base_slug = base_slug[:48].strip("-") or f"nakkas-case-{fallback_idx:02d}"
        label = human_title_from_slug(base_slug)
        return out_dir, base_slug, label

    groups: list[CaseGroup] = []
    case_counter = 1

    for (ldir, kstem), roles in sorted(pair_buckets.items(), key=lambda kv: (str(kv[0][0]), kv[0][1])):
        befores = sorted(roles["before"], key=lambda x: _natural_key(x[0]))
        afters = sorted(roles["after"], key=lambda x: _natural_key(x[0]))
        n_pairs = min(len(befores), len(afters))

        for p_idx in range(n_pairs):
            b_file, b_rel = befores[p_idx]
            a_file, a_rel = afters[p_idx]
            sub_kstem = f"{kstem}-{p_idx + 1}" if n_pairs > 1 and kstem else (str(p_idx + 1) if n_pairs > 1 else kstem)
            out_dir, base_slug, label = make_out_dir_and_prefix(ldir, sub_kstem, case_counter)
            b_stem = unique_stem(out_dir, f"{base_slug}-before")
            a_stem = unique_stem(out_dir, f"{base_slug}-after")

            groups.append(
                CaseGroup(
                    case_id=f"case-{case_counter:03d}",
                    case_label=label,
                    paired=True,
                    items=(
                        ImageItem(b_file, b_rel, "before", out_dir, b_stem, label),
                        ImageItem(a_file, a_rel, "after", out_dir, a_stem, label),
                    ),
                )
            )
            case_counter += 1

        # Any leftover unmatched before or after files are still processed cleanly
        for leftover_role, items_left in (("before", befores[n_pairs:]), ("after", afters[n_pairs:])):
            for f, rel in items_left:
                out_dir, base_slug, label = make_out_dir_and_prefix(ldir, kstem, case_counter)
                stem = unique_stem(out_dir, f"{base_slug}-{leftover_role}")
                groups.append(
                    CaseGroup(
                        case_id=f"case-{case_counter:03d}",
                        case_label=label,
                        paired=False,
                        items=(ImageItem(f, rel, leftover_role, out_dir, stem, label),),
                    )
                )
                case_counter += 1

    for f, rel, ldir, kstem in sorted(singles, key=lambda x: _natural_key(x[0])):
        out_dir, base_slug, label = make_out_dir_and_prefix(ldir, kstem, case_counter)
        stem = unique_stem(out_dir, base_slug)
        groups.append(
            CaseGroup(
                case_id=f"case-{case_counter:03d}",
                case_label=label,
                paired=False,
                items=(ImageItem(f, rel, "single", out_dir, stem, label),),
            )
        )
        case_counter += 1

    return groups
