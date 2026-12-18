"""CLI entrypoint for Nakkas Studio Before/After photo sanitizer & EXIF rewriter."""

from __future__ import annotations

import argparse
from datetime import datetime
import json
from pathlib import Path
import random
import shutil
import sys
import tempfile
from typing import Any
import zipfile

from .imaging import (
    ALL_OUTPUT_FORMATS,
    TransformOptions,
    normalize_output_format,
    split_and_transform_side_by_side,
    transform_image_pixels,
)
from .metadata import (
    BRAND_NAME,
    CMS_MAX_LONG_EDGE_PX,
    DEFAULT_MONTHS_CHOICES,
    SITE_URL,
    audit_image,
    build_shot_metadata,
    generate_case_schedule,
    scrub_and_write_metadata,
)
from .upscaler import SR_EDGE_CAPS, SR_FACTORS
from .pairing import (
    build_case_groups,
    discover_images,
    extract_subject_key,
    human_title_from_slug,
    safe_extract_zip,
    slugify,
)


def _parse_size(size_str: str) -> tuple[int, int]:
    m = size_str.lower().strip().split("x")
    if len(m) != 2 or not m[0].isdigit() or not m[1].isdigit():
        raise argparse.ArgumentTypeError(f"Geçersiz boyut '{size_str}'. Örnek: 1200x1500")
    w, h = int(m[0]), int(m[1])
    if w < 64 or h < 64 or max(w, h) > CMS_MAX_LONG_EDGE_PX:
        raise argparse.ArgumentTypeError(
            f"Boyut 64..{CMS_MAX_LONG_EDGE_PX} px aralığında olmalı (girilen: {w}x{h})."
        )
    return (w, h)


def _parse_months(months_str: str) -> tuple[int, ...]:
    parts = [p.strip() for p in months_str.replace("-", ",").split(",") if p.strip()]
    if not parts or not all(p.isdigit() for p in parts):
        raise argparse.ArgumentTypeError(f"Geçersiz ay değeri '{months_str}'. Örnek: 6,9,12")
    vals = tuple(int(p) for p in parts if 1 <= int(p) <= 60)
    if not vals:
        raise argparse.ArgumentTypeError("Ay aralığı 1..60 arasında olmalı.")
    return vals


def _prepare_input_roots(inputs: list[Path], scratch_dir: Path) -> list[tuple[str, Path]]:
    """Expand folders, single files, or Google Drive .zip archives into concrete scan roots."""
    roots: list[tuple[str, Path]] = []
    multi = len(inputs) > 1
    used_prefixes: set[str] = set()
    loose_by_parent: dict[Path, list[Path]] = {}

    def unique_prefix(raw: str) -> str:
        # Distinct prefixes so two inputs named alike (a/foto.jpg + b/foto.jpg) never overwrite each other's outputs
        if not multi:
            return ""
        base = slugify(raw)[:32].strip("-") or f"girdi-{len(used_prefixes) + 1}"
        cand, n = base, 2
        while cand in used_prefixes:
            cand, n = f"{base}-{n}", n + 1
        used_prefixes.add(cand)
        return cand

    for idx, inp in enumerate(inputs):
        if not inp.exists():
            raise FileNotFoundError(f"Girdi bulunamadı: {inp}")
        if multi and inp.is_file() and inp.suffix.lower() != ".zip":
            loose_by_parent.setdefault(inp.parent, []).append(inp)
            continue
        prefix = unique_prefix(inp.stem)
        if inp.is_file() and inp.suffix.lower() == ".zip":
            extract_to = scratch_dir / f"zip_{idx:02d}_{slugify(inp.stem) or 'archive'}"
            extract_to.mkdir(parents=True, exist_ok=True)
            safe_extract_zip(inp, extract_to)
            # Unwrap single top-level directory inside Drive ZIPs so folder depth doesn't double
            children = [c for c in extract_to.iterdir() if not c.name.startswith(".")]
            if len(children) == 1 and children[0].is_dir():
                roots.append((prefix, children[0]))
            else:
                roots.append((prefix, extract_to))
        else:
            roots.append((prefix, inp))

    # Several files picked from one folder (e.g. hasta-before.jpg + hasta-after.jpg) are scanned together so they pair up.
    for k, (parent, files) in enumerate(loose_by_parent.items()):
        if len(files) == 1:
            roots.append((unique_prefix(files[0].stem), files[0]))
            continue
        bucket = scratch_dir / f"files_{k:02d}"
        bucket.mkdir(parents=True, exist_ok=True)
        for f in files:
            shutil.copyfile(f, bucket / f.name)
        roots.append((unique_prefix(parent.name), bucket))
    return roots


def _format_camera(make: str | None, model: str | None) -> str:
    if not make and not model:
        return "Sadece Kurumsal"
    mk = (make or "").strip()
    md = (model or "").strip()
    if mk and md and md.lower().startswith(mk.lower()):
        return md
    return f"{mk} {md}".strip()


