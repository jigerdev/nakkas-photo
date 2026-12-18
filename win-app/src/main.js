"use strict";

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  dialog,
  screen,
  shell,
  Notification,
  nativeImage,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { runPhotoJob } = require("./engine");
const { getSrState, installSrEngine } = require("./sr-manager");
const {
  checkForUpdates,
  downloadUpdatePackage,
  applyDownloadedUpdate,
} = require("./updater");

const ALL_STAGES = ["split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"];

if (process.platform === "linux") {
  app.commandLine.appendSwitch("enable-transparent-visuals");
}

let hudWin = null;
let pillWin = null;
let guideWin = null;
let tray = null;
let activeJob = null;
let lastJobState = null;
let updateState = {
  status: "idle", // idle | checking | up-to-date | available | downloading | installing | error
  currentVersion: app.getVersion(),
  latestVersion: app.getVersion(),
  percent: 0,
  message: "",
  info: null,
};
let updateNotifiedVersion = "";
let macPendingOpenFiles = [];
let macOpenTimer = null;

// macOS Finder / Dock drag-and-drop support
app.on("open-file", (event, filePath) => {
  event.preventDefault();
  if (!filePath) return;
  macPendingOpenFiles.push(filePath);
  if (macOpenTimer) clearTimeout(macOpenTimer);
  macOpenTimer = setTimeout(() => {
    const batch = [...macPendingOpenFiles];
    macPendingOpenFiles = [];
    if (app.isReady() && settings) {
      startBatchJob({
        inputs: batch,
        stages: settings.selectedStages,
        extraFormats: settings.extraFormats,
      });
    } else {
      macPendingOpenFiles = batch;
    }
  }, 150);
});

function getSettingsPath() {
  return path.join(app.getPath("userData"), "hh-settings.json");
}

function defaultOutputRoot() {
  return path.join(app.getPath("desktop"), "Nakkas-Outputs");
}

function loadSettings() {
  const defaults = {
    firstRunCompleted: false,
    hotkey: "CommandOrControl+Shift+H",
    usagePurpose: "all_suite",
    selectedStages: [...ALL_STAGES],
    extraFormats: [],
    fitMode: "keep",
    upscale: "off",
    autoStart: false,
    outputRoot: defaultOutputRoot(),
    lastOutputDir: "",
    savedPresets: [
      {
        id: "preset-tam-paket",
        name: "★ Tam Paket (Web + Kamera + Sunum)",
        usagePurpose: "all_suite",
        selectedStages: [...ALL_STAGES],
        extraFormats: [],
        fitMode: "keep",
      },
      {
        id: "preset-web-seo",
        name: "🌐 Web & CMS (WebP + AVIF)",
        usagePurpose: "web_cms",
        selectedStages: ["split", "cms_webp", "audit_zip"],
        extraFormats: ["avif"],
        fitMode: "keep",
      },
      {
        id: "preset-instagram",
        name: "📱 Instagram 4:5 (Kamera JPG + PNG)",
        usagePurpose: "social_ads",
        selectedStages: ["split", "camera_jpg", "audit_zip"],
        extraFormats: ["png"],
        fitMode: "cover",
      },
      {
        id: "preset-baski-arsiv",
        name: "🖨️ Baskı & Arşiv (PNG + TIFF + PDF)",
        usagePurpose: "print_archive",
        selectedStages: ["split", "audit_zip"],
        extraFormats: ["png", "tiff", "pdf"],
        fitMode: "keep",
      },
    ],
    activePresetId: "preset-tam-paket",
    recentHistory: [],
  };
  try {
    const raw = fs.readFileSync(getSettingsPath(), "utf8");
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...parsed,
      selectedStages:
        Array.isArray(parsed.selectedStages) && parsed.selectedStages.length > 0
          ? parsed.selectedStages
          : [...ALL_STAGES],
      extraFormats: Array.isArray(parsed.extraFormats) ? parsed.extraFormats : [],
      savedPresets:
        Array.isArray(parsed.savedPresets) && parsed.savedPresets.length > 0
          ? parsed.savedPresets
          : defaults.savedPresets,
      recentHistory: Array.isArray(parsed.recentHistory) ? parsed.recentHistory : [],
    };
  } catch (_) {
    return defaults;
  }
}

let settings = null;

