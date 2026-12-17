"use strict";

const { spawn, execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");

const DEFAULT_RELEASE_API = "https://api.github.com/repos/jigerdev/nakkas-photo/releases/latest";
const ALLOWED_HOSTS = new Set([
  "api.github.com",
  "github.com",
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
]);

function parseSemver(raw) {
  const cleaned = String(raw || "").trim().replace(/^v/i, "");
  const [core, pre = ""] = cleaned.split("-", 2);
  const parts = core.split(".").map((n) => parseInt(n, 10) || 0);
  return {
    major: parts[0] || 0,
    minor: parts[1] || 0,
    patch: parts[2] || 0,
    pre,
  };
}

function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;
  if (!pa.pre && pb.pre) return 1;
  if (pa.pre && !pb.pre) return -1;
  return pa.pre.localeCompare(pb.pre);
}

function isAllowedUpdateUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (process.env.NAKKAS_UPDATE_TEST === "1" && u.protocol === "http:" && u.hostname === "127.0.0.1") {
      return true;
    }
    return u.protocol === "https:" && ALLOWED_HOSTS.has(u.hostname);
  } catch (_) {
    return false;
  }
}

function httpGetBuffer(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUpdateUrl(url)) {
      return reject(new Error(`Güvenlik: İzin verilmeyen güncelleme adresi (${url})`));
    }
    const client = url.startsWith("http:") ? http : https;
    const req = client.get(
      url,
      {
        headers: {
          "User-Agent": "Nakkas-AutoUpdater/1.0",
          Accept: "application/vnd.github+json, application/octet-stream, */*",
        },
        timeout: 20000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          if (maxRedirects <= 0) return reject(new Error("Çok fazla yönlendirme."));
          const nextUrl = new URL(res.headers.location, url).toString();
          return resolve(httpGetBuffer(nextUrl, maxRedirects - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Güncelleme sunucusu yanıtı: HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks)));
      }
    );
    req.on("timeout", () => req.destroy(new Error("Güncelleme denetimi zaman aşımına uğradı.")));
    req.on("error", reject);
  });
}

function downloadFileWithProgress(url, destPath, onProgress, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUpdateUrl(url)) {
      return reject(new Error(`Güvenlik: İzin verilmeyen indirme adresi (${url})`));
    }
    const client = url.startsWith("http:") ? http : https;
    const req = client.get(
      url,
      {
        headers: { "User-Agent": "Nakkas-AutoUpdater/1.0" },
        timeout: 60000,
      },
      (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          if (maxRedirects <= 0) return reject(new Error("Çok fazla yönlendirme."));
          const nextUrl = new URL(res.headers.location, url).toString();
          return resolve(downloadFileWithProgress(nextUrl, destPath, onProgress, maxRedirects - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`İndirme başarısız: HTTP ${res.statusCode}`));
        }
        const total = parseInt(res.headers["content-length"] || "0", 10) || 0;
        let received = 0;
        const hash = crypto.createHash("sha256");
        const out = fs.createWriteStream(destPath);

        res.on("data", (chunk) => {
          received += chunk.length;
          hash.update(chunk);
          if (onProgress && total > 0) {
            onProgress(Math.min(99, Math.round((received / total) * 100)), received, total);
          }
        });
        res.pipe(out);
        out.on("finish", () => {
          out.close(() => resolve({ sha256: hash.digest("hex"), bytes: received }));
        });
        out.on("error", (err) => {
          try {
            fs.unlinkSync(destPath);
          } catch (_) {}
          reject(err);
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("İndirme bağlantısı zaman aşımına uğradı.")));
    req.on("error", reject);
  });
}

function pickPlatformAsset(assets, platform = process.platform, arch = process.arch, env = process.env) {
  const list = Array.isArray(assets) ? assets : [];
  const byName = (pred) => list.find((a) => a && typeof a.name === "string" && pred(a.name));

  if (platform === "win32") {
    const archTag = arch === "arm64" ? "aarch64" : arch === "ia32" ? "x86" : "x86_64";
    const isPortable = Boolean(env.PORTABLE_EXECUTABLE_FILE);
    if (isPortable) {
      return (
        byName((n) => n.endsWith(`-${archTag}-portable.exe`)) ||
        byName((n) => n.endsWith(`-${archTag}.exe`))
      );
    }
    return (
      byName((n) => n.endsWith(`-${archTag}.exe`) && !n.includes("-portable")) ||
      byName((n) => n.endsWith("-x86_64.exe") && !n.includes("-portable"))
    );
  }

  if (platform === "darwin") {
    const archTag = arch === "arm64" ? "aarch64" : "x86_64";
    return (
      byName((n) => n.endsWith(`-${archTag}.dmg`)) ||
      byName((n) => n.endsWith("-universal.dmg"))
    );
  }

  if (platform === "linux") {
    if (env.APPIMAGE) {
      return byName((n) => n.endsWith(".AppImage"));
    }
    return byName((n) => n.endsWith(".deb")) || byName((n) => n.endsWith(".AppImage"));
  }

  return null;
}

function parseSha256Sums(text) {
  const map = new Map();
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (m) {
      map.set(path.basename(m[2].trim()), m[1].toLowerCase());
    }
  }
  return map;
}

