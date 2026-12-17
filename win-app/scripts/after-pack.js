"use strict";

const fs = require("node:fs");
const path = require("node:path");

/**
 * Post-pack hook:
 * - macOS: ad-hoc deep codesign so Apple Silicon Gatekeeper runs embedded Python/Mach-O cleanly.
 * - Windows: pure-JS PE resource patcher (resedit) embedding icon.ico & Nakkaş VersionInfo.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName === "darwin" && process.platform === "darwin") {
    // Skip signing intermediate @electron/universal *-temp bundles (otherwise _CodeSignature XML SHAs differ before lipo merge)
    if (context.appOutDir.includes("universal") && context.appOutDir.endsWith("-temp")) {
      return;
    }
    const { execFileSync } = require("node:child_process");
    const appDirEntry = fs.readdirSync(context.appOutDir).find((f) => f.endsWith(".app"));
    if (appDirEntry) {
      const appPath = path.join(context.appOutDir, appDirEntry);
      execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], { stdio: "inherit" });
      console.log(`[afterPack] Ad-hoc codesigned macOS bundle -> ${appPath}`);
    }
    return;
  }
  if (context.electronPlatformName !== "win32") return;

  const ResEdit = await import("resedit");
  const candidates = [
    `${context.packager.executableName || ""}.exe`,
    `${context.packager.appInfo.productFilename}.exe`,
    "Nakkas.exe",
  ].filter((n) => n !== ".exe");
  const exePath = candidates.map((n) => path.join(context.appOutDir, n)).find((p) => fs.existsSync(p));
  const icoPath = path.resolve(__dirname, "..", "build", "icon.ico");

  if (!exePath || !fs.existsSync(icoPath)) return;

  const exeData = fs.readFileSync(exePath);
  const exe = ResEdit.NtExecutable.from(exeData, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    1,
    1033,
    iconFile.icons.map((item) => item.data)
  );

  const viList = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (viList.length > 0) {
    const vi = viList[0];
    vi.setFileVersion(1, 0, 1, 0, 1033);
    vi.setProductVersion(1, 0, 1, 0, 1033);
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        CompanyName: "Nakkaş Studio",
        FileDescription: "Nakkaş — Before/After AI İzi Temizleyici & 9 Format Görsel Stüdyosu",
        FileVersion: "1.0.1",
        InternalName: "Nakkas",
        LegalCopyright: "Copyright © 2026 Nakkaş Studio",
        OriginalFilename: path.basename(exePath),
        ProductName: "Nakkaş",
        ProductVersion: "1.0.1",
      }
    );
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`[afterPack] Patched PE icon & VersionInfo -> ${exePath}`);
};