function syncAutoStart(enabled) {
  if (process.platform === "win32" || process.platform === "darwin") {
    try {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        args: ["--minimized"],
      });
    } catch (_) {}
  } else if (process.platform === "linux") {
    try {
      const autostartDir = path.join(app.getPath("home"), ".config", "autostart");
      const desktopFile = path.join(autostartDir, "nakkas.desktop");
      if (enabled) {
        const bin = process.env.APPIMAGE || process.execPath;
        fs.mkdirSync(autostartDir, { recursive: true });
        fs.writeFileSync(
          desktopFile,
          [
            "[Desktop Entry]",
            "Type=Application",
            "Name=Nakkaş",
            "Comment=Nakkas Studio Photo Sanitizer & Converter",
            `Exec="${bin}" --minimized`,
            "Terminal=false",
            "X-GNOME-Autostart-enabled=true",
            "",
          ].join("\n"),
          "utf8"
        );
      } else if (fs.existsSync(desktopFile)) {
        fs.unlinkSync(desktopFile);
      }
    } catch (_) {}
  }
}

function saveSettings(patch) {
  const prevHotkey = settings.hotkey;
  settings = { ...settings, ...patch };
  fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
  fs.writeFileSync(getSettingsPath(), JSON.stringify(settings, null, 2), "utf8");

  if (patch.hotkey && patch.hotkey !== prevHotkey) {
    registerGlobalHotkey(settings.hotkey, prevHotkey);
  }
  if (typeof patch.autoStart === "boolean") {
    syncAutoStart(settings.autoStart);
  }
  refreshTrayMenu();
  broadcast("hh:settings", settings);
  return settings;
}

function broadcast(channel, payload) {
  for (const w of [hudWin, pillWin, guideWin]) {
    if (w && !w.isDestroyed()) {
      w.webContents.send(channel, payload);
    }
  }
}

function extractCliPaths(argv) {
  const startIdx = app.isPackaged ? 1 : 2;
  const out = [];
  for (const arg of argv.slice(startIdx)) {
    if (!arg || arg.startsWith("-")) continue;
    try {
      const resolved = path.resolve(arg);
      if (fs.existsSync(resolved)) {
        out.push(resolved);
      }
    } catch (_) {}
  }
  return out;
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, commandLine) => {
    const dropped = extractCliPaths(commandLine);
    if (dropped.length > 0) {
      startBatchJob({
        inputs: dropped,
        stages: settings.selectedStages,
        extraFormats: settings.extraFormats,
      });
    } else {
      showHud();
    }
  });
}

function getIconPath() {
  const winIco = path.resolve(__dirname, "..", "build", "icon.ico");
  const pngIcon = path.resolve(__dirname, "..", "assets", "icon.png");
  if (process.platform === "win32" && fs.existsSync(winIco)) return winIco;
  return pngIcon;
}

