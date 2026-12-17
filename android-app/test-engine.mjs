// Nakkaş engine self-test: `node android-app/test-engine.mjs` (needs `uv` for Pillow/pypdf cross-checks).
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const E = createRequire(import.meta.url)(join(here, "app/src/main/assets/www/photo-engine.js"));
const dir = mkdtempSync(join(tmpdir(), "nakkas-test-"));
const py = (code, ...args) => execFileSync("uv", ["run", "-q", "--no-project", "--with", "pillow", "--with", "pypdf", "python", "-c", code, ...args], { encoding: "utf8" }).trim();
let passed = 0;
const ok = (name) => { passed++; console.log("  ✓ " + name); };

// ---------- fixtures from Pillow: dirty JPEG (GPS EXIF + AI XMP), lossy & lossless WebP
py(`
import sys
from PIL import Image
d = sys.argv[1]
im = Image.new("RGB", (64, 48), (180, 120, 90))
ex = Image.Exif(); ex[0x010F] = "Apple"; ex[0x0131] = "Midjourney v6"
gps = ex.get_ifd(0x8825); gps[1] = "N"; gps[2] = (41.0, 1.0, 2.0)
xmp = b'<x:xmpmeta><rdf:Description c2pa:manifest="1" xmp:CreatorTool="Midjourney"/></x:xmpmeta>'
im.save(d + "/dirty.jpg", exif=ex, xmp=xmp)
im.save(d + "/lossy.webp", quality=80)
im.save(d + "/lossless.webp", lossless=True)
`, dir);
const dirty = new Uint8Array(readFileSync(join(dir, "dirty.jpg")));

console.log("1) AI / GPS marker scan");
const s0 = E.scanMarkers(dirty);
assert.ok(s0.ai.some((a) => a.id === "Midjourney"), "Midjourney found");
assert.ok(s0.ai.some((a) => a.id === "c2pa"), "c2pa found");
assert.ok(s0.gpsCount >= 1, "GPS IFD found");
const cleaned = E.stripJpegMetadata(dirty);
const s1 = E.scanMarkers(cleaned);
assert.equal(s1.aiCount + s1.gpsCount, 0);
ok(`dirty: ${s0.aiCount} AI hits, ${s0.gpsCount} GPS → cleaned: 0 / 0`);

console.log("2) JPEG APP1 EXIF injection");
const sched = E.caseSchedule("hasta-01", "2026-12-01T12:00:00Z");
assert.deepEqual(E.caseSchedule("hasta-01", "2026-12-01T12:00:00Z").before, sched.before, "deterministic");
const tiffB = E.buildCameraExif({ camera: sched.camera, date: sched.before, width: 64, height: 48 });
const jpgB = E.injectJpegExif(dirty, tiffB);
const tiffA = E.buildCameraExif({ camera: sched.camera, date: sched.after, width: 64, height: 48 });
const jpgA = E.injectJpegExif(dirty, tiffA);
writeFileSync(join(dir, "b.jpg"), jpgB); writeFileSync(join(dir, "a.jpg"), jpgA);
const pil = JSON.parse(py(`
import sys, json
from PIL import Image
out = []
for p in sys.argv[1:]:
    im = Image.open(p); im.load(); e = im.getexif(); x = e.get_ifd(0x8769)
    out.append(dict(make=e.get(0x010F), model=e.get(0x0110), artist=e.get(0x013B), dto=x.get(0x9003), iso=x.get(0x8827), lens=x.get(0xA434), gps=len(e.get_ifd(0x8825)), size=im.size))
print(json.dumps(out))
`, join(dir, "b.jpg"), join(dir, "a.jpg")));
assert.equal(pil[0].make, sched.camera.make);
assert.equal(pil[0].model, sched.camera.model);
assert.equal(pil[0].artist, "Nakkas Studio");
assert.equal(pil[0].gps, 0);
assert.deepEqual(pil[0].size, [64, 48]);
const toDate = (s) => new Date(s.replace(/^(\d+):(\d+):(\d+)/, "$1-$2-$3"));
const months = (toDate(pil[1].dto) - toDate(pil[0].dto)) / (30.44 * 86400000);
assert.ok(months >= 5.7 && months <= 12.4, "6-12 months apart: " + months);
for (let i = 0; i < 300; i++) { // calendar-month gap for many case keys
  const c = E.caseSchedule("case-" + i, "2026-12-01T12:00:00Z");
  const gap = (c.after.getFullYear() - c.before.getFullYear()) * 12 + c.after.getMonth() - c.before.getMonth();
  assert.ok(gap >= 6 && gap <= 12 && c.after > c.before, `case-${i}: ${gap} months`);
}
assert.equal(E.scanMarkers(jpgA).aiCount + E.scanMarkers(jpgA).gpsCount, 0);
ok(`Pillow reads ${pil[0].make} / ${pil[0].model}, before ${pil[0].dto} → after ${pil[1].dto} (${months.toFixed(1)} mo), lens ${pil[0].lens}`);