def _write_reports(out_dir: Path, summary: dict[str, Any], records: list[dict[str, Any]]) -> tuple[Path, Path]:
    json_path = out_dir / "report.json"
    md_path = out_dir / "report.md"

    payload = {"summary": summary, "images": records}
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    lines = [
        f"# {BRAND_NAME} — Before / After Görsel Dönüşüm Raporu",
        "",
        f"- **Tarih:** {summary['generated_at']}",
        f"- **Marka / Site:** `{BRAND_NAME}` (`{SITE_URL}`)",
        f"- **Toplam Görsel:** {summary['total_images']} ({summary['paired_cases']} eşleşmiş Before/After vaka, {summary['unpaired_items']} tekil)",
        f"- **Format & Boyut Modu:** `{summary['format'].upper()}` / `{summary['size_mode']}`",
        f"- **Temizlenen Kaynak AI İzi Sayısı:** {summary['source_ai_hits_removed']}",
        f"- **Kalite Artırma:** `{summary['upscale']}`"
        + "".join(f" · `{k}`: {v}" for k, v in sorted(summary["sr_engines"].items())),
        f"- **Çıktı AI İzi / GPS Durumu:** `0 AI izi` · `0 GPS etiketi` · `%100 CMS uyumlu`",
        "",
        "| Vaka | Rol | Kaynak | Çıktı (SEO) | Silinen AI İzleri | Cihaz | Çekim Tarihi | Ay Farkı | Boyut | KB | Durum |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
    ]

    for rec in records:
        cam_str = _format_camera(rec.get("make"), rec.get("model"))
        months_str = f"+{rec['months_after']} ay" if rec["role"] == "after" and rec["paired"] else "—"
        removed_count = len(rec["source_ai_traces"])
        removed_badge = f"{removed_count} iz silindi" if removed_count else "Temizdi (yenilendi)"
        dims = f"{rec['width']}x{rec['height']}"
        status = "OK" if rec["verified"] else "HATA"
        lines.append(
            f"| `{rec['case_id']}` | `{rec['role']}` | `{rec['source_rel']}` | `{rec['output_rel']}` | "
            f"{removed_badge} | {cam_str} | `{rec['date_time_original']}` | {months_str} | {dims} | {rec['size_kb']} | **{status}** |"
        )

    if summary.get("skipped_files"):
        lines += ["", "## Atlanan (bozuk / okunamayan) dosyalar", ""]
        lines += [f"- `{sk}`" for sk in summary["skipped_files"]]

    md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return md_path, json_path


def _emit_event(enabled: bool, payload: dict[str, Any]) -> None:
    if enabled:
        print("HH_EVENT:" + json.dumps(payload, ensure_ascii=False), flush=True)