async function checkForUpdates(currentVersion, opts = {}) {
  const apiUrl = opts.apiUrl || process.env.NAKKAS_UPDATE_API_URL || DEFAULT_RELEASE_API;
  const raw = await httpGetBuffer(apiUrl);
  const rel = JSON.parse(raw.toString("utf8"));
  const latestTag = String(rel.tag_name || "").trim();
  const latestVersion = latestTag.replace(/^v/i, "");
  if (!latestVersion) {
    throw new Error("Sürüm bilgisi okunamadı.");
  }

  const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
  const asset = pickPlatformAsset(
    rel.assets || [],
    opts.platform || process.platform,
    opts.arch || process.arch,
    opts.env || process.env
  );
  const sumsAsset = (rel.assets || []).find((a) => a && a.name === "SHA256SUMS.txt");

  return {
    hasUpdate,
    currentVersion: String(currentVersion).replace(/^v/i, ""),
    latestVersion,
    latestTag,
    releaseUrl: rel.html_url || "https://github.com/jigerdev/nakkas-photo/releases/latest",
    notes: String(rel.body || "").slice(0, 1200),
    asset: asset
      ? {
          name: asset.name,
          url: asset.browser_download_url,
          size: asset.size || 0,
        }
      : null,
    sumsUrl: sumsAsset ? sumsAsset.browser_download_url : null,
  };
}

async function downloadUpdatePackage(updateInfo, onProgress) {
  if (!updateInfo || !updateInfo.asset || !updateInfo.asset.url) {
    throw new Error("Bu işletim sistemi için uygun güncelleme paketi bulunamadı.");
  }

  let expectedSha = null;
  if (updateInfo.sumsUrl) {
    const sumsBuf = await httpGetBuffer(updateInfo.sumsUrl);
    const sumsMap = parseSha256Sums(sumsBuf.toString("utf8"));
    expectedSha = sumsMap.get(updateInfo.asset.name) || null;
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nakkas-upd-"));
  const destPath = path.join(tmpDir, path.basename(updateInfo.asset.name));

  const { sha256 } = await downloadFileWithProgress(updateInfo.asset.url, destPath, onProgress);
  if (expectedSha && sha256.toLowerCase() !== expectedSha.toLowerCase()) {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
    throw new Error("Güvenlik doğrulaması başarısız: İndirilen paketin SHA-256 özeti eşleşmedi.");
  }

  return { filePath: destPath, sha256, verified: Boolean(expectedSha) };
}

function applyDownloadedUpdate(filePath, { app, shell }) {
  if (process.platform === "win32") {
    const portableTarget = process.env.PORTABLE_EXECUTABLE_FILE;
    const batPath = path.join(path.dirname(filePath), "apply-update.cmd");
    if (portableTarget && fs.existsSync(portableTarget)) {
      const script = [
        "@echo off",
        "ping 127.0.0.1 -n 3 > nul",
        `move /Y "${filePath}" "${portableTarget}"`,
        `start "" "${portableTarget}"`,
      ].join("\r\n");
      fs.writeFileSync(batPath, script, "utf8");
    } else {
      const appExe = process.execPath;
      const script = [
        "@echo off",
        "ping 127.0.0.1 -n 2 > nul",
        `"${filePath}" /S`,
        `if exist "${appExe}" start "" "${appExe}"`,
      ].join("\r\n");
      fs.writeFileSync(batPath, script, "utf8");
    }
    const child = spawn("cmd.exe", ["/c", batPath], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.unref();
    app.quit();
    return { ok: true, mode: "win32-installer" };
  }

  if (process.platform === "linux") {
    if (process.env.APPIMAGE && filePath.endsWith(".AppImage")) {
      fs.chmodSync(filePath, 0o755);
      fs.copyFileSync(filePath, process.env.APPIMAGE);
      fs.chmodSync(process.env.APPIMAGE, 0o755);
      const child = spawn(process.env.APPIMAGE, [], { detached: true, stdio: "ignore" });
      child.unref();
      app.exit(0);
      return { ok: true, mode: "linux-appimage" };
    }
    if (filePath.endsWith(".deb")) {
      const child = spawn("pkexec", ["dpkg", "-i", filePath], { stdio: "ignore" });
      child.on("error", () => shell.openPath(filePath));
      child.on("exit", (code) => {
        if (code === 0) {
          app.relaunch();
          app.exit(0);
        } else {
          shell.openPath(filePath);
        }
      });
      return { ok: true, mode: "linux-deb" };
    }
  }

  if (process.platform === "darwin" && filePath.endsWith(".dmg")) {
    const mnt = fs.mkdtempSync(path.join(os.tmpdir(), "nakkas-mnt-"));
    try {
      execFileSync("hdiutil", ["attach", filePath, "-nobrowse", "-readonly", "-mountpoint", mnt], {
        stdio: "ignore",
      });
      const appName = fs.readdirSync(mnt).find((f) => f.endsWith(".app"));
      const targetApp = appName ? path.join("/Applications", appName) : "";
      if (appName && fs.existsSync("/Applications")) {
        try {
          execFileSync("ditto", [path.join(mnt, appName), targetApp]);
          try {
            execFileSync("xattr", ["-cr", targetApp]);
          } catch (_) {}
          execFileSync("hdiutil", ["detach", mnt, "-quiet"]);
          const child = spawn("open", ["-n", targetApp], { detached: true, stdio: "ignore" });
          child.unref();
          app.exit(0);
          return { ok: true, mode: "darwin-dmg-auto" };
        } catch (_) {
          // /Applications not writable without admin: reveal mounted DMG for drag-and-drop
          shell.openPath(mnt);
          return { ok: true, mode: "darwin-dmg-finder" };
        }
      }
    } catch (_) {}
  }

  shell.openPath(filePath);
  return { ok: true, mode: "open-installer" };
}

module.exports = {
  parseSemver,
  compareSemver,
  pickPlatformAsset,
  parseSha256Sums,
  checkForUpdates,
  downloadUpdatePackage,
  applyDownloadedUpdate,
};
