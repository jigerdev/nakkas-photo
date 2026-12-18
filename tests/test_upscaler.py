"""Tests for optional 2x/4x super-resolution (fallback engine, mocked ncnn path, pixel guard, CLI wiring)."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest import mock

import numpy as np
from PIL import Image, PngImagePlugin

from hh_photo import upscaler
from hh_photo.cli import main
from hh_photo.metadata import audit_image


def _arr(w: int, h: int) -> np.ndarray:
    return np.random.default_rng(3).integers(0, 255, size=(h, w, 3), dtype=np.uint8)


def _fake_install(root: Path, model: str = "realesrgan-x4plus") -> Path:
    import sys

    (root / "models").mkdir(parents=True)
    binary = root / ("realesrgan-ncnn-vulkan.exe" if sys.platform == "win32" else "realesrgan-ncnn-vulkan")
    binary.write_bytes(b"fake")
    (root / "models" / f"{model}.param").write_text("p")
    (root / "models" / f"{model}.bin").write_bytes(b"b")
    return binary


def _fake_ncnn(fail_first: bool = False):
    calls: list[list[str]] = []

    def run(cmd, **kwargs):
        calls.append(cmd)
        if fail_first and len(calls) == 1:
            return subprocess.CompletedProcess(cmd, 0)  # exit 0 but no output (VRAM / no GPU)
        src, dst = Path(cmd[cmd.index("-i") + 1]), Path(cmd[cmd.index("-o") + 1])
        with Image.open(src) as im:
            im.resize((im.width * 4, im.height * 4)).save(dst)
        return subprocess.CompletedProcess(cmd, 0)

    return run, calls


class TestUpscaleArray(unittest.TestCase):
    def test_off_and_fallback_dimensions(self) -> None:
        arr = _arr(120, 80)
        with tempfile.TemporaryDirectory() as td:
            off = upscaler.upscale_array(arr, "off", Path(td))
            self.assertIs(off.arr, arr)
            self.assertEqual((off.engine, off.status), ("none", "off"))
            for mode, f in (("2x", 2), ("4x", 4)):
                r = upscaler.upscale_array(arr, mode, Path(td))
                self.assertEqual(r.arr.shape, (80 * f, 120 * f, 3))
                self.assertEqual((r.engine, r.status), ("pillow_lanczos_fallback", "engine_missing"))

    def test_hires_input_is_skipped(self) -> None:
        arr = np.zeros((2100, 2100, 3), dtype=np.uint8)  # 4.41 MP > 4.2 MP guard
        r = upscaler.upscale_array(arr, "4x", None)
        self.assertIs(r.arr, arr)
        self.assertEqual(r.status, "skipped_already_hires")

    def test_mocked_ncnn_success_retry_and_2x_downsample(self) -> None:
        arr = _arr(64, 48)
        with tempfile.TemporaryDirectory() as td:
            binary = _fake_install(Path(td))
            run, calls = _fake_ncnn(fail_first=True)
            with mock.patch.object(upscaler.subprocess, "run", side_effect=run):
                r4 = upscaler.upscale_array(arr, "4x", Path(td))
            self.assertEqual((r4.engine, r4.status), ("realesrgan_ncnn_vulkan", "upscaled"))
            self.assertEqual(r4.arr.shape, (192, 256, 3))
            self.assertEqual([c[c.index("-t") + 1] for c in calls], ["200", "128"])
            self.assertEqual(calls[0][0], str(binary))
            self.assertEqual(calls[0][calls[0].index("-n") + 1], "realesrgan-x4plus")
            self.assertEqual(calls[0][calls[0].index("-s") + 1], "4")

            run, _ = _fake_ncnn()
            with mock.patch.object(upscaler.subprocess, "run", side_effect=run):
                r2 = upscaler.upscale_array(arr, "2x", Path(td))
            self.assertEqual((r2.engine, r2.arr.shape), ("realesrgan_ncnn_vulkan", (96, 128, 3)))

    def test_ncnn_timeout_falls_back_and_cleans_temp(self) -> None:
        arr = _arr(32, 32)
        seen: list[Path] = []

        def run(cmd, **kwargs):
            seen.append(Path(cmd[cmd.index("-i") + 1]).parent)
            raise subprocess.TimeoutExpired(cmd, 90)

        with tempfile.TemporaryDirectory() as td:
            _fake_install(Path(td))
            with mock.patch.object(upscaler.subprocess, "run", side_effect=run):
                r = upscaler.upscale_array(arr, "4x", Path(td))
        self.assertEqual((r.engine, r.status, r.arr.shape), ("pillow_lanczos_fallback", "engine_failed", (128, 128, 3)))
        self.assertEqual(len(seen), 1)  # no tile retry after a timeout
        self.assertFalse(seen[0].exists())


class TestUpscaleCli(unittest.TestCase):
    def _src(self, root: Path, size: tuple[int, int]) -> Path:
        src = root / "in" / "kucuk-foto.png"
        src.parent.mkdir(parents=True)
        info = PngImagePlugin.PngInfo()
        info.add_text("parameters", "Steps: 20, Model: Flux.1-dev, ComfyUI")
        w, h = size
        grad = np.linspace(40, 210, w, dtype=np.float32)[None, :, None] + np.linspace(0, 30, h, dtype=np.float32)[:, None, None]
        photo = np.clip(np.broadcast_to(grad, (h, w, 3)) + np.random.default_rng(5).normal(0, 2, (h, w, 3)), 0, 255)
        Image.fromarray(photo.astype(np.uint8), mode="RGB").save(src, format="PNG", pnginfo=info)
        return src

    def test_cli_upscale_enlarges_past_1600_and_stays_clean(self) -> None:
        for mode, factor in (("2x", 2), ("4x", 4)):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as td:
                root = Path(td)
                src = self._src(root, (800, 600))
                out = root / "out"
                rc = main(["process", str(src), "-o", str(out), "--fit", "keep", "--format", "jpg",
                           "--upscale", mode, "--sr-dir", str(root / "no-engine"), "--seed", "7"])
                self.assertEqual(rc, 0)
                rep = json.loads((out / "report.json").read_text(encoding="utf-8"))
                rec = rep["images"][0]
                self.assertEqual(rec["sr_engine"], "pillow_lanczos_fallback")
                self.assertEqual(rep["summary"]["upscale"], mode)
                self.assertEqual(rep["summary"]["sr_engines"], {"pillow_lanczos_fallback": 1})
                # 800 px * factor minus a <=0.7% micro-crop: well past the old 1600 px cap
                self.assertGreater(max(rec["width"], rec["height"]), int(800 * factor * 0.98))
                self.assertTrue(rec["verified"])
                audit = audit_image(out / rec["output_rel"])
                self.assertEqual(audit["ai_traces"], [])
                self.assertTrue(audit["gps_free"])
                self.assertIn("pillow_lanczos_fallback", (out / "report.md").read_text(encoding="utf-8"))

    def test_cms_webp_stage_keeps_cms_limits(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            src = self._src(root, (800, 600))
            out = root / "out"
            rc = main(["process", str(src), "-o", str(out), "--fit", "keep", "--format", "webp", "--no-camera",
                       "--keep-cms-edge", "--upscale", "4x", "--sr-dir", str(root / "no-engine"), "--seed", "7"])
            self.assertEqual(rc, 0)
            rec = json.loads((out / "report.json").read_text(encoding="utf-8"))["images"][0]
            self.assertLessEqual(max(rec["width"], rec["height"]), 1600)
            self.assertTrue(rec["cms_mcp_size_ok"])


if __name__ == "__main__":
    unittest.main()
