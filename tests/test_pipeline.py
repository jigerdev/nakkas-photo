"""End-to-end tests for Nakkas Studio Before/After photo pipeline."""

from __future__ import annotations

from datetime import datetime
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import zipfile

import numpy as np
from PIL import Image, PngImagePlugin

from hh_photo.cli import main
from hh_photo.metadata import (
    ADDRESS_CITY,
    ADDRESS_POSTAL,
    ADDRESS_STREET,
    BRAND_HANDLE,
    BRAND_NAME,
    CONTACT_EMAIL,
    CONTACT_PHONE,
    SITE_URL,
    audit_image,
)
from hh_photo.pairing import safe_extract_zip


def _make_synthetic_ai_png(path: Path, size: tuple[int, int] = (1400, 1600), seed: int = 1) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)
    # Smooth gradient + skin-tone block typical of AI portrait output
    y = np.linspace(40, 220, size[1], dtype=np.float32)[:, None, None]
    x = np.linspace(60, 200, size[0], dtype=np.float32)[None, :, None]
    base = np.broadcast_to(y * 0.5 + x * 0.5, (size[1], size[0], 3)).copy()
    base[:, :, 0] = np.clip(base[:, :, 0] + 18, 0, 255)
    arr = np.clip(base + rng.normal(0, 2.0, size=base.shape), 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB")

    pnginfo = PngImagePlugin.PngInfo()
    pnginfo.add_text(
        "parameters",
        "Steps: 28, Sampler: DPM++ 2M, Model: Flux.1-dev, ComfyUI, NanoBanana, Midjourney, Higgsfield",
    )
    pnginfo.add_text("c2pa_manifest", "jumbf trainedAlgorithmicMedia Adobe Firefly DALL-E OpenAI")
    img.save(path, format="PNG", pnginfo=pnginfo)

    # Also inject GPS + AI Software via exiftool to ensure GPS & EXIF tags are wiped too
    subprocess.run(
        [
            "exiftool",
            "-overwrite_original",
            "-q",
            "-EXIF:Software=Adobe Firefly Generative Fill",
            "-GPS:GPSLatitude=41.0082",
            "-GPS:GPSLatitudeRef=N",
            "-GPS:GPSLongitude=28.9784",
            "-GPS:GPSLongitudeRef=E",
            str(path),
        ],
        check=True,
    )


class TestNakkasPhotoPipeline(unittest.TestCase):
    def test_drive_zip_end_to_end_jpg_and_webp(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            staging = root / "4. Hafta Before After"

            # Pattern 1: Turkish Öncesi / Sonrası subfolders
            _make_synthetic_ai_png(staging / "Full Mouth Dental Implants" / "Öncesi" / "1.png", seed=10)
            _make_synthetic_ai_png(staging / "Full Mouth Dental Implants" / "Sonrası" / "1.png", seed=11)

            # Pattern 2: AI-leaking filename tokens + before/after suffix
            _make_synthetic_ai_png(
                staging / "Dental Bridge" / "Gemini_Generated_Image_9f8e7d6c5b4a3210_before.png",
                seed=20,
            )
            _make_synthetic_ai_png(
                staging / "Dental Bridge" / "Gemini_Generated_Image_9f8e7d6c5b4a3210_after.png",
                seed=21,
            )

            # Pattern 3: 2-photo unnamed case subfolder
            _make_synthetic_ai_png(staging / "Sinus Lift" / "Vaka 1" / "01.png", seed=30)
            _make_synthetic_ai_png(staging / "Sinus Lift" / "Vaka 1" / "02.png", seed=31)

            # Pattern 4: Unpaired single photo
            _make_synthetic_ai_png(staging / "Dentures" / "WhatsApp Image 2026-12-16 at 12.36.48.png", seed=40)

            # Confirm dirty source fails audit before processing
            sample_dirty = audit_image(staging / "Full Mouth Dental Implants" / "Öncesi" / "1.png")
            self.assertFalse(sample_dirty["clean_of_ai"])
            self.assertFalse(sample_dirty["gps_free"])

            # Pack into a Google Drive-style .zip
            drive_zip = root / "4-hafta-drive.zip"
            with zipfile.ZipFile(drive_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for p in staging.rglob("*"):
                    if p.is_file():
                        zf.write(p, arcname=str(p.relative_to(root)))

            # Run CLI in default JPG 1200x1500 mode + --zip output
            out_jpg = root / "out_jpg"
            rc = main([str(drive_zip), "-o", str(out_jpg), "--seed", "123", "--zip"])
            self.assertEqual(rc, 0)
            self.assertTrue((out_jpg.parent / "out_jpg.zip").exists())

            # Standalone verify command must pass with 0
            self.assertEqual(main(["verify", str(out_jpg)]), 0)

            report = json.loads((out_jpg / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["summary"]["total_images"], 7)
            self.assertEqual(report["summary"]["paired_cases"], 3)
            self.assertEqual(report["summary"]["unpaired_items"], 1)
            self.assertTrue(report["summary"]["all_verified"])
            self.assertGreater(report["summary"]["source_ai_hits_removed"], 20)

            # Check paired consistency (same device, After 6-12 months later, no AI tokens in filenames/tags)
            by_case: dict[str, list[dict]] = {}
            for img_rec in report["images"]:
                by_case.setdefault(img_rec["case_id"], []).append(img_rec)
                out_file = out_jpg / img_rec["output_rel"]
                self.assertEqual((img_rec["width"], img_rec["height"]), (1200, 1500))
                self.assertNotEqual(img_rec["source_sha256"], img_rec["output_sha256"])
                for forbidden in ("gemini", "comfyui", "nanobanana", "whatsapp", "9f8e7d6c"):
                    self.assertNotIn(forbidden, img_rec["output_rel"].lower())

                # Verify full Nakkas Studio site contact details in XMP/EXIF
                raw_meta = subprocess.run(
                    ["exiftool", "-json", str(out_file)],
                    check=True,
                    capture_output=True,
                    text=True,
                ).stdout
                for fact in (
                    BRAND_NAME,
                    BRAND_HANDLE,
                    SITE_URL,
                    CONTACT_EMAIL,
                    CONTACT_PHONE,
                    ADDRESS_STREET,
                    ADDRESS_CITY,
                    ADDRESS_POSTAL,
                ):
                    self.assertIn(fact, raw_meta)

            for cid, items in by_case.items():
                if len(items) == 2:
                    b_rec = next(x for x in items if x["role"] == "before")
                    a_rec = next(x for x in items if x["role"] == "after")
                    self.assertEqual(b_rec["make"], a_rec["make"], cid)
                    self.assertEqual(b_rec["model"], a_rec["model"], cid)
                    b_dt = datetime.strptime(b_rec["date_time_original"], "%Y:%m:%d %H:%M:%S")
                    a_dt = datetime.strptime(a_rec["date_time_original"], "%Y:%m:%d %H:%M:%S")
                    delta_days = (a_dt - b_dt).days
                    self.assertGreaterEqual(delta_days, 165)
                    self.assertLessEqual(delta_days, 380)
                    self.assertLess(a_dt, datetime.now())

            # Test WebP + --fit keep + --no-camera mode (for MCP uploads / brand-only mode)
            out_webp = root / "out_webp"
            rc_webp = main(
                [
                    str(staging / "Dental Bridge"),
                    "-o",
                    str(out_webp),
                    "--format",
                    "webp",
                    "--fit",
                    "keep",
                    "--no-camera",
                    "--seed",
                    "99",
                ]
            )
            self.assertEqual(rc_webp, 0)
            self.assertEqual(main(["verify", str(out_webp)]), 0)
            webp_report = json.loads((out_webp / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(len(webp_report["images"]), 2)
            for rec in webp_report["images"]:
                self.assertIsNone(rec["make"])
                self.assertTrue(rec["cms_mcp_size_ok"])

    def test_side_by_side_split_and_multi_angle_grouping(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            in_dir = root / "3parti"
            # Wide 1672x941 side-by-side with a bright white 6px divider down the center
            for angle, seed in (("ön", 70), ("sağ", 71)):
                p = in_dir / f"banu {angle}.png"
                _make_synthetic_ai_png(p, size=(1672, 941), seed=seed)
                with Image.open(p) as im:
                    arr = np.array(im)
                arr[:, 833:839, :] = 252
                Image.fromarray(arr).save(p, format="PNG")

            out_dir = root / "out_split"
            rc = main([str(in_dir), "-o", str(out_dir), "--split-side-by-side", "--fit", "keep", "--seed", "55"])
            self.assertEqual(rc, 0)
            self.assertEqual(main(["verify", str(out_dir)]), 0)
            rep = json.loads((out_dir / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(rep["summary"]["total_images"], 4)
            self.assertEqual(rep["summary"]["paired_cases"], 2)
            # All 4 outputs belong to subject "banu" -> same case_id & same camera
            case_ids = {r["case_id"] for r in rep["images"]}
            models = {r["model"] for r in rep["images"]}
            self.assertEqual(len(case_ids), 1)
            self.assertEqual(len(models), 1)

            # Also verify --all full batch pipeline produces all 3 sub-packages + summary
            out_all = root / "out_all"
            self.assertEqual(main([str(in_dir), "-o", str(out_all), "--all", "--seed", "77"]), 0)
            self.assertTrue((out_all / "01-cms-webp" / "report.json").exists())
            self.assertTrue((out_all / "02-kamera-jpg" / "report.json").exists())
            self.assertTrue((out_all / "03-birlesik-jpg" / "report.json").exists())
            self.assertTrue((out_all / "TAM-PAKET-OZET.md").exists())

            # Verify custom multi-pod --stages + --json-progress streaming for Windows 11 desktop HUD
            import contextlib
            import io

            out_stages = root / "out_stages"
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                rc_stages = main(
                    [
                        str(in_dir),
                        "-o",
                        str(out_stages),
                        "--stages",
                        "split,cms_webp,audit_zip",
                        "--json-progress",
                        "--seed",
                        "88",
                    ]
                )
            self.assertEqual(rc_stages, 0)
            events = [
                json.loads(line[len("HH_EVENT:") :])
                for line in buf.getvalue().splitlines()
                if line.startswith("HH_EVENT:")
            ]
            self.assertTrue(any(e["event"] == "batch_start" for e in events))
            self.assertTrue(any(e["event"] == "batch_done" and e["all_verified"] for e in events))
            self.assertTrue((out_stages / "01-cms-webp" / "report.json").exists())
            self.assertFalse((out_stages / "02-kamera-jpg").exists())

    def test_all_nine_output_formats(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            in_dir = root / "in_9"
            _make_synthetic_ai_png(in_dir / "Gemini_Generated_Image_Smile.png", size=(1200, 700), seed=91)
            out_dir = root / "out_9"
            rc = main(
                [
                    str(in_dir),
                    "-o",
                    str(out_dir),
                    "--stages",
                    "split,cms_webp,camera_jpg,combined_jpg,audit_zip",
                    "--extra-formats",
                    "png,avif,tiff,bmp,ico,gif,pdf",
                    "--seed",
                    "42",
                ]
            )
            self.assertEqual(rc, 0)
            for expected in (
                "01-cms-webp",
                "02-kamera-jpg",
                "03-birlesik-jpg",
                "04-format-png",
                "05-format-avif",
                "06-format-tiff",
                "07-format-bmp",
                "08-format-ico",
                "09-format-gif",
                "10-format-pdf",
            ):
                self.assertTrue((out_dir / expected / "report.json").exists(), expected)

    def test_extra_formats_without_webp_and_camera_stages(self) -> None:
        # HUD edge case: user unticks both cms_webp and camera_jpg and keeps only extra formats.
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            in_dir = root / "in_x"
            _make_synthetic_ai_png(in_dir / "Gemini_Generated_Image_X.png", size=(900, 600), seed=7)
            cases = {
                "split,audit_zip": ["01-format-png", "02-format-tiff"],
                "extra_only": ["01-format-png", "02-format-tiff"],
            }
            for stages, expected_dirs in cases.items():
                out_dir = root / f"out_{stages.replace(',', '_')}"
                rc = main(
                    [str(in_dir), "-o", str(out_dir), "--stages", stages,
                     "--extra-formats", "png,tiff", "--zip", "--seed", "3"]
                )
                self.assertEqual(rc, 0, stages)
                for name in expected_dirs:
                    self.assertTrue((out_dir / name / "report.json").exists(), f"{stages}: {name}")
                self.assertFalse((out_dir / "01-cms-webp").exists(), stages)
                self.assertFalse((out_dir / "02-kamera-jpg").exists(), stages)
                for out in out_dir.rglob("*.png"):
                    self.assertEqual(audit_image(out)["clean_of_ai"], True, out)

    def test_turkish_paths_heic_corrupt_files_and_output_inside_input(self) -> None:
        import pillow_heif

        pillow_heif.register_heif_opener()
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            tr_in = root / "Masaüstü Fotoğraflar (Öncesi & Sonrası - Şğıİöüç)"
            tr_in.mkdir(parents=True)

            # 1) Wide side-by-side HEIC image with Turkish filename
            sbs_heic = tr_in / "Çağrı İmplant Ön Görünüm.heic"
            arr = np.full((800, 1500, 3), 120, dtype=np.uint8)
            arr[:, 748:752, :] = 254
            Image.fromarray(arr, mode="RGB").save(sbs_heic, format="HEIF", quality=90)

            # 2) Portrait single 16-bit grayscale TIFF inside the same mixed folder
            u16 = (np.linspace(0, 65535, 600 * 800, dtype=np.uint16)).reshape((800, 600))
            Image.fromarray(u16).save(tr_in / "Röntgen Портрет Şğıİöüç.tiff", format="TIFF")

            # 3) Corrupt fake .jpg that would crash naive batch processors
            (tr_in / "bozuk-dosya.jpg").write_bytes(b"<html>404 Not Found - not an image</html>")

            # 4) Output directory placed INSIDE the input directory (like picking Desktop itself!)
            nested_out = tr_in / "Nakkas-Outputs" / "test-paket"
            rc = main([str(tr_in), "-o", str(nested_out), "--all", "--zip", "--seed", "101"])
            self.assertEqual(rc, 0)
            self.assertTrue((nested_out / "01-cms-webp" / "report.json").exists())
            self.assertTrue((nested_out / "02-kamera-jpg" / "report.json").exists())
            rep = json.loads((nested_out / "01-cms-webp" / "report.json").read_text(encoding="utf-8"))
            # 1 wide HEIC split into 2 + 1 portrait TIFF kept intact = 3 clean verified images, corrupt file skipped!
            self.assertEqual(rep["summary"]["total_images"], 3)
            self.assertTrue(rep["summary"]["all_verified"])

    def test_zip_slip_rejected(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            evil_zip = root / "evil.zip"
            with zipfile.ZipFile(evil_zip, "w") as zf:
                zf.writestr("../../escaped.txt", "nope")
            with self.assertRaises(ValueError):
                safe_extract_zip(evil_zip, root / "extract")


    def test_multi_input_same_names_never_overwrite(self) -> None:
        # Two picked folders/files with identical stems used to land on the same output path
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            a = root / "A" / "foto.jpg"
            b = root / "B" / "foto.jpg"
            for i, p in enumerate((a, b)):
                p.parent.mkdir(parents=True)
                Image.new("RGB", (900, 1200), (40 + i * 90, 80, 120)).save(p, quality=90)
            out = root / "out"
            self.assertEqual(main(["process", str(a), str(b), "-o", str(out), "--seed", "9"]), 0)
            rep = json.loads((out / "report.json").read_text(encoding="utf-8"))
            rels = [r["output_rel"] for r in rep["images"]]
            self.assertEqual(len(rels), 2)
            self.assertEqual(len(set(rels)), 2, rels)

    def test_bad_zip_and_empty_verify_give_friendly_error(self) -> None:
        import contextlib
        import io

        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            bad = root / "bozuk.zip"
            bad.write_bytes(b"this is not a zip")
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                rc = main(["process", str(bad), "-o", str(root / "o")])
            self.assertEqual(rc, 1)
            self.assertTrue(err.getvalue().strip().splitlines()[-1].startswith("HATA: ZIP"), err.getvalue())

            empty = root / "bos"
            empty.mkdir()
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                self.assertEqual(main(["verify", str(empty)]), 1)
            self.assertIn("HATA:", err.getvalue())


if __name__ == "__main__":
    unittest.main()
