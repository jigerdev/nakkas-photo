"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function safeWorkingDir(app, fallbackDir) {
  for (const candidate of [
    (() => {
      try {
        return app.getPath("temp");
      } catch (_) {
        return "";
      }
    })(),
    os.tmpdir(),
    fallbackDir,
    process.cwd(),
  ]) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return os.tmpdir();
}

function resolveRuntime(app) {
  const platKey =
    process.platform === "win32" ? "win" : process.platform === "darwin" ? "mac" : "linux";
  const resCandidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, `runtime-${platKey}-${process.arch}`),
        path.join(process.resourcesPath, "runtime"),
      ]
    : [path.resolve(__dirname, "..", "vendor", `runtime-${platKey}-${process.arch}`)];

  for (const resBase of resCandidates) {
    if (process.platform === "win32") {
      const pyExe = path.join(resBase, "python", "python.exe");
      const exifExe = path.join(resBase, "exiftool", "exiftool.exe");
      if (fs.existsSync(pyExe)) {
        return {
          pythonCmd: pyExe,
          pythonPrefixArgs: ["-X", "utf8", "-m", "hh_photo.cli"],
          exiftoolBin: fs.existsSync(exifExe) ? exifExe : "exiftool",
          cwd: safeWorkingDir(app, path.dirname(pyExe)),
        };
      }
    } else {
      const pyUnix = path.join(resBase, "python", "bin", "python3");
      const exifUnix = path.join(resBase, "exiftool", "exiftool");
      if (fs.existsSync(pyUnix)) {
        return {
          pythonCmd: pyUnix,
          pythonPrefixArgs: ["-X", "utf8", "-m", "hh_photo.cli"],
          exiftoolBin: fs.existsSync(exifUnix) ? exifUnix : "exiftool",
          cwd: safeWorkingDir(app, path.dirname(pyUnix)),
        };
      }
    }
  }

  const repoRoot = path.resolve(__dirname, "..", "..");
  const venvPy = path.join(repoRoot, ".venv", "bin", "python");
  return {
    pythonCmd: fs.existsSync(venvPy) ? venvPy : "python3",
    pythonPrefixArgs: ["-m", "hh_photo.cli"],
    exiftoolBin: "exiftool",
    cwd: safeWorkingDir(app, repoRoot),
    pythonPath: fs.existsSync(path.join(repoRoot, "src")) ? path.join(repoRoot, "src") : undefined,
  };
}

/**
 * Spawn hh_photo.cli with real-time HH_EVENT JSON streaming and all-format support.
 */
function runPhotoJob({ app, inputs, stages, extraFormats, outputRoot, fitMode, upscale, srDir, onEvent }) {
  const rt = resolveRuntime(app);
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const firstBase =
    path
      .basename(inputs[0], path.extname(inputs[0]))
      .normalize("NFC") // macOS hands over NFD names: keep "ğ" one letter, not "g-"
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "nakkas-paket";

  const cleanExtras = Array.isArray(extraFormats)
    ? extraFormats.map((f) => String(f).trim().toLowerCase()).filter(Boolean)
    : [];
  const isVerifyOnly = stages.length === 1 && stages[0] === "audit_zip" && cleanExtras.length === 0;
  const outDir = path.join(outputRoot, `${firstBase}-${ts}`);

  let cliArgs;
  if (isVerifyOnly) {
    cliArgs = [...rt.pythonPrefixArgs, "verify", ...inputs, "--json-progress"];
  } else {
    const allFive =
      stages.includes("split") &&
      stages.includes("cms_webp") &&
      stages.includes("camera_jpg") &&
      stages.includes("combined_jpg") &&
      stages.includes("audit_zip");

    cliArgs = [
      ...rt.pythonPrefixArgs,
      "process",
      ...inputs,
      "-o",
      outDir,
      "--fit",
      fitMode || "keep",
      "--json-progress",
    ];
    if (allFive && cleanExtras.length === 0) {
      cliArgs.push("--all", "--zip");
    } else {
      const stageArg = stages.length > 0 ? stages.join(",") : "extra_only";
      cliArgs.push("--stages", stageArg);
      if (cleanExtras.length > 0) {
        cliArgs.push("--extra-formats", cleanExtras.join(","));
      }
      if (stages.includes("audit_zip") || allFive) {
        cliArgs.push("--zip");
      }
    }
    if (upscale === "2x" || upscale === "4x") {
      cliArgs.push("--upscale", upscale);
      if (srDir) cliArgs.push("--sr-dir", srDir);
    }
  }

  const env = {
    ...process.env,
    PYTHONUTF8: "1",
    PYTHONIOENCODING: "utf-8",
    HH_EXIFTOOL_BIN: rt.exiftoolBin,
  };
  if (rt.pythonPath) {
    env.PYTHONPATH = rt.pythonPath;
  }
  if (process.platform === "win32" && path.isAbsolute(rt.exiftoolBin)) {
    env.PATH = `${path.dirname(rt.exiftoolBin)};${env.PATH || ""}`;
  } else if (process.platform !== "win32") {
    const extraDirs = [
      path.isAbsolute(rt.exiftoolBin) ? path.dirname(rt.exiftoolBin) : "",
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
    ].filter(Boolean);
    env.PATH = `${extraDirs.join(":")}:${env.PATH || ""}`;
  }

  const child = spawn(rt.pythonCmd, cliArgs, {
    cwd: rt.cwd,
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdoutBuf = "";
  let stderrBuf = "";

  const handleLine = (raw) => {
    const line = raw.trim();
    if (!line.startsWith("HH_EVENT:")) return;
    try {
      onEvent(JSON.parse(line.slice("HH_EVENT:".length)));
    } catch (_) {}
  };

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk;
    let nl;
    while ((nl = stdoutBuf.indexOf("\n")) !== -1) {
      handleLine(stdoutBuf.slice(0, nl));
      stdoutBuf = stdoutBuf.slice(nl + 1);
    }
  });

  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    // keep only the tail: a long batch can print megabytes of warnings
    stderrBuf = (stderrBuf + chunk).slice(-16000);
  });

  const job = { child, outDir, cancelled: false };
  job.cancel = () => {
    job.cancelled = true;
    if (child.exitCode !== null) return;
    if (process.platform === "win32" && child.pid) {
      // kill the whole tree (python + exiftool children), child.kill() only ends python.exe
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }).on("error", () => child.kill());
    } else {
      child.kill();
    }
  };

  const promise = new Promise((resolve, reject) => {
    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (stdoutBuf) handleLine(stdoutBuf); // final event may lack a trailing newline
      stdoutBuf = "";
      if (job.cancelled) {
        reject(Object.assign(new Error("İşlem iptal edildi."), { cancelled: true }));
      } else if (code === 0 || isVerifyOnly) {
        resolve({ code, outDir, stderr: stderrBuf.trim(), message: friendlyError(stderrBuf, code) });
      } else {
        reject(Object.assign(new Error(friendlyError(stderrBuf, code)), { detail: stderrBuf.trim() }));
      }
    });
  });

  job.promise = promise;
  return job;
}

// The CLI ends every failure with a "HATA: ..." line; show that instead of a raw Python traceback.
function friendlyError(stderr, code) {
  const lines = String(stderr || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const hata = lines.filter((l) => l.startsWith("HATA:")).pop();
  if (hata) return hata.slice(5).trim();
  return lines.pop() || `İşlem hata kodu ile sonlandı (${code}).`;
}

module.exports = { runPhotoJob, resolveRuntime, friendlyError };
