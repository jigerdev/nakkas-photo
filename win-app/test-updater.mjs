import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import updater from "./src/updater.js";

const {
  compareSemver,
  pickPlatformAsset,
  checkForUpdates,
  downloadUpdatePackage,
} = updater;

// 1) Semver comparison edge cases
assert.equal(compareSemver("1.0.1", "1.0.0"), 1);
assert.equal(compareSemver("v1.0.0", "1.0.0"), 0);
assert.equal(compareSemver("1.10.0", "1.2.0"), 1);
assert.equal(compareSemver("1.1.0", "1.1.0-beta.1"), 1);
assert.equal(compareSemver("1.1.0-beta.1", "1.1.0"), -1);

// 2) Platform & architecture asset selection across all RustDesk-style targets
const mockAssets = [
  "nakkas-1.1.0-x86_64.exe",
  "nakkas-1.1.0-x86_64-portable.exe",
  "nakkas-1.1.0-aarch64.exe",
  "nakkas-1.1.0-aarch64-portable.exe",
  "nakkas-1.1.0-x86.exe",
  "nakkas-1.1.0-x86-portable.exe",
  "nakkas-1.1.0-universal.dmg",
  "nakkas-1.1.0-aarch64.dmg",
  "nakkas-1.1.0-x86_64.dmg",
  "nakkas-1.1.0-x86_64.deb",
  "nakkas-1.1.0-x86_64.AppImage",
  "SHA256SUMS.txt",
].map((name) => ({ name, browser_download_url: `https://github.com/jigerdev/nakkas-photo/releases/download/v1.1.0/${name}` }));

assert.equal(pickPlatformAsset(mockAssets, "win32", "x64", {}).name, "nakkas-1.1.0-x86_64.exe");
assert.equal(
  pickPlatformAsset(mockAssets, "win32", "x64", { PORTABLE_EXECUTABLE_FILE: "C:\\Nakkas.exe" }).name,
  "nakkas-1.1.0-x86_64-portable.exe"
);
assert.equal(pickPlatformAsset(mockAssets, "win32", "arm64", {}).name, "nakkas-1.1.0-aarch64.exe");
assert.equal(
  pickPlatformAsset(mockAssets, "win32", "ia32", { PORTABLE_EXECUTABLE_FILE: "C:\\Nakkas.exe" }).name,
  "nakkas-1.1.0-x86-portable.exe"
);
assert.equal(pickPlatformAsset(mockAssets, "darwin", "arm64", {}).name, "nakkas-1.1.0-aarch64.dmg");
assert.equal(pickPlatformAsset(mockAssets, "darwin", "x64", {}).name, "nakkas-1.1.0-x86_64.dmg");
assert.equal(pickPlatformAsset(mockAssets, "linux", "x64", {}).name, "nakkas-1.1.0-x86_64.deb");
assert.equal(
  pickPlatformAsset(mockAssets, "linux", "x64", { APPIMAGE: "/tmp/nakkas.AppImage" }).name,
  "nakkas-1.1.0-x86_64.AppImage"
);

// 3) Origin allowlist enforcement
await assert.rejects(
  () => checkForUpdates("1.0.0", { apiUrl: "https://evil.example.com/releases/latest" }),
  /İzin verilmeyen/
);

// 4) Full check -> download -> SHA-256 verification & tamper rejection test
process.env.NAKKAS_UPDATE_TEST = "1";
const payload = Buffer.from("nakkas-fake-signed-binary-payload-v1.1.0".repeat(256), "utf8");
const realSha = crypto.createHash("sha256").update(payload).digest("hex");
let serveTamperedSums = false;

const srv = http.createServer((req, res) => {
  const base = `http://127.0.0.1:${srv.address().port}`;
  if (req.url === "/latest") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        tag_name: "v1.1.0",
        html_url: "https://github.com/jigerdev/nakkas-photo/releases/tag/v1.1.0",
        body: "Auto-update release test",
        assets: [
          {
            name: "nakkas-1.1.0-x86_64.AppImage",
            size: payload.length,
            browser_download_url: `${base}/bin/nakkas-1.1.0-x86_64.AppImage`,
          },
          {
            name: "SHA256SUMS.txt",
            size: 128,
            browser_download_url: `${base}/SHA256SUMS.txt`,
          },
        ],
      })
    );
  } else if (req.url === "/SHA256SUMS.txt") {
    const hashToServe = serveTamperedSums ? "0".repeat(64) : realSha;
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(`${hashToServe}  nakkas-1.1.0-x86_64.AppImage\n`);
  } else if (req.url === "/bin/nakkas-1.1.0-x86_64.AppImage") {
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": String(payload.length) });
    res.end(payload);
  } else {
    res.writeHead(404);
    res.end();
  }
});

await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const apiUrl = `http://127.0.0.1:${srv.address().port}/latest`;

try {
  const info = await checkForUpdates("1.0.0", {
    apiUrl,
    platform: "linux",
    arch: "x64",
    env: { APPIMAGE: "/tmp/nakkas.AppImage" },
  });
  assert.equal(info.hasUpdate, true);
  assert.equal(info.latestVersion, "1.1.0");
  assert.equal(info.asset.name, "nakkas-1.1.0-x86_64.AppImage");

  const progressTicks = [];
  const pkg = await downloadUpdatePackage(info, (pct) => progressTicks.push(pct));
  assert.equal(pkg.verified, true);
  assert.equal(pkg.sha256, realSha);
  assert.equal(fs.readFileSync(pkg.filePath).equals(payload), true);
  assert.ok(progressTicks.length > 0);
  fs.rmSync(pkg.filePath, { force: true });

  // Verify tampered SHA256SUMS immediately aborts & deletes downloaded file
  serveTamperedSums = true;
  await assert.rejects(() => downloadUpdatePackage(info), /SHA-256 özeti eşleşmedi/);
} finally {
  srv.close();
}

console.log("AUTO_UPDATER_TESTS_PASSED: semver, 8 OS/arch targets, origin allowlist, SHA-256 verify & tamper rejection OK");