console.log("3) WebP EXIF injection");
for (const f of ["lossy.webp", "lossless.webp"]) {
  const w = E.injectWebpExif(new Uint8Array(readFileSync(join(dir, f))), tiffA);
  writeFileSync(join(dir, "x-" + f), w);
  const r = JSON.parse(py(`
import sys, json
from PIL import Image
im = Image.open(sys.argv[1]); im.load(); e = im.getexif()
print(json.dumps(dict(model=e.get(0x0110), dto=e.get_ifd(0x8769).get(0x9003), size=im.size)))
`, join(dir, "x-" + f)));
  assert.equal(r.model, sched.camera.model);
  assert.equal(r.dto, pil[1].dto);
  assert.deepEqual(r.size, [64, 48]);
  ok(`${f}: VP8X+EXIF readable by Pillow (${r.model})`);
}

console.log("4) Side-by-side split detection");
function synth(w, h, painter) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = painter(x, y); const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; }
  return { width: w, height: h, data };
}
const tex = (x, y) => (x * 7 + y * 13) % 60;
const gut = synth(400, 200, (x, y) => (x >= 210 && x < 218 ? [255, 255, 255] : x < 210 ? [90 + tex(x, y), 60, 50] : [140, 110 + tex(x, y), 90]));
const g = E.findSplitX(gut);
assert.equal(g.kind, "gutter"); assert.equal(g.cut0, 210); assert.equal(g.cut1, 218);
const rects = E.splitRects(400, g);
assert.equal(rects.before.w, rects.after.w); assert.equal(rects.after.x + rects.after.w, 400);
const edge = E.findSplitX(synth(400, 200, (x, y) => (x < 188 ? [40 + (y % 9), 40, 40] : [200, 200 - (y % 9), 200])));
assert.equal(edge.kind, "edge"); assert.ok(Math.abs(edge.cut0 - 188) <= 1);
assert.equal(E.findSplitX(synth(200, 200, () => [9, 9, 9])), null, "not wide → null");
const pairs = E.groupInputs([{ name: "ayse-oncesi.jpg" }, { name: "Ayşe Sonrası.jpg" }, { name: "tek.png" }]);
assert.equal(pairs.filter((c) => c.paired).length, 1);
ok(`gutter at ${g.cut0}-${g.cut1} (halves ${rects.before.w}px), edge at ${edge.cut0}, name pairing öncesi/sonrası OK`);