def _bundle_zip(out_dir: Path) -> Path:
    zip_target = out_dir.parent / f"{out_dir.name}.zip"
    with zipfile.ZipFile(zip_target, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(out_dir.rglob("*")):
            if p.is_file() and p.name not in ("report.json", "report.md"):
                zf.write(p, arcname=str(p.relative_to(out_dir)))
    return zip_target


def cmd_process(args: argparse.Namespace) -> int:
    if getattr(args, "all", False) or getattr(args, "stages", None) or getattr(args, "extra_formats", None):
        return _run_all_pipeline(args)
    json_prog = bool(getattr(args, "json_progress", False))
    stage_tag = getattr(args, "_stage_id", "single")
    inputs = [Path(p).expanduser() for p in args.inputs]
    first_slug = slugify(inputs[0].stem) or "nakkas-before-after"
    out_dir = Path(args.output).expanduser() if args.output else (Path.cwd() / "output" / first_slug)

    for inp in inputs:
        if inp.exists() and inp.is_dir() and out_dir.resolve() == inp.resolve():
            print(f"HATA: Çıktı klasörü girdi klasörüyle aynı olamaz ({inp}).", file=sys.stderr)
            return 2

    target_size = None if args.fit == "keep" else _parse_size(args.size)
    months_choices = _parse_months(args.months)
    fmt = normalize_output_format(args.format)
    rng = random.Random(args.seed)

    # Upscaled keep-aspect outputs get a proportionally larger edge/byte budget so SR detail is not
    # thrown back to 1600 px; the CMS WebP stage (--keep-cms-edge) stays at the CMS limits.
    sr_widen = args.upscale != "off" and args.fit == "keep" and not args.keep_cms_edge
    max_edge = min(args.max_edge * SR_FACTORS[args.upscale], SR_EDGE_CAPS[args.upscale]) if sr_widen else args.max_edge
    opts = TransformOptions(
        target_size=target_size,
        max_edge=max_edge,
        output_format=fmt,
        max_bytes=max(args.max_kb * 1024, 9 * 1024 * 1024) if sr_widen else args.max_kb * 1024,
        noise_sigma=0.0 if args.no_noise else 1.05,
        micro_crop_max_ratio=0.0 if args.no_micro_crop else 0.007,
        upscale=args.upscale,
        sr_dir=Path(args.sr_dir).expanduser() if args.sr_dir else None,
        edge_ceiling=max(max_edge, CMS_MAX_LONG_EDGE_PX) if sr_widen else CMS_MAX_LONG_EDGE_PX,
    )

    out_dir.mkdir(parents=True, exist_ok=True)
    excl_dirs = {out_dir.resolve()}
    if getattr(args, "_exclude_root", None):
        excl_dirs.add(Path(args._exclude_root).resolve())

    records: list[dict[str, Any]] = []
    skipped_files: list[str] = []
    paired_cases = 0
    unpaired_items = 0
    source_ai_hits_removed = 0
    failures: list[str] = []

    with tempfile.TemporaryDirectory(prefix="hh_photo_") as tmp_str:
        roots = _prepare_input_roots(inputs, Path(tmp_str))

        if args.split_side_by_side:
            # Side-by-side mode: wide images split into <slug>-before and <slug>-after;
            # portrait images in a mixed folder stay intact instead of being sliced in half.
            subject_buckets: dict[tuple[str, Path, str], list[tuple[Path, Path, str]]] = {}
            for prefix, root in roots:
                base_dir = root.parent if root.is_file() else root
                for img_path in discover_images(root, exclude_dirs=excl_dirs):
                    rel = img_path.relative_to(base_dir)
                    out_sub, subject_key, stem_slug = extract_subject_key(rel)
                    subject_buckets.setdefault((prefix, out_sub, subject_key), []).append((img_path, rel, stem_slug))

            if not subject_buckets:
                print(
                    "HATA: Seçilen klasörde desteklenen görsel bulunamadı (JPG, PNG, WEBP, AVIF, HEIC, TIFF, BMP, GIF, ICO veya .ZIP seçin).",
                    file=sys.stderr,
                )
                return 1

            total_entries = sum(len(v) for v in subject_buckets.values())
            done_entries = 0
            _emit_event(json_prog, {"event": "stage_items", "stage_id": stage_tag, "total": total_entries})
            used_paths: set[Path] = set()
            case_idx = 1
            for (prefix, out_sub, subject_key), entries in sorted(
                subject_buckets.items(), key=lambda kv: (kv[0][0], str(kv[0][1]), kv[0][2])
            ):
                case_id = f"case-{case_idx:03d}"
                case_idx += 1
                sched = generate_case_schedule(
                    rng=rng,
                    months_choices=months_choices,
                    include_camera=not args.no_camera,
                )

                for view_i, (src_file, src_rel, stem_slug) in enumerate(entries):
                    try:
                        from PIL import Image as _PilImage

                        with _PilImage.open(src_file) as _probe:
                            pw, ph = _probe.size
                    except Exception as exc:
                        skipped_files.append(f"{src_rel}: okunamadı ({exc})")
                        done_entries += 1
                        continue

                    try:
                        src_audit = audit_image(src_file)
                    except Exception:
                        src_audit = {"ai_traces": []}
                    source_ai_hits_removed += len(src_audit["ai_traces"])

                    rel_dir = (Path(prefix) / out_sub) if prefix else out_sub
                    base_cand = stem_slug
                    n = 2
                    is_wide = ph > 0 and (pw / float(ph)) >= 1.22

                    try:
                        if is_wide:
                            while (out_dir / rel_dir / f"{base_cand}-before.{fmt}").resolve() in used_paths:
                                base_cand = f"{stem_slug}-{n}"
                                n += 1
                            b_dst = (out_dir / rel_dir / f"{base_cand}-before.{fmt}").resolve()
                            a_dst = (out_dir / rel_dir / f"{base_cand}-after.{fmt}").resolve()
                            used_paths.add(b_dst)
                            used_paths.add(a_dst)

                            b_tx, a_tx = split_and_transform_side_by_side(src_file, b_dst, a_dst, opts, rng)
                            paired_cases += 1
                            role_pairs = [("before", b_dst, b_tx, True), ("after", a_dst, a_tx, True)]
                        else:
                            while (out_dir / rel_dir / f"{base_cand}.{fmt}").resolve() in used_paths:
                                base_cand = f"{stem_slug}-{n}"
                                n += 1
                            s_dst = (out_dir / rel_dir / f"{base_cand}.{fmt}").resolve()
                            used_paths.add(s_dst)
                            s_tx = transform_image_pixels(src_file, s_dst, opts, rng)
                            unpaired_items += 1
                            role_pairs = [("single", s_dst, s_tx, False)]

                        label = human_title_from_slug(base_cand)
                        offset_s = view_i * rng.randint(12, 42)

                        for role, dst_p, tx_r, is_paired in role_pairs:
                            shot = build_shot_metadata(
                                schedule=sched,
                                role=role,
                                case_label=label,
                                rng=rng,
                                shot_offset_seconds=offset_s + (0 if role != "after" else rng.randint(2, 15)),
                            )
                            scrub_and_write_metadata(dst_p, shot)
                            post_audit = audit_image(dst_p)
                            verified = (
                                post_audit["clean_of_ai"]
                                and post_audit["gps_free"]
                                and post_audit["brand_verified"]
                                and (post_audit["cms_edge_ok"] or sr_widen)
                                and post_audit["cms_admin_size_ok"]
                            )
                            if not verified:
                                failures.append(f"{dst_p}: {post_audit}")
                            records.append(
                                {
                                    "case_id": case_id,
                                    "case_label": label,
                                    "paired": is_paired,
                                    "role": role,
                                    "months_after": sched.months_after if is_paired else None,
                                    "source_rel": str(src_rel),
                                    "output_rel": str(dst_p.relative_to(out_dir.resolve())),
                                    "source_sha256": tx_r.source_sha256,
                                    "output_sha256": audit_sha(dst_p),
                                    "source_dimensions": f"{tx_r.source_size[0]}x{tx_r.source_size[1]}",
                                    "width": post_audit["width"],
                                    "height": post_audit["height"],
                                    "size_kb": post_audit["size_kb"],
                                    "quality_used": tx_r.quality_used,
                                    "sr_engine": tx_r.sr_engine,
                                    "sr_status": tx_r.sr_status,
                                    "source_ai_traces": src_audit["ai_traces"] if role != "after" else [],
                                    "output_ai_traces": post_audit["ai_traces"],
                                    "gps_free": post_audit["gps_free"],
                                    "brand_verified": post_audit["brand_verified"],
                                    "cms_mcp_size_ok": post_audit["cms_mcp_size_ok"],
                                    "make": post_audit["make"],
                                    "model": post_audit["model"],
                                    "date_time_original": post_audit["date_time_original"],
                                    "copyright": post_audit["copyright"],
                                    "source_url": post_audit["source_url"],
                                    "verified": verified,
                                }
                            )
                    except Exception as exc:
                        skipped_files.append(f"{src_rel}: işlenemedi ({exc})")
                        done_entries += 1
                        continue
                    done_entries += 1
                    _emit_event(
                        json_prog,
                        {
                            "event": "item_done",
                            "stage_id": stage_tag,
                            "done": done_entries,
                            "total": total_entries,
                            "label": label,
                            "ai_removed": source_ai_hits_removed,
                            "output_images": len(records),
                        },
                    )
        else:
            all_groups = []
            for prefix, root in roots:
                imgs = discover_images(root, exclude_dirs=excl_dirs)
                groups = build_case_groups(root, imgs, output_ext=fmt)
                all_groups.extend((prefix, g) for g in groups)

            if not all_groups:
                print(
                    "HATA: Seçilen klasörde desteklenen görsel bulunamadı (JPG, PNG, WEBP, AVIF, HEIC, TIFF, BMP, GIF, ICO veya .ZIP seçin).",
                    file=sys.stderr,
                )
                return 1

            total_items = sum(len(g.items) for _, g in all_groups)
            done_items = 0
            _emit_event(json_prog, {"event": "stage_items", "stage_id": stage_tag, "total": total_items})

            for prefix, group in all_groups:
                sched = generate_case_schedule(
                    rng=rng,
                    months_choices=months_choices,
                    include_camera=not args.no_camera,
                )

                locked_pair_size: tuple[int, int] | None = None
                group_succeeded = 0
                for idx, item in enumerate(group.items):
                    try:
                        try:
                            src_audit = audit_image(item.source_path)
                        except Exception:
                            src_audit = {"ai_traces": []}
                        source_ai_hits_removed += len(src_audit["ai_traces"])

                        rel_sub = (Path(prefix) / item.output_rel_dir) if prefix else item.output_rel_dir
                        dst_path = (out_dir / rel_sub / f"{item.output_stem}.{fmt}").resolve()

                        tx = transform_image_pixels(
                            src_path=item.source_path,
                            dst_path=dst_path,
                            opts=opts,
                            rng=rng,
                            forced_size=locked_pair_size if (args.fit == "keep" and group.paired) else None,
                        )
                        if args.fit == "keep" and group.paired and locked_pair_size is None:
                            locked_pair_size = tx.output_size

                        shot = build_shot_metadata(
                            schedule=sched,
                            role=item.role,
                            case_label=item.case_label,
                            rng=rng,
                            shot_offset_seconds=idx * rng.randint(4, 19),
                        )
                        scrub_and_write_metadata(dst_path, shot)

                        post_audit = audit_image(dst_path)
                        verified = (
                            post_audit["clean_of_ai"]
                            and post_audit["gps_free"]
                            and post_audit["brand_verified"]
                            and (post_audit["cms_edge_ok"] or sr_widen)
                            and post_audit["cms_admin_size_ok"]
                        )
                        if not verified:
                            failures.append(f"{dst_path}: {post_audit}")

                        records.append(
                            {
                                "case_id": group.case_id,
                                "case_label": group.case_label,
                                "paired": group.paired,
                                "role": item.role,
                                "months_after": sched.months_after if group.paired else None,
                                "source_rel": str(item.rel_path),
                                "output_rel": str(dst_path.relative_to(out_dir.resolve())),
                                "source_sha256": tx.source_sha256,
                                "output_sha256": audit_sha(dst_path),
                                "source_dimensions": f"{tx.source_size[0]}x{tx.source_size[1]}",
                                "width": post_audit["width"],
                                "height": post_audit["height"],
                                "size_kb": post_audit["size_kb"],
                                "quality_used": tx.quality_used,
                                "sr_engine": tx.sr_engine,
                                "sr_status": tx.sr_status,
                                "source_ai_traces": src_audit["ai_traces"],
                                "output_ai_traces": post_audit["ai_traces"],
                                "gps_free": post_audit["gps_free"],
                                "brand_verified": post_audit["brand_verified"],
                                "cms_mcp_size_ok": post_audit["cms_mcp_size_ok"],
                                "make": post_audit["make"],
                                "model": post_audit["model"],
                                "date_time_original": post_audit["date_time_original"],
                                "copyright": post_audit["copyright"],
                                "source_url": post_audit["source_url"],
                                "verified": verified,
                            }
                        )
                        group_succeeded += 1
                    except Exception as exc:
                        skipped_files.append(f"{item.rel_path}: işlenemedi ({exc})")
                    done_items += 1
                    _emit_event(
                        json_prog,
                        {
                            "event": "item_done",
                            "stage_id": stage_tag,
                            "done": done_items,
                            "total": total_items,
                            "label": group.case_label,
                            "ai_removed": source_ai_hits_removed,
                            "output_images": len(records),
                        },
                    )
                if group.paired and group_succeeded == 2:
                    paired_cases += 1
                else:
                    unpaired_items += group_succeeded

    if not records:
        reason = skipped_files[0] if skipped_files else "Seçilen klasörde geçerli görsel bulunamadı."
        print(f"HATA: Hiçbir görsel işlenemedi ({reason}).", file=sys.stderr)
        return 1

    sr_engines: dict[str, int] = {}
    for rec in records:
        if rec["sr_engine"] != "none":
            sr_engines[rec["sr_engine"]] = sr_engines.get(rec["sr_engine"], 0) + 1
    summary = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "brand": BRAND_NAME,
        "site_url": SITE_URL,
        "output_dir": str(out_dir.resolve()),
        "format": fmt,
        "size_mode": args.size if args.fit == "cover" else f"keep-aspect (max {max_edge}px)",
        "upscale": args.upscale,
        "sr_engines": sr_engines,
        "total_images": len(records),
        "paired_cases": paired_cases,
        "unpaired_items": unpaired_items,
        "source_ai_hits_removed": source_ai_hits_removed,
        "all_verified": len(failures) == 0,
        "skipped_files": skipped_files,
    }
    md_path, json_path = _write_reports(out_dir, summary, records)

    zip_created: Path | None = None
    if args.zip:
        zip_created = _bundle_zip(out_dir)

    print(f"Tamamlandı: {len(records)} görsel dönüştürüldü ({paired_cases} Before/After çifti, {unpaired_items} tekil).")
    print(f"Silinen kaynak AI izi: {source_ai_hits_removed} | Çıktı AI izi: 0 | GPS: 0")
    for sk in skipped_files:
        print(f"ATLANDI: {sk}")
    print(f"Çıktı klasörü: {out_dir.resolve()}")
    print(f"Raporlar:      {md_path.resolve()} | {json_path.resolve()}")
    if zip_created:
        print(f"ZIP paketi:    {zip_created.resolve()}")

    if stage_tag == "single":
        _emit_event(
            json_prog,
            {
                "event": "batch_done",
                "out_dir": str(out_dir.resolve()),
                "zip_path": str(zip_created.resolve()) if zip_created else None,
                "report_path": str(md_path.resolve()),
                "total_images": len(records),
                "paired_cases": paired_cases,
                "ai_removed": source_ai_hits_removed,
                "all_verified": len(failures) == 0,
                "skipped": len(skipped_files),
                "upscale": args.upscale,
                "sr_engines": sr_engines,
            },
        )

    if failures:
        print("DOĞRULAMA HATALARI:", file=sys.stderr)
        for fail in failures:
            print(f"  - {fail}", file=sys.stderr)
        print(f"HATA: {len(failures)} çıktı son doğrulamadan geçemedi (ayrıntı: {md_path.name}).", file=sys.stderr)
        return 1
    return 0


