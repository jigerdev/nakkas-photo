"use strict";

const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("hhStudio", {
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch (_) {
      return file && file.path ? file.path : "";
    }
  },
  getSettings: () => ipcRenderer.invoke("hh:get-settings"),
  saveSettings: (patch) => ipcRenderer.invoke("hh:save-settings", patch),
  savePreset: (preset) => ipcRenderer.invoke("hh:save-preset", preset),
  deletePreset: (presetId) => ipcRenderer.invoke("hh:delete-preset", presetId),
  pickInputs: (kind) => ipcRenderer.invoke("hh:pick-inputs", kind),
  pickOutputRoot: () => ipcRenderer.invoke("hh:pick-output-root"),
  startJob: (payload) => ipcRenderer.invoke("hh:start-job", payload),
  cancelJob: () => ipcRenderer.invoke("hh:cancel-job"),
  hideHud: () => ipcRenderer.send("hh:hide-hud"),
  setHudSelectOpen: (open) => ipcRenderer.send("hh:hud-select-open", Boolean(open)),
  hidePill: () => ipcRenderer.send("hh:hide-pill"),
  openHud: () => ipcRenderer.send("hh:open-hud"),
  openGuide: () => ipcRenderer.send("hh:open-guide"),
  closeGuide: (openWheelAfter) => ipcRenderer.send("hh:close-guide", Boolean(openWheelAfter)),
  openPath: (targetPath) => ipcRenderer.invoke("hh:open-path", targetPath),
  revealInFolder: (targetPath) => ipcRenderer.invoke("hh:reveal-path", targetPath),
  getUpdateState: () => ipcRenderer.invoke("hh:get-update-state"),
  checkForUpdates: (manual) => ipcRenderer.invoke("hh:check-updates", Boolean(manual)),
  installUpdate: () => ipcRenderer.invoke("hh:install-update"),
  getSrState: () => ipcRenderer.invoke("hh:get-sr-state"),
  installSrEngine: () => ipcRenderer.invoke("hh:install-sr"),
  onSrProgress: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("hh:sr-progress", fn);
    return () => ipcRenderer.removeListener("hh:sr-progress", fn);
  },
  onUpdateState: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("hh:update-state", fn);
    return () => ipcRenderer.removeListener("hh:update-state", fn);
  },
  onSettingsUpdated: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("hh:settings", fn);
    return () => ipcRenderer.removeListener("hh:settings", fn);
  },
  onJobState: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("hh:job-state", fn);
    return () => ipcRenderer.removeListener("hh:job-state", fn);
  },
  onHudShown: (cb) => {
    const fn = () => cb();
    ipcRenderer.on("hh:hud-shown", fn);
    return () => ipcRenderer.removeListener("hh:hud-shown", fn);
  },
});
