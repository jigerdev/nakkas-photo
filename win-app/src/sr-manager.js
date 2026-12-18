"use strict";

// On-demand installer for the offline Real-ESRGAN (ncnn-vulkan) super-resolution engine.
// Downloads the official xinntao release zip once, verifies a pinned SHA-256 and extracts only
// the binary + the realesrgan-x4plus model into <userData>/sr (layout the Python upscaler expects).

const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const https = require("node:https");
const path = require("node:path");
const zlib = require("node:zlib");

const RELEASE = "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0";
const MODEL_FILES = ["models/realesrgan-x4plus.param", "models/realesrgan-x4plus.bin"];
const SR_ASSETS = {
  "win32-x64": {
    url: `${RELEASE}/realesrgan-ncnn-vulkan-20220424-windows.zip`,
    sha256: "abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d",
    size: 45474481,
    binary: "realesrgan-ncnn-vulkan.exe",
    extra: ["vcomp140.dll"], // OpenMP runtime the .exe links against
  },
  "darwin-universal": {
    url: `${RELEASE}/realesrgan-ncnn-vulkan-20220424-macos.zip`,
    sha256: "e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a",
    size: 51817124,
    binary: "realesrgan-ncnn-vulkan", // Mach-O universal (x86_64 + arm64)
    extra: [],
  },
  "linux-x64": {
    url: `${RELEASE}/realesrgan-ncnn-vulkan-20220424-ubuntu.zip`,
    sha256: "e5aa6eb131234b87c0c51f82b89390f5e3e642b7b70f2b9bbe95b6a285a40c96",
    size: 46931474,
    binary: "realesrgan-ncnn-vulkan",
    extra: [],
  },
};
const ALLOWED_HOSTS = new Set(["github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com"]);

function srTarget(platform = process.platform, arch = process.arch) {
  if (platform === "darwin") return "darwin-universal";
  if (platform === "win32" && arch === "x64") return "win32-x64";
  if (platform === "linux" && arch === "x64") return "linux-x64";
  return null; // win-ia32, win-arm64, linux-arm64...: classic CPU fallback only
}

function isAllowedSrUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    return u.protocol === "https:" && ALLOWED_HOSTS.has(u.hostname);
  } catch (_) {
    return false;
  }
}

function getSrState(srDir, platform = process.platform, arch = process.arch) {
  const key = srTarget(platform, arch);
  if (!key) return { status: "unsupported", target: null, srDir };
  const asset = SR_ASSETS[key];
  const installed = [asset.binary, ...MODEL_FILES].every((f) => fs.existsSync(path.join(srDir, f)));
  return { status: installed ? "ready" : "missing", target: key, srDir, sizeMB: Math.round(asset.size / 1e6) };
}

function fetchBuffer(url, onProgress, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (!isAllowedSrUrl(url)) return reject(new Error(`Güvenlik: İzin verilmeyen indirme adresi (${url})`));
    const req = https.get(url, { headers: { "User-Agent": "Nakkas-SR/1.0" }, timeout: 60000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (maxRedirects <= 0) return reject(new Error("Çok fazla yönlendirme."));
        // every redirect hop is re-checked against the allowlist
        return resolve(fetchBuffer(new URL(res.headers.location, url).toString(), onProgress, maxRedirects - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`İndirme başarısız: HTTP ${res.statusCode}`));
      }
      const total = parseInt(res.headers["content-length"] || "0", 10) || 0;
      const chunks = [];
      let received = 0;
      res.on("data", (c) => {
        chunks.push(c);
        received += c.length;
        if (onProgress && total) onProgress(Math.min(99, Math.round((received / total) * 100)));
      });
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("İndirme bağlantısı zaman aşımına uğradı.")));
    req.on("error", reject);
  });
}

// shortcut: no ZIP64 / data-descriptor support, enough for the pinned upstream zips (all < 4 GB, flags 0)
function readZipEntries(buf, wanted) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("Geçersiz ZIP arşivi.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Bozuk ZIP dizini.");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    if (!wanted.includes(name)) continue;
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    if (method === 0) out.set(name, Buffer.from(raw));
    else if (method === 8) out.set(name, zlib.inflateRawSync(raw));
    else throw new Error(`Desteklenmeyen ZIP sıkıştırması (${method}).`);
  }
  return out;
}

// Verify the pinned hash, then write only the whitelisted files. Nothing lands on disk on mismatch.
function verifyAndExtract(zipBuf, asset, srDir, platform = process.platform, arch = process.arch) {
  const digest = crypto.createHash("sha256").update(zipBuf).digest("hex");
  if (digest !== asset.sha256) {
    throw new Error("Güvenlik doğrulaması başarısız: AI motoru arşivinin SHA-256 özeti eşleşmedi.");
  }
  const wanted = [asset.binary, ...asset.extra, ...MODEL_FILES];
  const files = readZipEntries(zipBuf, wanted);
  const missing = wanted.filter((f) => !files.has(f));
  if (missing.length) throw new Error(`Arşivde eksik dosya: ${missing.join(", ")}`);

  const tmpDir = `${srDir}.partial`;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(tmpDir, "models"), { recursive: true });
  for (const [name, data] of files) fs.writeFileSync(path.join(tmpDir, name), data);
  const bin = path.join(tmpDir, asset.binary);
  if (platform !== "win32") fs.chmodSync(bin, 0o755);
  if (platform === "darwin") {
    try {
      execFileSync("xattr", ["-d", "com.apple.quarantine", bin], { stdio: "ignore" });
    } catch (_) {} // attribute absent: fine
    try {
      execFileSync("codesign", ["--force", "--sign", "-", bin], { stdio: "ignore" });
    } catch (_) {} // unsigned binary still runs locally once quarantine is gone
  }
  fs.rmSync(srDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, srDir);
  return getSrState(srDir, platform, arch);
}

async function installSrEngine({ srDir, platform = process.platform, arch = process.arch, onProgress, fetch = fetchBuffer }) {
  const key = srTarget(platform, arch);
  if (!key) return { status: "unsupported", target: null, srDir };
  const asset = SR_ASSETS[key];
  const zipBuf = await fetch(asset.url, onProgress);
  return verifyAndExtract(zipBuf, asset, srDir, platform, arch);
}

module.exports = { SR_ASSETS, MODEL_FILES, srTarget, isAllowedSrUrl, getSrState, fetchBuffer, readZipEntries, verifyAndExtract, installSrEngine };