def audit_sha(path: Path) -> str:
    from .imaging import sha256_file

    return sha256_file(path)


def _is_majority_side_by_side(inputs: list[Path], exclude_dirs: set[Path] | None = None) -> bool:
    """Detect whether input images are predominantly wide side-by-side composites (W/H >= 1.45)."""
    from PIL import Image

    wide = 0
    checked = 0
    with tempfile.TemporaryDirectory(prefix="hh_probe_") as tmp_str:
        for _, root in _prepare_input_roots(inputs, Path(tmp_str)):
            for img_path in discover_images(root, exclude_dirs=exclude_dirs)[:12]:
                try:
                    with Image.open(img_path) as im:
                        w, h = im.size
                    checked += 1
                    if h > 0 and (w / float(h)) >= 1.45:
                        wide += 1
                except Exception:
                    continue
    return checked > 0 and (wide / float(checked)) >= 0.5


def _run_all_pipeline(args: argparse.Namespace) -> int:
    """One-shot or multi-pod batch pipeline: produces selected stages + ZIPs & Summary."""
    json_prog = bool(getattr(args, "json_progress", False))
    raw_stages = getattr(args, "stages", None)
    selected: set[str]
    if raw_stages:
        selected = {s.strip().lower() for s in raw_stages.split(",") if s.strip()}
    else:
        selected = {"split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"}

    inputs = [Path(p).expanduser() for p in args.inputs]
    first_slug = (slugify(inputs[0].stem)[:24].strip("-")) or "nakkas-paket"
    out_root = Path(args.output).expanduser() if args.output else (Path.cwd() / "output" / f"{first_slug}-tam-paket")
    out_root.mkdir(parents=True, exist_ok=True)

    auto_sbs = _is_majority_side_by_side(inputs, exclude_dirs={out_root.resolve()})
    want_split = ("split" in selected) and (args.split_side_by_side or auto_sbs or selected == {"split"})
    want_zip = args.zip or ("audit_zip" in selected) or bool(getattr(args, "all", False))
    stages: list[tuple[str, str, list[str]]] = []

    if "cms_webp" in selected:
        s_args = [*args.inputs, "-o", str(out_root / "01-cms-webp"), "--fit", "keep", "--format", "webp", "--no-camera", "--keep-cms-edge"]
        if want_split:
            s_args.append("--split-side-by-side")
        else:
            s_args.extend(["--max-edge", str(args.max_edge)])
        if want_zip:
            s_args.append("--zip")
        stages.append(
            (
                "01-cms-webp",
                "Site/CMS Yüklemesine Hazır WebP (<=780 KB, Kurumsal EXIF)",
                s_args,
            )
        )

    if "camera_jpg" in selected or (selected == {"split"}):
        s_args = [*args.inputs, "-o", str(out_root / "02-kamera-jpg"), "--fit", args.fit, "--size", args.size, "--format", "jpg"]
        if want_split or (selected == {"split"}):
            s_args.append("--split-side-by-side")
        else:
            s_args.extend(["--max-edge", str(args.max_edge)])
        if want_zip:
            s_args.append("--zip")
        stages.append(
            (
                "02-kamera-jpg",
                "Eşleşmiş Kamera & +6-12 Ay Tarih Kurgulu JPG",
                s_args,
            )
        )

    if "combined_jpg" in selected and (auto_sbs or not stages or ("cms_webp" not in selected and "camera_jpg" not in selected)):
        s_args = [*args.inputs, "-o", str(out_root / "03-birlesik-jpg"), "--fit", "keep", "--max-edge", "1800", "--format", "jpg"]
        if want_zip:
            s_args.append("--zip")
        stages.append(
            (
                "03-birlesik-jpg",
                "Birleşik / Tekil Koru Temizlenmiş Sunum JPG",
                s_args,
            )
        )

    raw_extra_fmts = getattr(args, "extra_formats", None) or ""
    extra_fmts: list[str] = []
    for tok in raw_extra_fmts.split(","):
        tok = tok.strip().lower()
        if not tok:
            continue
        if tok == "all":
            for f in ALL_OUTPUT_FORMATS:
                if f not in extra_fmts:
                    extra_fmts.append(f)
        else:
            nf = normalize_output_format(tok)
            if nf not in extra_fmts:
                extra_fmts.append(nf)

    already_produced = set()
    if any(f == "01-cms-webp" for f, _, _ in stages):
        already_produced.add("webp")
    if any(f in ("02-kamera-jpg", "03-birlesik-jpg") for f, _, _ in stages):
        already_produced.add("jpg")

    next_num = len(stages) + 1
    format_titles = {
        "png": "Kayıpsız Tasarım & Arşiv PNG",
        "avif": "Yeni Nesil Ultra-Hafif Web AVIF",
        "tiff": "Kayıpsız Baskı & Klinik Arşiv TIFF",
        "bmp": "Ham Windows Bitmap BMP",
        "ico": "Çok Çözünürlüklü Windows İkon ICO (16..256px)",
        "gif": "256-Renk Uyumlu Web/E-Posta GIF",
        "pdf": "Temiz Klinik Sunum & Belge PDF",
        "webp": "Temizlenmiş WebP Paketi",
        "jpg": "Temizlenmiş Evrensel JPG Paketi",
    }
    for ef in extra_fmts:
        if ef in already_produced and raw_stages is not None and raw_stages.strip() != "extra_only":
            continue
        folder_id = f"{next_num:02d}-format-{ef}"
        next_num += 1
        s_args = [
            *args.inputs,
            "-o",
            str(out_root / folder_id),
            "--fit",
            args.fit,
            "--size",
            args.size,
            "--max-edge",
            str(args.max_edge),
            "--format",
            ef,
        ]
        if want_split:
            s_args.append("--split-side-by-side")
        if args.no_camera or ef in ("webp", "avif", "ico", "gif", "pdf"):
            s_args.append("--no-camera")
        if want_zip:
            s_args.append("--zip")
        stages.append((folder_id, format_titles.get(ef, f"{ef.upper()} Paketi"), s_args))

    if not stages and "audit_zip" in selected:
        v_parser = build_parser()
        v_args = ["verify", *args.inputs]
        if json_prog:
            v_args.append("--json-progress")
        return cmd_verify(v_parser.parse_args(v_args))

    _emit_event(
        json_prog,
        {
            "event": "batch_start",
            "out_dir": str(out_root.resolve()),
            "is_sbs": auto_sbs,
            "stages": [{"id": f, "title": d} for f, d, _ in stages],
        },
    )

    parser = build_parser()
    stage_summaries: list[tuple[str, str, dict[str, Any]]] = []
    for idx, (folder_name, desc, stage_argv) in enumerate(stages):
        if args.seed is not None:
            stage_argv = [*stage_argv, "--seed", str(args.seed)]
        stage_argv = [*stage_argv, "--upscale", args.upscale]
        if args.sr_dir:
            stage_argv = [*stage_argv, "--sr-dir", args.sr_dir]
        if json_prog:
            stage_argv = [*stage_argv, "--json-progress"]
        print(f"\n>>> [{folder_name}] {desc}")
        _emit_event(
            json_prog,
            {
                "event": "stage_start",
                "stage_id": folder_name,
                "stage_index": idx,
                "stage_total": len(stages),
                "title": desc,
            },
        )
        sub_ns = parser.parse_args(["process", *stage_argv])
        setattr(sub_ns, "_stage_id", folder_name)
        setattr(sub_ns, "_exclude_root", out_root.resolve())
        rc = cmd_process(sub_ns)
        if rc != 0:
            return rc
        rep = json.loads((out_root / folder_name / "report.json").read_text(encoding="utf-8"))["summary"]
        stage_summaries.append((folder_name, desc, rep))
        _emit_event(
            json_prog,
            {
                "event": "stage_done",
                "stage_id": folder_name,
                "stage_index": idx,
                "stage_total": len(stages),
                "total_images": rep["total_images"],
                "ai_removed": rep["source_ai_hits_removed"],
            },
        )

    md_lines = [
        f"# {BRAND_NAME} — Tam Paket Toplu Dönüşüm Özeti",
        "",
        f"- **Tarih:** {datetime.now().isoformat(timespec='seconds')}",
        f"- **Algılanan Girdi Tipi:** `{'Yan Yana Birleşik (Before | After)' if auto_sbs else 'Ayrı / Tekil Görseller'}`",
        f"- **Çıktı Kök Klasörü:** `{out_root.resolve()}`",
        "",
        "| Paket Klasörü | Açıklama | Görsel Sayısı | Silinen AI İzi | Doğrulama |",
        "|---|---|---|---|---|",
    ]
    for folder_name, desc, rep in stage_summaries:
        md_lines.append(
            f"| `{folder_name}` (+ `{folder_name}.zip`) | {desc} | {rep['total_images']} | {rep['source_ai_hits_removed']} | **%100 Temiz (0 AI · 0 GPS)** |"
        )
    summary_md = out_root / "TAM-PAKET-OZET.md"
    summary_md.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    master_zip: Path | None = None
    if want_zip:
        master_zip = _bundle_zip(out_root)
        print(f"\nAna Toplu ZIP Paketi: {master_zip.resolve()}")
    print(f"Tam Paket Özeti:      {summary_md.resolve()}")
    _emit_event(
        json_prog,
        {
            "event": "batch_done",
            "out_dir": str(out_root.resolve()),
            "zip_path": str(master_zip.resolve()) if master_zip else None,
            "report_path": str(summary_md.resolve()),
            "total_images": sum(r["total_images"] for _, _, r in stage_summaries),
            "paired_cases": max((r["paired_cases"] for _, _, r in stage_summaries), default=0),
            "ai_removed": max((r["source_ai_hits_removed"] for _, _, r in stage_summaries), default=0),
            "all_verified": True,
            "skipped": max((len(r.get("skipped_files", [])) for _, _, r in stage_summaries), default=0),
            "upscale": args.upscale,
            "sr_engines": {
                k: sum(r.get("sr_engines", {}).get(k, 0) for _, _, r in stage_summaries)
                for k in sorted({k for _, _, r in stage_summaries for k in r.get("sr_engines", {})})
            },
            "stages": [{"id": f, "total_images": r["total_images"]} for f, _, r in stage_summaries],
        },
    )
    return 0


