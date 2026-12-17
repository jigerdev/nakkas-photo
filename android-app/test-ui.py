"""Headless-Chromium smoke test of the WebView UI + engine (picker -> runJob -> ZIP).
Run: uv run --no-project --with pillow --with playwright python android-app/test-ui.py
(needs `playwright install chromium` once; optional args: [www_dir] [fixture_dir] [chrome_path])"""
import sys, io, json, zipfile, pathlib
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

import tempfile
arg = lambda i, dflt: sys.argv[i] if len(sys.argv) > i else dflt
www = pathlib.Path(arg(1, pathlib.Path(__file__).parent / "app/src/main/assets/www")).resolve()
d = pathlib.Path(arg(2, tempfile.mkdtemp(prefix="nakkas-ui-"))); d.mkdir(exist_ok=True)
chrome = arg(3, None)
# fixtures: wide side-by-side with white gutter, a named pair with GPS + AI XMP, a zip
im = Image.new("RGB", (1000, 500), (255, 255, 255)); dr = ImageDraw.Draw(im)
dr.rectangle((0, 0, 489, 499), fill=(150, 90, 70)); dr.rectangle((510, 0, 999, 499), fill=(90, 140, 120))
for i in range(0, 480, 20): dr.line((i, 0, i + 40, 499), fill=(200, 160, 140)); dr.line((520 + i, 0, 560 + i, 499), fill=(60, 100, 90))
im.save(d / "vaka-yanyana.jpg", quality=90)
ex = Image.Exif(); ex[0x0131] = "Midjourney"; g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (41.0, 1.0, 2.0)
xmp = b'<x:xmpmeta><rdf:Description c2pa:x="1" xmp:CreatorTool="Stable Diffusion"/></x:xmpmeta>'
Image.new("RGB", (600, 750), (170, 120, 100)).save(d / "ayse-oncesi.jpg", exif=ex, xmp=xmp)
Image.new("RGB", (600, 750), (120, 170, 100)).save(d / "ayse-sonrasi.jpg", exif=ex)
with zipfile.ZipFile(d / "arsiv.zip", "w", zipfile.ZIP_DEFLATED) as z:
    buf = io.BytesIO(); Image.new("RGB", (400, 300), (30, 60, 200)).save(buf, "PNG"); z.writestr("klasor/tek.png", buf.getvalue())
    z.writestr("../kotu.jpg", b"x")

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=chrome)
    page = b.new_page(viewport={"width": 412, "height": 915}, accept_downloads=True)
    errs = []; page.on("pageerror", lambda e: errs.append(str(e))); page.on("console", lambda m: m.type == "error" and errs.append(m.text))
    page.goto((www / "index.html").as_uri())
    page.click("#guideNext"); page.click("#guideNext"); page.click("#guideNext"); page.click("#guideNext")  # walk + close guide
    assert page.is_hidden("#guide")
    page.screenshot(path=str(d / "home.png"), full_page=True)
    n = page.eval_on_selector_all(".wedge-group", "e => e.length"); assert n == 7, n
    page.click("#useTabs [data-u=all_formats_9]")
    assert page.text_content("#hubTitle") == "Danışman & 9 Format"
    page.click(".wedge-group[data-id=split]")  # single tap focuses
    assert page.text_content("#hubTitle") == "Yan Yana Ayır"
    page.click("#useTabs [data-u=all_formats_9]")
    with page.expect_file_chooser() as fc: page.click("#hub")
    with page.expect_download(timeout=180000) as dl:
        fc.value.set_files([str(d / f) for f in ["vaka-yanyana.jpg", "ayse-oncesi.jpg", "ayse-sonrasi.jpg", "arsiv.zip"]])
    out = d / dl.value.suggested_filename; dl.value.save_as(out)
    page.wait_for_selector("#result:not([hidden])")
    page.screenshot(path=str(d / "result.png"))
    print("download:", out.name, "stats:", page.inner_text("#resStats").replace("\n", " "))
    print("notes:", page.inner_text("#resNotes").replace("\n", " | "))
    print("recents:", page.inner_text("#recents").replace("\n", " "))
    print("page errors:", errs)
    b.close()

z = zipfile.ZipFile(out); assert z.testzip() is None
names = z.namelist(); print(len(names), "entries"); print("\n".join(sorted(names)))
rep = json.loads(z.read("report.json"))["summary"]
print("summary:", {k: rep[k] for k in ["source_images", "total_outputs", "paired_cases", "unpaired_items", "source_ai_hits_removed", "source_gps_tags_removed", "output_ai_hits", "output_gps_tags", "skipped_files"]})
for n in names:
    if n.split(".")[-1] in ("jpg", "webp", "png", "tiff", "bmp", "ico", "gif", "avif"):
        im = Image.open(io.BytesIO(z.read(n))); im.load()
        if n.endswith((".jpg", ".webp")):
            e = im.getexif(); x = e.get_ifd(0x8769)
            assert e.get(0x0110) and x.get(0x9003) and not e.get_ifd(0x8825), n
            if n.startswith("01-cms-webp"): assert len(z.read(n)) <= 780 * 1024
assert rep["total_outputs"] > 0 and rep["output_ai_hits"] == 0 and rep["output_gps_tags"] == 0 and not errs, (rep, errs)
print("UI SMOKE PASSED: all image outputs open in Pillow; jpg/webp carry camera EXIF, no GPS")