function createHudWindow() {
  hudWin = new BrowserWindow({
    width: 980,
    height: 760,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  hudWin.setAlwaysOnTop(true, "screen-saver");
  hudWin.loadFile(path.join(__dirname, "renderer", "hud.html"));

  // Windows: opening the native <select> popup or a dialog blurs the HUD for a moment.
  // Re-check after a short delay and skip while a dialog/select is open.
  hudWin.on("blur", () => {
    setTimeout(() => {
      if (!hudWin || hudWin.isDestroyed() || !hudWin.isVisible() || hudWin.isFocused()) return;
      if (hudWin._pickingDialog || Date.now() < (hudWin._selectOpenUntil || 0)) return;
      hudWin.hide();
    }, 140);
  });
}

function createPillWindow() {
  pillWin = new BrowserWindow({
    width: 424,
    height: 206,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  pillWin.setAlwaysOnTop(true, "pop-up-menu");
  pillWin.loadFile(path.join(__dirname, "renderer", "pill.html"));
}

function createGuideWindow() {
  if (guideWin && !guideWin.isDestroyed()) return guideWin;
  guideWin = new BrowserWindow({
    width: 920,
    height: 650,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    hasShadow: true,
    icon: getIconPath(),
    title: "Nakkaş — Adım Adım Kullanım Kılavuzu & Akıllı Kurulum",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  guideWin.loadFile(path.join(__dirname, "renderer", "guide.html"));
  guideWin.on("closed", () => {
    guideWin = null;
  });
  return guideWin;
}

function showGuide() {
  if (hudWin && !hudWin.isDestroyed() && hudWin.isVisible()) {
    hudWin.hide();
  }
  const win = createGuideWindow();
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width, height } = display.workArea;
  const [w, h] = win.getSize();
  win.setPosition(Math.round(x + (width - w) / 2), Math.round(y + (height - h) / 2));
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", () => {
      win.show();
      win.focus();
    });
  } else {
    win.show();
    win.focus();
  }
}

function positionHudOnActiveDisplay() {
  if (!hudWin || hudWin.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursor);
  const { x, y, width, height } = display.workArea;
  const [w, h] = hudWin.getSize();
  hudWin.setPosition(Math.round(x + (width - w) / 2), Math.round(y + (height - h) / 2));
}

function positionPillBottomRight() {
  if (!pillWin || pillWin.isDestroyed()) return;
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.workArea;
  const [w, h] = pillWin.getSize();
  pillWin.setPosition(Math.round(x + width - w - 16), Math.round(y + height - h - 14));
}

function showHud() {
  if (!hudWin || hudWin.isDestroyed()) createHudWindow();
  positionHudOnActiveDisplay();
  hudWin.show();
  hudWin.focus();
  hudWin.webContents.send("hh:hud-shown");
}

function toggleHud() {
  if (hudWin && !hudWin.isDestroyed() && hudWin.isVisible()) {
    hudWin.hide();
  } else {
    showHud();
  }
}

function showPillNonBlocking() {
  if (!pillWin || pillWin.isDestroyed()) createPillWindow();
  positionPillBottomRight();
  if (!pillWin.isVisible()) {
    pillWin.showInactive();
  }
}

function registerGlobalHotkey(accel, fallbackAccel) {
  globalShortcut.unregisterAll();
  let ok = false;
  try {
    ok = globalShortcut.register(accel, () => toggleHud());
  } catch (_) {
    ok = false;
  }
  if (!ok && fallbackAccel && fallbackAccel !== accel) {
    try {
      ok = globalShortcut.register(fallbackAccel, () => toggleHud());
      if (ok) settings.hotkey = fallbackAccel;
    } catch (_) {}
  }
  return ok;
}

function formatHotkeyHuman(accel) {
  const mod = process.platform === "darwin" ? "⌘" : "Ctrl";
  return String(accel || "CommandOrControl+Shift+H")
    .replace("CommandOrControl", mod)
    .replace(/\+/g, " + ");
}

function refreshTrayMenu() {
  if (!tray) return;
  const hk = formatHotkeyHuman(settings.hotkey);
  tray.setToolTip(`Nakkaş — Kısayol: ${hk}`);

  const presetItems = (settings.savedPresets || []).map((pr) => ({
    label: pr.name,
    type: "radio",
    checked: settings.activePresetId === pr.id,
    click: () => {
      saveSettings({
        activePresetId: pr.id,
        usagePurpose: pr.usagePurpose || "custom",
        selectedStages: pr.selectedStages || [...ALL_STAGES],
        extraFormats: pr.extraFormats || [],
        fitMode: pr.fitMode || "keep",
      });
    },
  }));

  const recentItems =
    (settings.recentHistory || []).length > 0
      ? settings.recentHistory.slice(0, 5).map((h) => ({
          label: `${h.title} (${h.totalImages} görsel)`,
          click: () => {
            if (h.outDir && fs.existsSync(h.outDir)) shell.openPath(h.outDir);
          },
        }))
      : [{ label: "Henüz kayıtlı işlem yok", enabled: false }];

  const updateMenuItems =
    updateState.status === "available" && updateState.info
      ? [
          {
            label: `⬆️ Güncelleme Geldi: v${updateState.latestVersion} — Şimdi Güncelle`,
            click: () => triggerInstallUpdate(),
          },
          { type: "separator" },
        ]
      : [];

  const menu = Menu.buildFromTemplate([
    ...updateMenuItems,
    {
      label: `Dilimli Çark Menüyü Aç (${hk})`,
      click: () => showHud(),
    },
    {
      label: "📖 Adım Adım Kullanım Kılavuzu & Akıllı Asistan",
      click: () => showGuide(),
    },
    { type: "separator" },
    {
      label: "Klasör Seç → Hafızadaki Ayarla Dönüştür",
      click: async () => {
        const picked = await pickInputsDialog("folder");
        if (picked.length > 0) {
          startBatchJob({
            inputs: picked,
            stages: settings.selectedStages,
            extraFormats: settings.extraFormats,
          });
        }
      },
    },
    {
      label: "Görsel / ZIP Seç → Hafızadaki Ayarla Dönüştür",
      click: async () => {
        const picked = await pickInputsDialog("files");
        if (picked.length > 0) {
          startBatchJob({
            inputs: picked,
            stages: settings.selectedStages,
            extraFormats: settings.extraFormats,
          });
        }
      },
    },
    {
      label: "Hafızadaki Profillerim",
      submenu: presetItems,
    },
    {
      label: "Son İşlemler Hafızası",
      submenu: recentItems,
    },
    { type: "separator" },
    {
      label: "Son Çıktı Klasörünü Aç",
      enabled: Boolean(settings.lastOutputDir && fs.existsSync(settings.lastOutputDir)),
      click: () => {
        if (settings.lastOutputDir) shell.openPath(settings.lastOutputDir);
      },
    },
    {
      label: "Sistem Açılışında Otomatik Başlat",
      type: "checkbox",
      checked: Boolean(settings.autoStart),
      click: (item) => saveSettings({ autoStart: item.checked }),
    },
    {
      label:
        updateState.status === "checking"
          ? "🔄 Güncellemeler Denetleniyor..."
          : `🔄 Güncellemeleri Denetle (v${app.getVersion()})`,
      enabled: updateState.status !== "checking" && updateState.status !== "downloading",
      click: () => performUpdateCheck(true),
    },
    { type: "separator" },
    {
      label: "Çıkış",
      click: () => {
        if (activeJob) activeJob.cancel();
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function setupTray() {
  const trayImgPath = path.resolve(__dirname, "..", "assets", "tray.png");
  const img = nativeImage.createFromPath(fs.existsSync(trayImgPath) ? trayImgPath : getIconPath());
  tray = new Tray(img.resize({ width: 20, height: 20 }));
  tray.on("click", () => toggleHud());
  refreshTrayMenu();
}

async function pickInputsDialog(kind) {
  if (hudWin && !hudWin.isDestroyed()) hudWin._pickingDialog = true;
  try {
    const properties =
      kind === "folder" ? ["openDirectory", "multiSelections"] : ["openFile", "multiSelections"];
    const filters =
      kind === "folder"
        ? undefined
        : [
            {
              name: "Tüm Görsel Formatları ve ZIP Arşivleri",
              extensions: [
                "png",
                "jpg",
                "jpeg",
                "jfif",
                "webp",
                "avif",
                "heic",
                "heif",
                "tif",
                "tiff",
                "bmp",
                "gif",
                "ico",
                "zip",
              ],
            },
          ];
    const parent = [hudWin, guideWin].find((w) => w && !w.isDestroyed() && w.isVisible());
    const res = await dialog.showOpenDialog(parent || undefined, {
      title:
        kind === "folder"
          ? "Dönüştürülecek Klasör(leri) Seç — Nakkaş"
          : "Dönüştürülecek Görsel veya Drive ZIP Seç — Nakkaş",
      properties,
      filters,
    });
    return res.canceled ? [] : res.filePaths;
  } finally {
    if (hudWin && !hudWin.isDestroyed()) hudWin._pickingDialog = false;
  }
}

function updateJobState(patch) {
  lastJobState = { ...(lastJobState || {}), ...patch };
  broadcast("hh:job-state", lastJobState);
}

function startBatchJob({ inputs, stages, extraFormats }) {
  if (!inputs || inputs.length === 0) return { ok: false, error: "Girdi seçilmedi." };
  if (activeJob) {
    // surface the running job instead of silently ignoring the click
    showPillNonBlocking();
    if (lastJobState) broadcast("hh:job-state", lastJobState);
    return { ok: false, error: "Şu anda devam eden bir toplu işlem var." };
  }

  if (hudWin && !hudWin.isDestroyed() && hudWin.isVisible()) {
    hudWin.hide();
  }

  const chosenExtras = Array.isArray(extraFormats) ? extraFormats : settings.extraFormats || [];
  let chosenStages = Array.isArray(stages) ? stages : settings.selectedStages || [];
  // every ring unticked and no extra format: nothing would be produced, run the full package instead
  if (chosenStages.length === 0 && chosenExtras.length === 0) chosenStages = [...ALL_STAGES];
  const isTamPaket = chosenStages.length >= 5;
  const isVerifyOnly =
    chosenStages.length === 1 && chosenStages[0] === "audit_zip" && chosenExtras.length === 0;

  try {
    fs.mkdirSync(settings.outputRoot, { recursive: true });
  } catch (err) {
    updateJobState({
      status: "error",
      modeTitle: "Çıktı Klasörü Oluşturulamadı",
      error: err.message,
      currentLabel: `${settings.outputRoot}: ${err.message}`.slice(0, 140),
    });
    return { ok: false, error: err.message };
  }

  lastJobState = {
    status: "running",
    modeTitle: isVerifyOnly
      ? "AI İzi & GPS Denetleniyor"
      : isTamPaket
        ? "Tam Paket Toplu İşleniyor"
        : "Akıllı Profil Dönüştürülüyor",
    percent: 4,
    currentLabel: path.basename(inputs[0]),
    aiRemoved: 0,
    totalImages: 0,
    stageIndex: 0,
    stageTotal: Math.max(1, chosenStages.length + chosenExtras.length),
    stages: [],
    completedStages: [],
    activeStageId: "",
    outDir: "",
    zipPath: "",
    reportPath: "",
    error: "",
  };

  showPillNonBlocking();
  setTimeout(() => broadcast("hh:job-state", lastJobState), 60);

  let stageItemsTotal = 1;
  let stageItemsDone = 0;
  let gotBatchDone = false;

  const job = runPhotoJob({
    app,
    inputs,
    stages: chosenStages,
    extraFormats: chosenExtras,
    outputRoot: settings.outputRoot,
    fitMode: settings.fitMode,
    upscale: settings.upscale,
    srDir: srDir(),
    onEvent: (ev) => {
      // a cancelled job still flushing stdout must not overwrite the next job's pill
      if (job.cancelled || activeJob !== job) return;
      if (ev.event === "batch_start") {
        updateJobState({
          outDir: ev.out_dir || "",
          stages: ev.stages || [],
          stageTotal: (ev.stages || []).length || 1,
          activeStageId: ev.stages && ev.stages[0] ? ev.stages[0].id : "",
          percent: 6,
        });
      } else if (ev.event === "stage_start") {
        stageItemsDone = 0;
        const basePct = Math.round(((ev.stage_index || 0) / Math.max(1, ev.stage_total || 1)) * 92);
        updateJobState({
          activeStageId: ev.stage_id,
          stageIndex: ev.stage_index || 0,
          stageTotal: ev.stage_total || 1,
          currentLabel: ev.title || ev.stage_id,
          percent: Math.max(8, basePct),
        });
      } else if (ev.event === "stage_items") {
        stageItemsTotal = Math.max(1, ev.total || 1);
      } else if (ev.event === "item_done") {
        stageItemsDone = ev.done || stageItemsDone + 1;
        const sTotal = Math.max(1, (lastJobState && lastJobState.stageTotal) || 1);
        const sIdx = (lastJobState && lastJobState.stageIndex) || 0;
        const fracStage = Math.min(1, stageItemsDone / Math.max(1, ev.total || stageItemsTotal));
        const pct = Math.min(96, Math.max(8, Math.round(((sIdx + fracStage) / sTotal) * 94)));
        updateJobState({
          percent: pct,
          currentLabel: `${ev.label || ""} (${stageItemsDone}/${ev.total || stageItemsTotal})`,
          aiRemoved: Math.max(lastJobState.aiRemoved || 0, ev.ai_removed || 0),
          totalImages: ev.output_images || lastJobState.totalImages || 0,
        });
      } else if (ev.event === "stage_done") {
        const doneList = [...new Set([...(lastJobState.completedStages || []), ev.stage_id])];
        updateJobState({
          completedStages: doneList,
          aiRemoved: Math.max(lastJobState.aiRemoved || 0, ev.ai_removed || 0),
        });
      } else if (ev.event === "batch_done") {
        gotBatchDone = true;
        const outDir = ev.out_dir || job.outDir;
        const newHist = [
          {
            id: `job-${Date.now()}`,
            title: path.basename(inputs[0]),
            date: new Date().toLocaleString("tr-TR"),
            totalImages: ev.total_images || 0,
            outDir,
            zipPath: ev.zip_path || "",
          },
          ...(settings.recentHistory || []),
        ].slice(0, 10);
        saveSettings({ lastOutputDir: outDir, recentHistory: newHist });

        const verifyClean = ev.mode === "verify" ? ev.dirty_images === 0 : true;
        const skipped = ev.skipped || 0; // unreadable/corrupt sources: tell the user instead of a silent "done"
        updateJobState({
          status: verifyClean && !skipped ? "done" : "warning",
          modeTitle:
            ev.mode === "verify"
              ? verifyClean
                ? `Denetim Temiz (${ev.total_images} Görsel · 0 AI İzi)`
                : `Dikkat: ${ev.dirty_images}/${ev.total_images} Görselde İz Bulundu`
              : "Dönüşüm Hazır · 0 AI İzi · 0 GPS",
          percent: 100,
          outDir,
          zipPath: ev.zip_path || "",
          reportPath: ev.report_path || "",
          totalImages: ev.total_images || lastJobState.totalImages || 0,
          aiRemoved:
            ev.mode === "verify"
              ? ev.ai_found || 0
              : Math.max(lastJobState.aiRemoved || 0, ev.ai_removed || 0),
          completedStages: (lastJobState.stages || []).map((s) => s.id),
          activeStageId: "",
          currentLabel:
            ev.mode === "verify"
              ? `Temiz: ${ev.clean_images}/${ev.total_images} · AI İzi: ${ev.ai_found} · GPS: ${ev.gps_found}`
              : `${ev.total_images} çıktı üretildi · ${ev.ai_removed || 0} AI/C2PA izi silindi` +
                (skipped ? ` · ${skipped} bozuk/okunamayan dosya atlandı (rapora bakın)` : ""),
        });

        if (Notification.isSupported()) {
          new Notification({
            title: "Nakkaş — İşlem Tamamlandı",
            body:
              ev.mode === "verify"
                ? `${ev.total_images} görsel denetlendi (Temiz: ${ev.clean_images}).`
                : `${ev.total_images} görsel sıfır AI iziyle hazırlandı.`,
            icon: getIconPath(),
          }).show();
        }
      }
    },
  });

  activeJob = job;
  job.promise
    .then((res) => {
      // verify exits non-zero without batch_done when nothing was auditable: never leave the pill spinning
      if (!gotBatchDone && activeJob === job) {
        updateJobState({
          status: "error",
          modeTitle: "Denetlenecek Görsel Bulunamadı",
          error: res.message,
          percent: 100,
          currentLabel: (res.message || "Seçilen konumda desteklenen görsel yok.").slice(0, 140),
        });
      }
    })
    .catch((err) => {
      if ((err && err.cancelled) || activeJob !== job) return; // cancel handler already showed "İptal Edildi"
      updateJobState({
        status: "error",
        modeTitle: "İşlem Sırasında Hata Oluştu",
        error: err.message || String(err),
        currentLabel: (err.message || String(err)).slice(0, 140),
      });
    })
    .finally(() => {
      // a cancelled job finishing late must not clear the reference to the job started after it
      if (activeJob === job) activeJob = null;
    });

  return { ok: true };
}

// IPC Handlers
ipcMain.handle("hh:get-settings", () => settings);
ipcMain.handle("hh:save-settings", (_e, patch) => saveSettings(patch || {}));
ipcMain.handle("hh:save-preset", (_e, preset) => {
  const cleanName = String((preset && preset.name) || "Özel Profilim").trim().slice(0, 44);
  const id = (preset && preset.id) || `preset-${Date.now()}`;
  const entry = {
    id,
    name: cleanName,
    usagePurpose: preset.usagePurpose || settings.usagePurpose || "custom",
    selectedStages: preset.selectedStages || settings.selectedStages,
    extraFormats: preset.extraFormats || settings.extraFormats || [],
    fitMode: preset.fitMode || settings.fitMode || "keep",
  };
  const nextList = [...(settings.savedPresets || []).filter((p) => p.id !== id), entry];
  return saveSettings({ savedPresets: nextList, activePresetId: id });
});
ipcMain.handle("hh:delete-preset", (_e, presetId) => {
  const remaining = (settings.savedPresets || []).filter((p) => p.id !== presetId);
  return saveSettings({
    savedPresets: remaining,
    activePresetId: remaining[0] ? remaining[0].id : "",
  });
});
ipcMain.handle("hh:pick-inputs", (_e, kind) => pickInputsDialog(kind));
ipcMain.handle("hh:pick-output-root", async () => {
  const activeWin = guideWin && !guideWin.isDestroyed() && guideWin.isVisible() ? guideWin : hudWin;
  if (hudWin && !hudWin.isDestroyed()) hudWin._pickingDialog = true;
  try {
    const res = await dialog.showOpenDialog(activeWin || undefined, {
      title: "Çıktı Klasörünü Seç — Nakkaş",
      defaultPath: settings.outputRoot,
      properties: ["openDirectory", "createDirectory"],
    });
    if (!res.canceled && res.filePaths[0]) {
      return saveSettings({ outputRoot: res.filePaths[0] });
    }
    return settings;
  } finally {
    if (hudWin && !hudWin.isDestroyed()) hudWin._pickingDialog = false;
  }
});
ipcMain.handle("hh:start-job", (_e, payload) => startBatchJob(payload || {}));
ipcMain.handle("hh:cancel-job", () => {
  if (activeJob) {
    activeJob.cancel();
    activeJob = null;
    updateJobState({
      status: "error",
      modeTitle: "İşlem İptal Edildi",
      currentLabel: "Kullanıcı tarafından durduruldu.",
    });
  }
  return { ok: true };
});
// Renderers may only open job outputs: paths inside the output root or the current job's results.
function isAllowedOutputPath(p) {
  if (typeof p !== "string" || !p || !path.isAbsolute(p)) return false;
  const target = path.resolve(p);
  const st = lastJobState || {};
  if ([st.outDir, st.zipPath, st.reportPath].some((x) => x && path.resolve(x) === target)) return true;
  const rel = path.relative(path.resolve(settings.outputRoot || ""), target);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}
ipcMain.handle("hh:open-path", (_e, p) => (isAllowedOutputPath(p) ? shell.openPath(p) : "Yol izin verilen çıktı klasörünün dışında."));
ipcMain.handle("hh:reveal-path", (_e, p) => {
  if (!isAllowedOutputPath(p)) return false;
  shell.showItemInFolder(p);
  return true;
});
ipcMain.on("hh:hud-select-open", (_e, open) => {
  // auto-expires so a missed "closed" message can never pin the HUD open
  if (hudWin && !hudWin.isDestroyed()) hudWin._selectOpenUntil = open ? Date.now() + 10000 : 0;
});
ipcMain.on("hh:hide-hud", () => {
  if (hudWin && !hudWin.isDestroyed()) hudWin.hide();
});
ipcMain.on("hh:open-hud", () => showHud());
ipcMain.on("hh:open-guide", () => showGuide());
ipcMain.on("hh:close-guide", (_e, openWheelAfter) => {
  saveSettings({ firstRunCompleted: true });
  if (guideWin && !guideWin.isDestroyed()) {
    guideWin.close();
  }
  if (openWheelAfter) {
    showHud();
  }
});
function broadcastUpdateState(patch) {
  updateState = { ...updateState, ...patch };
  for (const w of [hudWin, guideWin]) {
    if (w && !w.isDestroyed()) {
      w.webContents.send("hh:update-state", updateState);
    }
  }
  refreshTrayMenu();
}

async function performUpdateCheck(manual = false) {
  if (updateState.status === "downloading" || updateState.status === "installing") {
    return updateState;
  }
  broadcastUpdateState({ status: "checking", message: "Güncellemeler denetleniyor..." });
  try {
    const info = await checkForUpdates(app.getVersion());
    if (info.hasUpdate) {
      broadcastUpdateState({
        status: "available",
        latestVersion: info.latestVersion,
        percent: 0,
        message: `Yeni sürüm hazır: v${info.latestVersion}`,
        info,
      });
      if (Notification.isSupported() && (manual || updateNotifiedVersion !== info.latestVersion)) {
        updateNotifiedVersion = info.latestVersion;
        const n = new Notification({
          title: `Nakkaş v${info.latestVersion} Güncellemesi Geldi!`,
          body: "Tek tıkla indirip otomatik güncellemek için tıklayın.",
        });
        n.on("click", () => showHud());
        n.show();
      }
    } else {
      broadcastUpdateState({
        status: "up-to-date",
        latestVersion: info.latestVersion,
        message: `Güncel sürüm kullanılıyor (v${app.getVersion()})`,
        info,
      });
      if (manual && Notification.isSupported()) {
        new Notification({
          title: "Nakkaş Güncel",
          body: `En son sürümü (v${app.getVersion()}) kullanıyorsunuz.`,
        }).show();
      }
    }
  } catch (err) {
    broadcastUpdateState({
      status: manual ? "error" : "idle",
      message: err && err.message ? err.message : "Güncelleme denetlenemedi.",
    });
  }
  return updateState;
}

async function triggerInstallUpdate() {
  if (!updateState.info || !updateState.info.hasUpdate) {
    await performUpdateCheck(true);
    if (!updateState.info || !updateState.info.hasUpdate) return updateState;
  }
  if (!updateState.info.asset) {
    if (updateState.info.releaseUrl) shell.openExternal(updateState.info.releaseUrl);
    return updateState;
  }
  broadcastUpdateState({
    status: "downloading",
    percent: 1,
    message: `v${updateState.latestVersion} indiriliyor...`,
  });
  try {
    const pkg = await downloadUpdatePackage(updateState.info, (pct) => {
      broadcastUpdateState({
        status: "downloading",
        percent: pct,
        message: `İndiriliyor... %${pct}`,
      });
    });
    broadcastUpdateState({
      status: "installing",
      percent: 100,
      message: pkg.verified
        ? "SHA-256 doğrulandı · Güncelleme kuruluyor..."
        : "Güncelleme kuruluyor...",
    });
    applyDownloadedUpdate(pkg.filePath, { app, shell });
  } catch (err) {
    broadcastUpdateState({
      status: "error",
      message: err && err.message ? err.message : "Güncelleme indirilemedi.",
    });
  }
  return updateState;
}

const srDir = () => path.join(app.getPath("userData"), "sr");
let srProgress = null; // live download state, survives HUD reopen

function broadcastSr(patch) {
  srProgress = patch;
  broadcast("hh:sr-progress", { ...getSrState(srDir()), ...patch });
}

async function triggerInstallSr() {
  if (srProgress && srProgress.status === "downloading") return { ...getSrState(srDir()), ...srProgress };
  broadcastSr({ status: "downloading", percent: 0 });
  try {
    const st = await installSrEngine({ srDir: srDir(), onProgress: (percent) => broadcastSr({ status: "downloading", percent }) });
    srProgress = null;
    broadcast("hh:sr-progress", st);
    return st;
  } catch (err) {
    // offline or blocked: the CPU fallback keeps working, just report it
    const st = { ...getSrState(srDir()), error: err && err.message ? err.message : "AI motoru indirilemedi." };
    srProgress = null;
    broadcast("hh:sr-progress", st);
    return st;
  }
}

ipcMain.handle("hh:get-sr-state", () => ({ ...getSrState(srDir()), ...(srProgress || {}) }));
ipcMain.handle("hh:install-sr", () => triggerInstallSr());
ipcMain.handle("hh:get-update-state", () => updateState);
ipcMain.handle("hh:check-updates", (_e, manual) => performUpdateCheck(Boolean(manual)));
ipcMain.handle("hh:install-update", () => triggerInstallUpdate());

ipcMain.on("hh:hide-pill", () => {
  if (!activeJob && pillWin && !pillWin.isDestroyed()) {
    pillWin.hide();
  }
});

// Renderers only ever show local files: block navigation and new windows from any page content.
app.on("web-contents-created", (_e, wc) => {
  wc.on("will-navigate", (ev) => ev.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
});

app.whenReady().then(() => {
  if (process.platform === "win32") {
    app.setAppUserModelId("io.github.jigerdev.nakkas");
  }
  settings = loadSettings();
  createHudWindow();
  createPillWindow();
  setupTray();
  registerGlobalHotkey(settings.hotkey, "CommandOrControl+Shift+H");

  // Non-blocking auto-update check 4s after launch + every 6 hours
  setTimeout(() => performUpdateCheck(false), 4000).unref();
  setInterval(() => performUpdateCheck(false), 6 * 60 * 60 * 1000).unref();

  const startupDropped = [...macPendingOpenFiles, ...extractCliPaths(process.argv)];
  macPendingOpenFiles = [];
  const startMinimized = process.argv.includes("--minimized");
  const forceGuide = process.argv.includes("--guide");

  app.on("activate", () => {
    showHud();
  });

  if (startupDropped.length > 0) {
    hudWin.webContents.once("did-finish-load", () => {
      startBatchJob({
        inputs: startupDropped,
        stages: settings.selectedStages,
        extraFormats: settings.extraFormats,
      });
    });
  } else if (forceGuide || !settings.firstRunCompleted) {
    // Automatically open the Step-by-Step Interactive Visual Guide & Smart Advisor right after installation!
    showGuide();
  } else if (!startMinimized) {
    hudWin.webContents.once("did-finish-load", () => {
      showHud();
    });
  }
});

app.on("window-all-closed", (e) => {
  e.preventDefault();
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});