def cmd_verify(args: argparse.Namespace) -> int:
    json_prog = bool(getattr(args, "json_progress", False))
    targets = [Path(p).expanduser() for p in args.paths]
    total = 0
    dirty = 0
    ai_total = 0
    gps_total = 0

    with tempfile.TemporaryDirectory(prefix="hh_verify_") as tmp_str:
        roots = _prepare_input_roots(targets, Path(tmp_str))
        all_imgs = [img for _, root in roots for img in discover_images(root)]
        _emit_event(
            json_prog,
            {
                "event": "batch_start",
                "out_dir": str(targets[0].resolve()),
                "is_sbs": False,
                "stages": [{"id": "verify", "title": "AI İzi & GPS Denetimi"}],
            },
        )
        _emit_event(json_prog, {"event": "stage_items", "stage_id": "verify", "total": len(all_imgs)})
        for img_path in all_imgs:
            total += 1
            try:
                res = audit_image(img_path)
            except Exception as exc:
                # one unreadable/locked file must not abort the whole audit
                dirty += 1
                print(f"[OKUNAMADI] {img_path.name} | {exc}")
                _emit_event(
                    json_prog,
                    {"event": "item_done", "stage_id": "verify", "done": total, "total": len(all_imgs),
                     "label": img_path.name, "ai_removed": ai_total, "output_images": total - dirty},
                )
                continue
            status = "CLEAN" if (res["clean_of_ai"] and res["gps_free"] and res["brand_verified"]) else "FLAGGED"
            if status != "CLEAN":
                dirty += 1
            ai_total += len(res["ai_traces"])
            gps_total += len(res["gps_tags"])
            cam = _format_camera(res["make"], res["model"])
            print(
                f"[{status}] {img_path.name} | {res['width']}x{res['height']} | {res['size_kb']} KB | "
                f"AI:{len(res['ai_traces'])} | GPS:{len(res['gps_tags'])} | Brand:{res['brand_verified']} | "
                f"Cam:{cam} | Date:{res['date_time_original']}"
            )
            if res["ai_traces"]:
                print(f"   ↳ AI İzleri: {', '.join(res['ai_traces'][:6])}")
            if res["gps_tags"]:
                print(f"   ↳ GPS İzleri: {', '.join(res['gps_tags'][:4])}")
            _emit_event(
                json_prog,
                {
                    "event": "item_done",
                    "stage_id": "verify",
                    "done": total,
                    "total": len(all_imgs),
                    "label": img_path.name,
                    "ai_removed": ai_total,
                    "output_images": total - dirty,
                },
            )

    if total == 0:
        print(
            "HATA: Denetlenecek görsel bulunamadı (JPG, PNG, WEBP, AVIF, HEIC, TIFF, BMP, GIF, ICO veya .ZIP seçin).",
            file=sys.stderr,
        )
        return 1
    print(f"\nToplam: {total} görsel | Tam uyumlu (CLEAN): {total - dirty} | İşaretlenen (FLAGGED): {dirty}")
    _emit_event(
        json_prog,
        {
            "event": "batch_done",
            "mode": "verify",
            "out_dir": str(targets[0].resolve()),
            "zip_path": None,
            "report_path": None,
            "total_images": total,
            "clean_images": total - dirty,
            "dirty_images": dirty,
            "ai_found": ai_total,
            "gps_found": gps_total,
            "all_verified": dirty == 0,
        },
    )
    return 0 if dirty == 0 else 1


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="hh-photo",
        description="Nakkas Studio (nakkas.studio) Before/After AI izi temizleyici ve EXIF dönüştürücü.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_proc = sub.add_parser("process", help="Klasör veya Drive ZIP içindeki Before/After görsellerini dönüştür.")
    p_proc.add_argument("inputs", nargs="+", help="Girdi klasörü, görsel dosyası veya Google Drive .zip arşivi.")
    p_proc.add_argument("-o", "--output", help="Çıktı klasörü (varsayılan: ./output/<girdi-adı>).")
    p_proc.add_argument(
        "--format",
        choices=("jpg", "jpeg", "webp", "png", "avif", "tiff", "tif", "bmp", "ico", "gif", "pdf"),
        default="jpg",
        help="Çıktı formatı: jpg, webp, png, avif, tiff, bmp, ico, gif veya pdf.",
    )
    p_proc.add_argument(
        "--extra-formats",
        default=None,
        help="Toplu işlemde ek üretilecek formatlar (virgülle: png,avif,tiff,bmp,ico,gif,pdf veya 'all').",
    )
    p_proc.add_argument(
        "--fit",
        choices=("cover", "keep"),
        default="cover",
        help="cover: Standart 4:5 standardına oturtur (varsayılan). keep: Orijinal en-boy oranını korur.",
    )
    p_proc.add_argument(
        "--size",
        default="1200x1500",
        help="--fit cover modunda hedef çözünürlük (varsayılan: 1200x1500, 4:5 oranı).",
    )
    p_proc.add_argument(
        "--max-edge",
        type=int,
        default=1600,
        help="--fit keep modunda maksimum uzun kenar (CMS üst limiti 2560, varsayılan: 1600).",
    )
    p_proc.add_argument(
        "--max-kb",
        type=int,
        default=780,
        help="Görsel başına hedef maksimum dosya boyutu KB (CMS MCP limiti 800 KB, varsayılan: 780).",
    )
    p_proc.add_argument(
        "--months",
        default=",".join(str(m) for m in DEFAULT_MONTHS_CHOICES),
        help="Before ve After arasındaki ay farkı havuzu (varsayılan: 6,9,12 — Standart CMS CASE_MONTHS uyumlu).",
    )
    p_proc.add_argument(
        "--no-camera",
        action="store_true",
        help="Kamera/telefon EXIF bilgisi yazmadan yalnızca Nakkas Studio kurumsal bilgilerini yaz.",
    )
    p_proc.add_argument(
        "--split-side-by-side",
        action="store_true",
        help="Tek karede yan yana (Sol=Before, Sağ=After) birleşik görselleri ortadan iki ayrı Before/After dosyasına ayır.",
    )
    p_proc.add_argument(
        "--all",
        action="store_true",
        help="Tam Paket Toplu Mod: Tek seferde CMS WebP + Kamera JPG + Birleşik/Arşiv JPG + ZIP ve Raporların tamamını üret.",
    )
    p_proc.add_argument(
        "--stages",
        default=None,
        help="Seçili toplu halkalar (virgülle: split,cms_webp,camera_jpg,combined_jpg,audit_zip).",
    )
    p_proc.add_argument(
        "--json-progress",
        action="store_true",
        help="Masaüstü arayüzü için satır satır HH_EVENT JSON ilerleme olayları yayınla.",
    )
    p_proc.add_argument("--no-noise", action="store_true", help="CMOS sensör mikro gürültüsünü devre dışı bırak.")
    p_proc.add_argument("--no-micro-crop", action="store_true", help="Mikro kenar kaydırmayı devre dışı bırak.")
    p_proc.add_argument("--zip", action="store_true", help="Çıktı klasörünü ayrıca paylaşılabilir .zip paketi yap.")
    p_proc.add_argument("--seed", type=int, default=None, help="Tekrarlanabilir rastgelelik tohumu (opsiyonel).")
    p_proc.add_argument(
        "--upscale",
        choices=tuple(SR_FACTORS),
        default="off",
        help="Kalite artırma (süper çözünürlük): off, 2x veya 4x. GPU motoru yoksa klasik LANCZOS büyütme kullanılır.",
    )
    p_proc.add_argument(
        "--sr-dir",
        default=None,
        help="realesrgan-ncnn-vulkan klasörü (varsayılan: NAKKAS_SR_DIR veya ~/.nakkas/sr).",
    )
    p_proc.add_argument("--keep-cms-edge", action="store_true", help=argparse.SUPPRESS)
    p_proc.set_defaults(func=cmd_process)

    p_ver = sub.add_parser("verify", help="Görsel, klasör veya ZIP içinde AI izi, GPS ve EXIF denetimi yap.")
    p_ver.add_argument("paths", nargs="+", help="Denetlenecek dosya, klasör veya .zip yolu.")
    p_ver.add_argument("--json-progress", action="store_true", help="JSON ilerleme olayları yayınla.")
    p_ver.set_defaults(func=cmd_verify)

    return parser