console.log("5) BMP / TIFF / ICO / GIF / PDF / PNG encoders");
const photo = synth(97, 61, (x, y) => [(x * 3) & 255, (y * 4) & 255, ((x + y) * 2) & 255]);
const enc = {
  "o.bmp": [E.encodeBMP(photo), "BM"], "o.tiff": [E.encodeTIFF(photo), "II*\0"], "o.png": [E.encodePNG(photo), "\x89PNG"],
  "o.ico": [E.encodeICO(photo), "\0\0\x01\0"], "o.gif": [E.encodeGIF(photo), "GIF89a"],
  "o.pdf": [E.encodePDF(E.stripJpegMetadata(new Uint8Array(readFileSync(join(dir, "dirty.jpg")))), 64, 48), "%PDF-1.4"],
};
for (const [n, [bytes, magic]] of Object.entries(enc)) {
  assert.equal(Buffer.from(bytes.subarray(0, magic.length)).toString("latin1"), magic, n + " magic");
  writeFileSync(join(dir, n), bytes);
}
const rep = JSON.parse(py(`
import sys, json, os
from PIL import Image
from pypdf import PdfReader
d = sys.argv[1]; out = {}
for n in ["o.bmp", "o.tiff", "o.png", "o.gif"]:
    im = Image.open(os.path.join(d, n)); im.load(); px = im.convert("RGB").getpixel((40, 30))
    out[n] = dict(fmt=im.format, size=im.size, px=px)
ico = Image.open(os.path.join(d, "o.ico")); out["o.ico"] = dict(fmt=ico.format, sizes=sorted(ico.info["sizes"]))
r = PdfReader(os.path.join(d, "o.pdf")); p = r.pages[0]
out["o.pdf"] = dict(pages=len(r.pages), box=[float(v) for v in p.mediabox], author=r.metadata.author, img=list(p.images[0].image.size))
print(json.dumps(out))
`, dir));
const want = [(40 * 3) & 255, (30 * 4) & 255, (70 * 2) & 255];
for (const n of ["o.bmp", "o.tiff", "o.png"]) { assert.deepEqual(rep[n].size, [97, 61]); assert.deepEqual(rep[n].px, want, n + " pixel"); }
assert.deepEqual(rep["o.gif"].size, [97, 61]);
assert.ok(rep["o.gif"].px.every((v, i) => Math.abs(v - want[i]) <= 24), "gif pixel close");
assert.deepEqual(rep["o.ico"].sizes, [[16, 16], [32, 32], [48, 48], [64, 64], [128, 128], [256, 256]]);
assert.deepEqual(rep["o.pdf"].box, [0, 0, 64, 48]); assert.deepEqual(rep["o.pdf"].img, [64, 48]);
assert.equal(rep["o.pdf"].author, "Nakkas Studio");
// GIF LZW across a dictionary reset (> 4096 codes)
const noisy = synth(300, 200, (x, y) => { const v = Math.imul(x * 2654435761 ^ y * 40503, 2246822519) >>> 0; return [v & 255, (v >> 8) & 255, (v >> 16) & 255]; });
writeFileSync(join(dir, "noisy.gif"), E.encodeGIF(noisy));
assert.equal(py(`import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]); im.load(); print(im.size)`, join(dir, "noisy.gif")), "(300, 200)");
ok(Object.entries(rep).map(([n, r]) => `${n}:${r.fmt || "PDF"}`).join(" ") + " — Pillow/pypdf read all, pixels exact, LZW reset OK");

console.log("6) ZIP round-trip");
const files = [
  { name: "01-cms-webp/ayse-before.webp", data: new Uint8Array(readFileSync(join(dir, "x-lossy.webp"))) },
  { name: "04-format-bmp/örnek.bmp", data: enc["o.bmp"][0] },
  { name: "report.md", data: "# Rapor\n" + "satır\n".repeat(200) },
];
const zip = await E.writeZip(files);
const zpath = join(dir, "Nakkas-Paket.zip");
writeFileSync(zpath, zip);
execFileSync("uv", ["run", "-q", "--no-project", "python", "-m", "zipfile", "-t", zpath], { stdio: "inherit" });
const listed = py(`import sys, zipfile\nz = zipfile.ZipFile(sys.argv[1]); print("|".join(f"{i.filename}:{i.compress_type}" for i in z.infolist()))`, zpath);
assert.match(listed, /report\.md:8/, "report.md deflated");
const back = await E.readZip(zip);
assert.deepEqual(back.entries.map((e) => e.name), files.map((f) => f.name));
assert.deepEqual(Buffer.from(back.entries[1].data), Buffer.from(files[1].data));
// Python-written DEFLATE zip with a traversal entry → read, reject `..`
py(`import sys, zipfile\nz = zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED)\nz.writestr("klasor/a.jpg", open(sys.argv[2], "rb").read())\nz.writestr("../evil.jpg", b"x")\nz.writestr("__MACOSX/._a.jpg", b"x")\nz.close()`, join(dir, "in.zip"), join(dir, "dirty.jpg"));
const inz = await E.readZip(new Uint8Array(readFileSync(join(dir, "in.zip"))));
assert.deepEqual(inz.rejected, ["../evil.jpg"]);
assert.deepEqual(Buffer.from(inz.entries[0].data), Buffer.from(dirty));
ok(`python -m zipfile -t OK (${listed.split("|").length} entries), Python DEFLATE zip read, '../evil.jpg' rejected`);

console.log(`\nALL ${passed} CHECKS PASSED  (fixtures: ${dir})`);
