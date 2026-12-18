import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import sr from "./src/sr-manager.js";

const { SR_ASSETS, MODEL_FILES, srTarget, isAllowedSrUrl, getSrState, fetchBuffer, installSrEngine } = sr;

// 1) Platform / arch capability detection
assert.equal(srTarget("win32", "x64"), "win32-x64");
assert.equal(srTarget("win32", "ia32"), null);
assert.equal(srTarget("win32", "arm64"), null);
assert.equal(srTarget("darwin", "arm64"), "darwin-universal");
assert.equal(srTarget("darwin", "x64"), "darwin-universal");
assert.equal(srTarget("linux", "x64"), "linux-x64");
assert.equal(srTarget("linux", "arm64"), null);
for (const a of Object.values(SR_ASSETS)) {
  assert.match(a.sha256, /^[0-9a-f]{64}$/);
  assert.ok(isAllowedSrUrl(a.url), a.url);
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nakkas-sr-test-"));
assert.equal(getSrState(path.join(tmp, "none"), "win32", "ia32").status, "unsupported");
assert.equal(getSrState(path.join(tmp, "none"), "linux", "x64").status, "missing");
const unsupported = await installSrEngine({ srDir: path.join(tmp, "x"), platform: "win32", arch: "arm64", fetch: () => assert.fail("must not download") });
assert.equal(unsupported.status, "unsupported");

// 2) Strict HTTPS host allowlist (also enforced before any request is made)
assert.ok(isAllowedSrUrl("https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/x.zip"));
assert.ok(isAllowedSrUrl("https://objects.githubusercontent.com/a"));
assert.ok(isAllowedSrUrl("https://release-assets.githubusercontent.com/a"));
assert.ok(!isAllowedSrUrl("http://github.com/xinntao/x.zip"));
assert.ok(!isAllowedSrUrl("https://evil.example.com/x.zip"));
assert.ok(!isAllowedSrUrl("https://github.com.evil.example/x.zip"));
assert.ok(!isAllowedSrUrl("https://api.github.com/repos/x"));
assert.ok(!isAllowedSrUrl("file:///etc/passwd"));
assert.ok(!isAllowedSrUrl("not a url"));
await assert.rejects(() => fetchBuffer("https://evil.example.com/x.zip"), /İzin verilmeyen/);
await assert.rejects(() => fetchBuffer("http://github.com/x.zip"), /İzin verilmeyen/);

// 3) SHA-256 pass / tamper reject on a synthetic upstream-shaped zip
function makeZip(entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const comp = zlib.deflateRawSync(data);
    const nameBuf = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, nameBuf, comp);
    central.push(ch, nameBuf);
    offset += 30 + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

const zip = makeZip([
  ["realesrgan-ncnn-vulkan", Buffer.from("#!/bin/sh\necho fake-sr\n")],
  ["README.md", Buffer.from("not extracted")],
  ["models/realesr-animevideov3-x4.bin", Buffer.alloc(64, 1)],
  [MODEL_FILES[0], Buffer.from("7767517\n")],
  [MODEL_FILES[1], crypto.randomBytes(4096)],
]);
const sha256 = crypto.createHash("sha256").update(zip).digest("hex");
const realLinux = SR_ASSETS["linux-x64"];
const originalSha = realLinux.sha256;
realLinux.sha256 = sha256; // pin the synthetic archive for this test only

// tampered: one flipped byte must be rejected and leave nothing installed
const tampered = Buffer.from(zip);
tampered[40] ^= 0xff;
const badDir = path.join(tmp, "bad");
await assert.rejects(
  () => installSrEngine({ srDir: badDir, platform: "linux", arch: "x64", fetch: async () => tampered }),
  /SHA-256/
);
assert.ok(!fs.existsSync(badDir));

const goodDir = path.join(tmp, "sr");
let fetchedUrl = "";
const st = await installSrEngine({
  srDir: goodDir,
  platform: "linux",
  arch: "x64",
  fetch: async (url) => ((fetchedUrl = url), zip),
});
assert.equal(fetchedUrl, realLinux.url);
assert.equal(st.status, "ready");
assert.deepEqual(fs.readdirSync(goodDir).sort(), ["models", "realesrgan-ncnn-vulkan"]);
assert.deepEqual(fs.readdirSync(path.join(goodDir, "models")).sort(), ["realesrgan-x4plus.bin", "realesrgan-x4plus.param"]);
if (process.platform !== "win32") {
  assert.equal(fs.statSync(path.join(goodDir, "realesrgan-ncnn-vulkan")).mode & 0o777, 0o755);
}
assert.equal(getSrState(goodDir, "linux", "x64").status, "ready");

realLinux.sha256 = originalSha;
fs.rmSync(tmp, { recursive: true, force: true });
console.log("SR_MANAGER_TESTS_PASSED");