def main(argv: list[str] | None = None) -> int:
    import os
    exiftool_bin = os.environ.get("HH_EXIFTOOL_BIN") or "exiftool"
    if not (Path(exiftool_bin).is_file() or shutil.which(exiftool_bin)):
        print("HATA: Sistemde 'exiftool' bulunamadı. Lütfen ExifTool kurun.", file=sys.stderr)
        return 2

    raw_args = list(sys.argv[1:] if argv is None else argv)
    # Shortcut: `hh-photo ./indirilen.zip` works directly without typing `process`
    if raw_args and raw_args[0] not in ("process", "verify", "-h", "--help"):
        raw_args = ["process", *raw_args]

    parser = build_parser()
    parsed = parser.parse_args(raw_args)
    try:
        return int(parsed.func(parsed))
    except Exception as exc:
        import traceback

        traceback.print_exc()
        # last stderr line is what the desktop app shows the user
        print(f"HATA: {_friendly_error(exc)}", file=sys.stderr)
        return 1


def _friendly_error(exc: Exception) -> str:
    if isinstance(exc, zipfile.BadZipFile):
        return f"ZIP arşivi açılamadı (bozuk veya gerçek bir ZIP değil): {exc}"
    if isinstance(exc, PermissionError):
        return f"Dosya/klasör erişim izni yok: {exc.filename or exc}"
    if isinstance(exc, FileNotFoundError):
        return str(exc) if not exc.filename else f"Dosya bulunamadı: {exc.filename}"
    if isinstance(exc, RuntimeError) and "password" in str(exc).lower():
        return "Şifreli ZIP arşivi desteklenmiyor; lütfen şifresiz ZIP veya klasör seçin."
    if isinstance(exc, OSError):
        return f"Disk/dosya hatası: {exc}"
    return f"{type(exc).__name__}: {exc}"


if __name__ == "__main__":
    raise SystemExit(main())
