"use strict";

const STAGE_SHORT_NAMES = {
  "01-cms-webp": "CMS WebP",
  "02-kamera-jpg": "Kamera JPG",
  "03-birlesik-jpg": "Birleşik & ZIP",
  verify: "AI & GPS Denetimi",
};

function getShortStageName(id) {
  if (STAGE_SHORT_NAMES[id]) return STAGE_SHORT_NAMES[id];
  const m = String(id).match(/format-([a-z0-9]+)/i);
  if (m) return m[1].toUpperCase();
  return id;
}

const CIRCUMFERENCE = 2 * Math.PI * 21; // 131.95
const pillCard = document.getElementById("pillCard");
const ringFill = document.getElementById("ringFill");
const ringLabel = document.getElementById("ringLabel");
const pillTitle = document.getElementById("pillTitle");
const pillSub = document.getElementById("pillSub");
const stageChips = document.getElementById("stageChips");
const runningActions = document.getElementById("runningActions");
const doneActions = document.getElementById("doneActions");
const openFolderBtn = document.getElementById("openFolderBtn");
const openZipBtn = document.getElementById("openZipBtn");
const openReportBtn = document.getElementById("openReportBtn");

let currentJob = null;

function setRingPercent(pct, status) {
  const clamped = Math.max(0, Math.min(100, pct || 0));
  const offset = CIRCUMFERENCE * (1 - clamped / 100);
  ringFill.style.strokeDashoffset = `${offset}`;
  if (status === "done") {
    ringLabel.textContent = "✓";
  } else if (status === "error" || status === "warning") {
    ringLabel.textContent = "!";
  } else {
    ringLabel.textContent = `${clamped}%`;
  }
}

function renderJob(job) {
  currentJob = job;
  const isDone = job.status === "done" || job.status === "warning";
  const isErr = job.status === "error";

  pillCard.classList.toggle("done", job.status === "done");
  pillCard.classList.toggle("error", isErr || job.status === "warning");

  setRingPercent(isErr ? 100 : job.percent, job.status);
  pillTitle.textContent = job.modeTitle || "İşleniyor…";
  pillSub.textContent = job.currentLabel || "";

  stageChips.innerHTML = "";
  const stages = Array.isArray(job.stages) ? job.stages : [];
  const completed = new Set(job.completedStages || []);

  for (const st of stages) {
    const chip = document.createElement("span");
    const shortName = getShortStageName(st.id);
    const done = completed.has(st.id) || job.status === "done";
    const active = !done && job.activeStageId === st.id && job.status === "running";
    chip.className = `stage-chip${done ? " done" : active ? " active" : ""}`;
    chip.textContent = `${done ? "✓" : active ? "●" : "○"} ${shortName}`;
    stageChips.appendChild(chip);
  }

  runningActions.classList.toggle("hidden", isDone || isErr);
  doneActions.classList.toggle("hidden", !(isDone || isErr));

  openFolderBtn.classList.toggle("hidden", !job.outDir);
  openZipBtn.classList.toggle("hidden", !job.zipPath);
  openReportBtn.classList.toggle("hidden", !job.reportPath);
}

openFolderBtn.addEventListener("click", () => {
  if (currentJob && currentJob.outDir) {
    window.hhStudio.openPath(currentJob.outDir);
  }
});

openZipBtn.addEventListener("click", () => {
  if (currentJob && currentJob.zipPath) {
    window.hhStudio.revealInFolder(currentJob.zipPath);
  }
});

openReportBtn.addEventListener("click", () => {
  if (currentJob && currentJob.reportPath) {
    window.hhStudio.openPath(currentJob.reportPath);
  }
});

document.getElementById("openHudFromPillBtn").addEventListener("click", () => {
  window.hhStudio.openHud();
});

document.getElementById("cancelJobBtn").addEventListener("click", () => {
  window.hhStudio.cancelJob();
});

document.getElementById("dismissBtn").addEventListener("click", () => {
  if (currentJob && currentJob.status === "running") {
    return;
  }
  window.hhStudio.hidePill();
});

window.hhStudio.onJobState((job) => {
  if (job) renderJob(job);
});

window.hhStudio.onSettingsUpdated((s) => {
  if (!s) return;
  document.body.classList.toggle("theme-light", s.theme === "light");
  document.body.classList.toggle("theme-dark", s.theme !== "light");
});

(async () => {
  const s = await window.hhStudio.getSettings();
  if (s) {
    document.body.classList.toggle("theme-light", s.theme === "light");
    document.body.classList.toggle("theme-dark", s.theme !== "light");
  }
})();
