"use strict";

const ALL_STAGE_IDS = ["split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"];
const ALL_EXTRA_FORMATS = ["png", "avif", "tiff", "bmp", "ico", "gif", "pdf"];
const ALL_9_FORMATS = ["webp", "jpg", "png", "avif", "tiff", "bmp", "ico", "gif", "pdf"];

// Smart Usage Recommendations ("Nerede Kullanacaksın?")
const USAGE_RECOMMENDATIONS = {
  all_suite: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Öneri:</b> Web (WebP) + Sosyal Medya (Kamera JPG) + Sunum aynı anda üretilir ve hafızada tutulur.",
    stages: ["split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"],
    extraFormats: [],
    fitMode: "keep",
  },
  web_cms: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Web & SEO Önerisi:</b> WebP + yeni nesil AVIF seçildi; sayfa açılış hızını 3× artırır (≤780 KB, 0 AI).",
    stages: ["split", "cms_webp", "audit_zip"],
    extraFormats: ["avif"],
    fitMode: "keep",
  },
  social_ads: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Sosyal Medya Önerisi:</b> 4:5 dikey (1200×1500) gerçek iPhone/Canon EXIF'li JPG + kayıpsız PNG seçildi.",
    stages: ["split", "camera_jpg", "audit_zip"],
    extraFormats: ["png"],
    fitMode: "cover",
  },
  whatsapp_consult: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Hasta Sunum Önerisi:</b> Hem yan yana birleşik karşılaştırma JPG hem ayrı JPG + temiz PDF üretilir.",
    stages: ["split", "camera_jpg", "combined_jpg", "audit_zip"],
    extraFormats: ["pdf"],
    fitMode: "keep",
  },
  print_archive: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Baskı & Arşiv Önerisi:</b> Sıfır sıkıştırma kaybı için kayıpsız PNG + TIFF + PDF birlikte seçildi.",
    stages: ["split", "audit_zip"],
    extraFormats: ["png", "tiff", "pdf"],
    fitMode: "keep",
  },
  all_formats_9: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Evrensel Paket:</b> WEBP, JPG, PNG, AVIF, TIFF, BMP, ICO, GIF ve PDF — 9 formatın tamamı üretilir!",
    stages: ["split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"],
    extraFormats: [...ALL_EXTRA_FORMATS],
    fitMode: "keep",
  },
  custom: {
    tip: hhIcon("bulb", "tip-ico") + " <b>Özel Hafıza:</b> Seçtiğin formatlar ve halkalar otomatik olarak hafızada saklanır.",
  },
};

const ICONS = Object.fromEntries(
  ["all", "split", "webp", "camera", "combined", "audit", "formats"].map((k) => [k, hhIcon(`w-${k}`, `ico-${k}`)])
);

// Glass medallion: multi-stop gradient + colored halo (shared by wheel badges, hub and inspector).
function medallionCss(c) {
  return `radial-gradient(120% 70% at 50% 0%, rgba(255,255,255,.55), rgba(255,255,255,0) 55%), linear-gradient(165deg, color-mix(in srgb, ${c} 62%, #fff) 0%, ${c} 52%, color-mix(in srgb, ${c} 68%, #000) 100%)`;
}
function medallionShadow(c) {
  return `0 6px 18px color-mix(in srgb, ${c} 55%, transparent), inset 0 1px 0 rgba(255,255,255,.55), inset 0 -2px 4px rgba(0,0,0,.22)`;
}

const SECTORS = [
  {
    id: "all",
    shortLabel: "Tam Paket",
    title: "Tam Paket",
    sub: "Seçili kullanım amacı + ekstra formatlar",
    color: "#B8F335",
    fg: "#141A05",
    icon: ICONS.all,
    isMasterAll: true,
  },
  {
    id: "split",
    shortLabel: "Ayır",
    title: "Yan Yana Ayır",
    sub: "Sol=Before / Sağ=After + orta çizgi tıraşı",
    color: "#1B56FF",
    fg: "#FFFFFF",
    icon: ICONS.split,
    stageId: "split",
    soloStages: ["split"],
  },
  {
    id: "cms_webp",
    shortLabel: "WebP",
    title: "CMS WebP Paketi",
    sub: "≤780 KB WebP + Kurumsal EXIF",
    color: "#F03226",
    fg: "#FFFFFF",
    icon: ICONS.webp,
    stageId: "cms_webp",
    soloStages: ["split", "cms_webp"],
  },
  {
    id: "camera_jpg",
    shortLabel: "Kamera",
    title: "Kamera + JPG Paketi",
    sub: "Eşleşmiş Canon/iPhone + 6–12 ay tarih",
    color: "#0E8A68",
    fg: "#FFFFFF",
    icon: ICONS.camera,
    stageId: "camera_jpg",
    soloStages: ["split", "camera_jpg"],
  },
  {
    id: "combined_jpg",
    shortLabel: "Birleşik",
    title: "Birleşik / Tekil Koru",
    sub: "Bölmeden temizlenmiş sunum & arşiv JPG",
    color: "#08B6F6",
    fg: "#071924",
    icon: ICONS.combined,
    stageId: "combined_jpg",
    soloStages: ["combined_jpg"],
  },
  {
    id: "audit_zip",
    shortLabel: "Denetle",
    title: "AI & GPS Denetle",
    sub: "0 AI · 0 GPS ikili konteyner doğrulaması",
    color: "#636B78",
    fg: "#FFFFFF",
    icon: ICONS.audit,
    stageId: "audit_zip",
    soloStages: ["audit_zip"],
  },
  {
    id: "all_9_formats",
    shortLabel: "9 Format",
    title: "Tüm 9 Formata Dönüştür",
    sub: "WEBP · JPG · PNG · AVIF · TIFF · BMP · ICO · GIF · PDF",
    color: "#00E1FF",
    fg: "#051B22",
    icon: ICONS.formats,
    isAllFormats: true,
  },
];

let state = {
  hotkey: "CommandOrControl+Shift+H",
  usagePurpose: "all_suite",
  selectedStages: [...ALL_STAGE_IDS],
  extraFormats: [],
  fitMode: "keep",
  upscale: "off",
  autoStart: false,
  outputRoot: "",
  savedPresets: [],
  activePresetId: "",
  activeIndex: 0,
  dragIndex: -1,
  recordingHotkey: false,
};

const inspectorPanel = document.getElementById("inspectorPanel");
const wheelSvg = document.getElementById("wheelSvg");
const leaderLine = document.getElementById("leaderLine");
const centerHub = document.getElementById("centerHub");
const hubBadge = document.getElementById("hubBadge");
const hubTitle = document.getElementById("hubTitle");
const hubSub = document.getElementById("hubSub");
const inspTitle = document.getElementById("inspTitle");
const inspIconBadge = document.getElementById("inspIconBadge");
const hotkeyLabel = document.getElementById("hotkeyLabel");
const fitLabel = document.getElementById("fitLabel");
const outputRootLabel = document.getElementById("outputRootLabel");
const formatsGrid = document.getElementById("formatsGrid");
const purposeSelect = document.getElementById("purposeSelect");
const summaryChip = document.getElementById("summaryChip");
const advToggleBtn = document.getElementById("advToggleBtn");
const advDrawer = document.getElementById("advDrawer");
const savePresetBox = document.getElementById("savePresetBox");
const presetNameInput = document.getElementById("presetNameInput");
const recordHotkeyBtn = document.getElementById("recordHotkeyBtn");
const autoStartToggle = document.getElementById("autoStartToggle");
const srSegBtns = document.querySelectorAll("#srSeg [data-up]");
const srStatusEl = document.getElementById("srStatus");
const srProgressWrap = document.getElementById("srProgressWrap");
const srProgressBar = document.getElementById("srProgressBar");

const CX = 300;
const CY = 300;
const R_INNER = 123;
const R_OUTER = 236;
const SECTOR_SPAN = 360 / SECTORS.length;
const GAP_DEG = 1.9;
const START_CENTER_DEG = -142;

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function polar(cx, cy, r, deg) {
  const rad = degToRad(deg);
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/**
 * Rounded-fillet annular sector path: eliminates harsh spiky 90° corners on all 4 vertices.
 */
function roundedAnnularSectorPath(cx, cy, rIn, rOut, startDeg, endDeg, cornerPx = 11) {
  const s = startDeg + GAP_DEG / 2;
  const e = endDeg - GAP_DEG / 2;
  const dOut = Math.min((e - s) * 0.28, (cornerPx / rOut) * (180 / Math.PI));
  const dIn = Math.min((e - s) * 0.28, (cornerPx / rIn) * (180 / Math.PI));
  const rPad = Math.min(cornerPx, (rOut - rIn) * 0.28);

  // Outer-start corner: radial wall -> outer arc
  const osRad = polar(cx, cy, rOut - rPad, s);
  const osCtrl = polar(cx, cy, rOut, s);
  const osArc = polar(cx, cy, rOut, s + dOut);

  // Outer-end corner: outer arc -> radial wall
  const oeArc = polar(cx, cy, rOut, e - dOut);
  const oeCtrl = polar(cx, cy, rOut, e);
  const oeRad = polar(cx, cy, rOut - rPad, e);

  // Inner-end corner: radial wall -> inner arc
  const ieRad = polar(cx, cy, rIn + rPad, e);
  const ieCtrl = polar(cx, cy, rIn, e);
  const ieArc = polar(cx, cy, rIn, e - dIn);

  // Inner-start corner: inner arc -> radial wall
  const isArc = polar(cx, cy, rIn, s + dIn);
  const isCtrl = polar(cx, cy, rIn, s);
  const isRad = polar(cx, cy, rIn + rPad, s);

  const largeOut = e - s - 2 * dOut > 180 ? 1 : 0;
  const largeIn = e - s - 2 * dIn > 180 ? 1 : 0;

  return [
    `M ${osRad.x.toFixed(2)} ${osRad.y.toFixed(2)}`,
    `Q ${osCtrl.x.toFixed(2)} ${osCtrl.y.toFixed(2)} ${osArc.x.toFixed(2)} ${osArc.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${largeOut} 1 ${oeArc.x.toFixed(2)} ${oeArc.y.toFixed(2)}`,
    `Q ${oeCtrl.x.toFixed(2)} ${oeCtrl.y.toFixed(2)} ${oeRad.x.toFixed(2)} ${oeRad.y.toFixed(2)}`,
    `L ${ieRad.x.toFixed(2)} ${ieRad.y.toFixed(2)}`,
    `Q ${ieCtrl.x.toFixed(2)} ${ieCtrl.y.toFixed(2)} ${ieArc.x.toFixed(2)} ${ieArc.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${largeIn} 0 ${isArc.x.toFixed(2)} ${isArc.y.toFixed(2)}`,
    `Q ${isCtrl.x.toFixed(2)} ${isCtrl.y.toFixed(2)} ${isRad.x.toFixed(2)} ${isRad.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent || "");
const IS_WIN = /Win/i.test(navigator.platform || navigator.userAgent || "");

function formatAccel(accel) {
  return String(accel || "CommandOrControl+Shift+H").replace(
    "CommandOrControl",
    IS_MAC ? "⌘" : "Ctrl"
  );
}

function extractDroppedPaths(dataTransfer) {
  if (!dataTransfer || !dataTransfer.files) return [];
  const paths = [];
  for (const file of Array.from(dataTransfer.files)) {
    const p = window.hhStudio.getPathForFile(file);
    if (p) paths.push(p);
  }
  return paths;
}

function jobConfigForSector(sec) {
  if (sec.isAllFormats) {
    return {
      stages: [...ALL_STAGE_IDS],
      extraFormats: [...ALL_EXTRA_FORMATS],
    };
  }
  if (sec.isMasterAll) {
    return {
      stages: state.selectedStages.length > 0 ? state.selectedStages : [...ALL_STAGE_IDS],
      extraFormats: state.extraFormats || [],
    };
  }
  return {
    stages: sec.soloStages || [...ALL_STAGE_IDS],
    extraFormats: [],
  };
}

async function triggerSectorAction(sec, droppedPaths) {
  const cfg = jobConfigForSector(sec);
  if (droppedPaths && droppedPaths.length > 0) {
    await window.hhStudio.startJob({ inputs: droppedPaths, ...cfg });
    return;
  }
  const picked = await window.hhStudio.pickInputs("folder");
  if (picked && picked.length > 0) {
    await window.hhStudio.startJob({ inputs: picked, ...cfg });
  }
}

async function toggleStageInBatch(stageId) {
  const has = state.selectedStages.includes(stageId);
  let next = has
    ? state.selectedStages.filter((s) => s !== stageId)
    : [...state.selectedStages, stageId];
  if (next.length === 0 && (state.extraFormats || []).length === 0) {
    next = [...ALL_STAGE_IDS];
  }
  state.selectedStages = next;
  state.usagePurpose = "custom";
  await window.hhStudio.saveSettings({ selectedStages: next, usagePurpose: "custom" });
  renderAll();
}

async function toggleFormatChip(fmt) {
  if (fmt === "webp") {
    await toggleStageInBatch("cms_webp");
    return;
  }
  if (fmt === "jpg") {
    await toggleStageInBatch("camera_jpg");
    return;
  }
  const cur = Array.isArray(state.extraFormats) ? state.extraFormats : [];
  const next = cur.includes(fmt) ? cur.filter((x) => x !== fmt) : [...cur, fmt];
  state.extraFormats = next;
  state.usagePurpose = "custom";
  await window.hhStudio.saveSettings({ extraFormats: next, usagePurpose: "custom" });
  renderAll();
}

const wedgeDomRefs = [];

function hexToRgba(hex, alpha) {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Build the 7 rounded SVG wedge groups ONCE so CSS cubic-bezier spring transitions glide at 60fps!
 */
function initWheelDom() {
  if (wedgeDomRefs.length > 0) return;
  const ns = "http://www.w3.org/2000/svg";
  wheelSvg.innerHTML = "";

  const defs = document.createElementNS(ns, "defs");
  SECTORS.forEach((sec, idx) => {
    const midDeg = START_CENTER_DEG + idx * SECTOR_SPAN;
    const focus = polar(CX, CY, (R_INNER + R_OUTER) / 2, midDeg);
    const grad = document.createElementNS(ns, "radialGradient");
    grad.setAttribute("id", `wedgeGrad-${idx}`);
    grad.setAttribute("gradientUnits", "userSpaceOnUse");
    grad.setAttribute("cx", focus.x.toFixed(1));
    grad.setAttribute("cy", focus.y.toFixed(1));
    grad.setAttribute("r", "125");

    const s1 = document.createElementNS(ns, "stop");
    s1.setAttribute("offset", "0%");
    s1.setAttribute("stop-color", sec.color);
    s1.setAttribute("stop-opacity", "0.24");
    const s2 = document.createElementNS(ns, "stop");
    s2.setAttribute("offset", "100%");
    s2.setAttribute("stop-color", sec.color);
    s2.setAttribute("stop-opacity", "0.03");
    grad.appendChild(s1);
    grad.appendChild(s2);
    defs.appendChild(grad);

    const med = document.createElementNS(ns, "linearGradient");
    med.setAttribute("id", `medGrad-${idx}`);
    med.setAttribute("x1", "0"); med.setAttribute("y1", "0"); med.setAttribute("x2", "0.35"); med.setAttribute("y2", "1");
    [["0%", `color-mix(in srgb, ${sec.color} 62%, #fff)`], ["52%", sec.color], ["100%", `color-mix(in srgb, ${sec.color} 68%, #000)`]].forEach(([o, c]) => {
      const st = document.createElementNS(ns, "stop");
      st.setAttribute("offset", o);
      st.setAttribute("stop-color", c);
      med.appendChild(st);
    });
    defs.appendChild(med);

    const halo = document.createElementNS(ns, "filter");
    halo.setAttribute("id", `medHalo-${idx}`);
    halo.setAttribute("x", "-60%"); halo.setAttribute("y", "-60%"); halo.setAttribute("width", "220%"); halo.setAttribute("height", "220%");
    halo.innerHTML = `<feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="${sec.color}" flood-opacity="0.6"/>`;
    defs.appendChild(halo);
  });
  wheelSvg.appendChild(defs);

  const innerGuide = document.createElementNS(ns, "circle");
  innerGuide.setAttribute("cx", String(CX));
  innerGuide.setAttribute("cy", String(CY));
  innerGuide.setAttribute("r", "113");
  innerGuide.setAttribute("fill", "none");
  innerGuide.setAttribute("stroke", "rgba(255,255,255,0.10)");
  innerGuide.setAttribute("stroke-width", "1");
  wheelSvg.appendChild(innerGuide);

  SECTORS.forEach((sec, idx) => {
    const midDeg = START_CENTER_DEG + idx * SECTOR_SPAN;
    const startDeg = midDeg - SECTOR_SPAN / 2;
    const endDeg = midDeg + SECTOR_SPAN / 2;
    const dPath = roundedAnnularSectorPath(CX, CY, R_INNER, R_OUTER, startDeg, endDeg, 11.5);

    const g = document.createElementNS(ns, "g");
    g.setAttribute("class", "wedge-group");
    g.style.setProperty("--active-rim", hexToRgba(sec.color, 0.58));

    // Opaque rounded base path (prevents any ghost ring line from ever bleeding behind icon)
    const pathEl = document.createElementNS(ns, "path");
    pathEl.setAttribute("class", "wedge-path");
    pathEl.setAttribute("d", dPath);
    g.appendChild(pathEl);

    // Smooth soft radial tint overlay
    const tintEl = document.createElementNS(ns, "path");
    tintEl.setAttribute("class", "wedge-tint");
    tintEl.setAttribute("d", dPath);
    tintEl.setAttribute("fill", `url(#wedgeGrad-${idx})`);
    g.appendChild(tintEl);

    // Batch-included glowing indicator dot near inner arc
    const dotPos = polar(CX, CY, R_INNER + 12, midDeg);
    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("cx", dotPos.x.toFixed(1));
    dot.setAttribute("cy", dotPos.y.toFixed(1));
    dot.setAttribute("r", "3.2");
    dot.setAttribute("fill", sec.color);
    dot.style.transition = "opacity 220ms ease";
    g.appendChild(dot);

    // Vibrant colored circular badge with crisp vector SVG icon
    const iconRadius = (R_INNER + R_OUTER) / 2;
    const iconPos = polar(CX, CY, iconRadius, midDeg);

    const badgeCircle = document.createElementNS(ns, "circle");
    badgeCircle.setAttribute("class", "wedge-badge-circle");
    badgeCircle.setAttribute("cx", iconPos.x.toFixed(1));
    badgeCircle.setAttribute("cy", iconPos.y.toFixed(1));
    badgeCircle.setAttribute("r", "23.5");
    badgeCircle.setAttribute("fill", `url(#medGrad-${idx})`);
    badgeCircle.setAttribute("filter", `url(#medHalo-${idx})`);
    badgeCircle.setAttribute("stroke", "rgba(255,255,255,0.38)");
    badgeCircle.setAttribute("stroke-width", "1");
    g.appendChild(badgeCircle);

    // Specular top highlight for the glass look
    const spec = document.createElementNS(ns, "ellipse");
    spec.setAttribute("class", "wedge-badge-spec");
    spec.setAttribute("cx", iconPos.x.toFixed(1));
    spec.setAttribute("cy", (iconPos.y - 11).toFixed(1));
    spec.setAttribute("rx", "14");
    spec.setAttribute("ry", "7.5");
    spec.setAttribute("fill", "rgba(255,255,255,0.30)");
    spec.style.pointerEvents = "none";
    g.appendChild(spec);

    const fo = document.createElementNS(ns, "foreignObject");
    fo.setAttribute("x", (iconPos.x - 12).toFixed(1));
    fo.setAttribute("y", (iconPos.y - 12).toFixed(1));
    fo.setAttribute("width", "24");
    fo.setAttribute("height", "24");
    fo.style.pointerEvents = "none";
    fo.innerHTML = `<div xmlns="http://www.w3.org/1999/xhtml" style="width:24px;height:24px;display:grid;place-items:center;color:${sec.fg};">${sec.icon}</div>`;
    g.appendChild(fo);

    // Soft rounded inward pointer pill/triangle
    const triTip = polar(CX, CY, iconRadius + 30, midDeg);
    const triL = polar(CX, CY, iconRadius + 36.5, midDeg - 1.9);
    const triR = polar(CX, CY, iconRadius + 36.5, midDeg + 1.9);
    const tri = document.createElementNS(ns, "polygon");
    tri.setAttribute("class", "wedge-pointer");
    tri.setAttribute(
      "points",
      `${triTip.x.toFixed(1)},${triTip.y.toFixed(1)} ${triL.x.toFixed(1)},${triL.y.toFixed(1)} ${triR.x.toFixed(1)},${triR.y.toFixed(1)}`
    );
    tri.setAttribute("fill", "rgba(255,255,255,0.92)");
    g.appendChild(tri);

    // Smoothly fading rim action controls
    const rimG = document.createElementNS(ns, "g");
    rimG.setAttribute("class", "rim-controls");

    const playPos = polar(CX, CY, R_OUTER, midDeg);
    appendRimNode(rimG, playPos.x, playPos.y, "▶", "Hemen Çalıştır", false, (ev) => {
      ev.stopPropagation();
      triggerSectorAction(sec);
    });

    const plusPos = polar(CX, CY, R_OUTER - 8, endDeg - 7.5);
    const checkNode = appendRimNode(
      rimG,
      plusPos.x,
      plusPos.y,
      "✓",
      "Toplu Pakete Ekle/Çıkar",
      true,
      async (ev) => {
        ev.stopPropagation();
        if (sec.stageId) {
          await toggleStageInBatch(sec.stageId);
        } else if (sec.isAllFormats) {
          const allOn = (state.extraFormats || []).length === ALL_EXTRA_FORMATS.length;
          state.extraFormats = allOn ? [] : [...ALL_EXTRA_FORMATS];
          if (allOn && state.selectedStages.length === 0) state.selectedStages = [...ALL_STAGE_IDS];
          state.usagePurpose = "custom";
          await window.hhStudio.saveSettings({ extraFormats: state.extraFormats, selectedStages: state.selectedStages, usagePurpose: "custom" });
          renderAll();
        } else if (sec.isMasterAll) {
          state.selectedStages = [...ALL_STAGE_IDS];
          await window.hhStudio.saveSettings({ selectedStages: state.selectedStages });
          renderAll();
        }
      }
    );
    g.appendChild(rimG);

    g.addEventListener("mouseenter", () => {
      if (state.activeIndex !== idx) {
        state.activeIndex = idx;
        renderAll();
      }
    });

    g.addEventListener("click", () => triggerSectorAction(sec));

    g.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (sec.stageId) toggleStageInBatch(sec.stageId);
    });

    g.addEventListener("dragover", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (state.activeIndex !== idx || state.dragIndex !== idx) {
        state.activeIndex = idx;
        state.dragIndex = idx;
        renderAll();
      }
    });

    g.addEventListener("dragleave", () => {
      if (state.dragIndex === idx) {
        state.dragIndex = -1;
        renderAll();
      }
    });

    g.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.dragIndex = -1;
      const dropped = extractDroppedPaths(e.dataTransfer);
      if (dropped.length > 0) {
        await triggerSectorAction(sec, dropped);
      } else {
        renderAll();
      }
    });

    wheelSvg.appendChild(g);
    wedgeDomRefs.push({ g, dot, checkNode, midDeg });
  });
}

// SVG <line> x1/y1/x2/y2 are attributes, not CSS properties: they cannot transition, so lerp them per frame.
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
let leaderCur = null;
let leaderTarget = null;
let leaderRaf = 0;
function paintLeader(v) {
  ["x1", "y1", "x2", "y2"].forEach((k, i) => leaderLine.setAttribute(k, v[i].toFixed(1)));
}
function animateLeaderTo(target) {
  leaderTarget = target;
  if (!leaderCur || REDUCED_MOTION.matches) {
    leaderCur = [...target];
    paintLeader(leaderCur);
    return;
  }
  if (leaderRaf) return;
  const step = () => {
    let done = true;
    leaderCur = leaderCur.map((c, i) => {
      const d = leaderTarget[i] - c;
      if (Math.abs(d) > 0.3) done = false;
      return Math.abs(d) > 0.3 ? c + d * 0.2 : leaderTarget[i];
    });
    paintLeader(leaderCur);
    leaderRaf = done ? 0 : requestAnimationFrame(step);
  };
  leaderRaf = requestAnimationFrame(step);
}

function renderWheel() {
  initWheelDom();

  SECTORS.forEach((sec, idx) => {
    const ref = wedgeDomRefs[idx];
    const isActive = idx === state.activeIndex;
    const isDragOver = idx === state.dragIndex;

    ref.g.classList.toggle("active", isActive);
    ref.g.classList.toggle("drag-over", isDragOver);

    // Smooth radial glide outward (14px along sector's radial vector + gentle 1.035 scale)
    if (isActive) {
      const rad = degToRad(ref.midDeg);
      const dx = (Math.cos(rad) * 14).toFixed(2);
      const dy = (Math.sin(rad) * 14).toFixed(2);
      ref.g.style.transform = `translate(${dx}px, ${dy}px) scale(1.035)`;

      const anchor = polar(CX, CY, R_OUTER + 18, ref.midDeg);
      const screenAnchorX = 344 + anchor.x;
      const screenAnchorY = 76 + anchor.y;
      const pTop = (inspectorPanel ? inspectorPanel.offsetTop : 224) + 18;
      const pBot = pTop + Math.max(40, (inspectorPanel ? inspectorPanel.offsetHeight : 230) - 36);
      const panelAttachY = Math.max(pTop, Math.min(pBot, screenAnchorY));
      animateLeaderTo([306, panelAttachY, screenAnchorX, screenAnchorY]);
      leaderLine.setAttribute("stroke", hexToRgba(sec.color, 0.42));
    } else {
      ref.g.style.transform = "translate(0px, 0px) scale(1)";
    }

    const inBatch =
      (sec.stageId && state.selectedStages.includes(sec.stageId)) ||
      (sec.isMasterAll && state.selectedStages.length > 0) ||
      (sec.isAllFormats && (state.extraFormats || []).length === ALL_EXTRA_FORMATS.length);
    ref.dot.style.opacity = inBatch ? "0.95" : "0.15";

    const checked = sec.stageId
      ? state.selectedStages.includes(sec.stageId)
      : sec.isAllFormats
        ? (state.extraFormats || []).length === ALL_EXTRA_FORMATS.length
        : state.selectedStages.length === ALL_STAGE_IDS.length;
    ref.checkNode.node.classList.toggle("checked", checked);
    ref.checkNode.textEl.textContent = checked ? "✓" : "+";
    ref.checkNode.textEl.setAttribute("fill", checked ? "#101604" : "#f4f6fa");
  });
}

function appendRimNode(parentG, x, y, symbol, title, checked, onClick) {
  const ns = "http://www.w3.org/2000/svg";
  const node = document.createElementNS(ns, "g");
  node.setAttribute("class", `rim-action-node${checked ? " checked" : ""}`);

  const titleEl = document.createElementNS(ns, "title");
  titleEl.textContent = title;
  node.appendChild(titleEl);

  const c = document.createElementNS(ns, "circle");
  c.setAttribute("class", "rim-action-circle");
  c.setAttribute("cx", x.toFixed(1));
  c.setAttribute("cy", y.toFixed(1));
  c.setAttribute("r", "10.5");
  node.appendChild(c);

  const t = document.createElementNS(ns, "text");
  t.setAttribute("x", x.toFixed(1));
  t.setAttribute("y", (y + 3.6).toFixed(1));
  t.setAttribute("text-anchor", "middle");
  t.setAttribute("font-size", "10");
  t.setAttribute("font-weight", "800");
  t.setAttribute("fill", checked ? "#101604" : "#f4f6fa");
  t.style.pointerEvents = "none";
  t.textContent = symbol;
  node.appendChild(t);

  node.addEventListener("click", onClick);
  parentG.appendChild(node);
  return { node, textEl: t };
}

function buildActiveSummaryLine() {
  const fmts = [];
  if (state.selectedStages.includes("cms_webp")) fmts.push("WEBP");
  if (state.selectedStages.includes("camera_jpg") || state.selectedStages.includes("combined_jpg")) {
    fmts.push("JPG");
  }
  for (const ef of state.extraFormats || []) {
    fmts.push(ef.toUpperCase());
  }
  return fmts.length > 0 ? `${fmts.join(" + ")} · 0 AI · 0 GPS` : "Hafızadaki profil hazır";
}

const BUILTIN_PURPOSE_OPTIONS = [
  ["all_suite", "★ Tam Paket (WebP + Kamera JPG)"],
  ["web_cms", "🌐 Web & SEO (WebP + AVIF)"],
  ["social_ads", "📱 Sosyal Medya (4:5 JPG + PNG)"],
  ["whatsapp_consult", "💬 Sunum & Paylaşım (JPG + PDF)"],
  ["print_archive", "🖨️ Baskı & Arşiv (PNG + TIFF)"],
  ["all_formats_9", "🧩 Tüm 9 Formata Dönüştür"],
  ["custom", "⚙️ Özel Seçim"],
];

const BUILTIN_PRESET_IDS = new Set([
  "preset_all_suite",
  "preset_web_cms",
  "preset_social_ads",
  "preset_print_archive",
]);

function renderPurposeDropdown() {
  const purpose = USAGE_RECOMMENDATIONS[state.usagePurpose] ? state.usagePurpose : "custom";
  const userPresets = (state.savedPresets || []).filter((p) => !BUILTIN_PRESET_IDS.has(p.id));
  const activeUserPreset = userPresets.find((p) => p.id === state.activePresetId && purpose === "custom");

  purposeSelect.innerHTML = "";
  for (const [val, label] of BUILTIN_PURPOSE_OPTIONS) {
    if (val === "custom" && activeUserPreset) continue;
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = label;
    if (!activeUserPreset && val === purpose) opt.selected = true;
    purposeSelect.appendChild(opt);
  }

  if (userPresets.length > 0) {
    const grp = document.createElement("optgroup");
    grp.label = "Kayıtlı Profillerim";
    for (const pr of userPresets) {
      const opt = document.createElement("option");
      opt.value = `preset:${pr.id}`;
      opt.textContent = `💾 ${pr.name}`;
      if (activeUserPreset && activeUserPreset.id === pr.id) opt.selected = true;
      grp.appendChild(opt);
    }
    purposeSelect.appendChild(grp);
  }
}

function renderCenterAndInspector() {
  const active = SECTORS[state.activeIndex] || SECTORS[0];
  const count = state.selectedStages.length;
  const extrasCount = (state.extraFormats || []).length;

  hubBadge.style.background = medallionCss(active.color);
  hubBadge.style.boxShadow = medallionShadow(active.color);
  hubBadge.style.color = active.fg;
  if (hubBadge.dataset.sector !== active.id) {
    hubBadge.dataset.sector = active.id;
    hubBadge.innerHTML = active.icon;
    centerHub.classList.remove("hub-swap");
    void centerHub.offsetWidth;
    centerHub.classList.add("hub-swap");
  }
  hubTitle.textContent = active.isMasterAll
    ? extrasCount > 0 || count < 5
      ? "Seçili Modu Başlat"
      : "Tam Paket"
    : active.title;
  hubSub.textContent =
    state.dragIndex >= 0
      ? "Bırak → Sağ altta kesintisiz başlasın!"
      : active.isMasterAll
        ? buildActiveSummaryLine()
        : active.sub;

  inspTitle.textContent = active.title;
  inspIconBadge.style.background = medallionCss(active.color);
  inspIconBadge.style.boxShadow = medallionShadow(active.color);
  inspIconBadge.style.color = active.fg;
  inspIconBadge.innerHTML = active.icon;

  renderPurposeDropdown();
  const fitText = state.fitMode === "cover" ? "4:5" : "Orijinal";
  if (summaryChip) {
    const upText = state.upscale === "2x" || state.upscale === "4x" ? ` · ${state.upscale}` : "";
    summaryChip.textContent = `${buildActiveSummaryLine().replace(" · 0 AI · 0 GPS", "")}${upText} · ${fitText} · 0 AI/GPS`;
  }

  if (!state.recordingHotkey) {
    hotkeyLabel.textContent = formatAccel(state.hotkey);
  }
  fitLabel.textContent = fitText;
  for (const b of srSegBtns) {
    const on = b.dataset.up === (state.upscale || "off");
    b.classList.toggle("active", on);
    b.setAttribute("aria-checked", String(on));
  }
  const sep = IS_WIN ? "\\" : "/";
  const shortOut = (state.outputRoot || `Masaüstü${sep}Nakkas-Outputs`)
    .split(/[\\/]/)
    .slice(-2)
    .join(sep);
  outputRootLabel.textContent = shortOut;
  outputRootLabel.title = state.outputRoot || "";
  autoStartToggle.checked = Boolean(state.autoStart);

  // All 9 Image Formats Grid (inside collapsible drawer)
  formatsGrid.innerHTML = "";
  for (const fmt of ALL_9_FORMATS) {
    const isCoreWebp = fmt === "webp" && state.selectedStages.includes("cms_webp");
    const isCoreJpg =
      fmt === "jpg" &&
      (state.selectedStages.includes("camera_jpg") || state.selectedStages.includes("combined_jpg"));
    const isExtra = (state.extraFormats || []).includes(fmt);
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `fmt-chip${isCoreWebp || isCoreJpg ? " core-on" : isExtra ? " active" : ""}`;
    chip.textContent = fmt.toUpperCase();
    chip.title = `${fmt.toUpperCase()} formatını aç / kapat`;
    chip.addEventListener("click", () => toggleFormatChip(fmt));
    formatsGrid.appendChild(chip);
  }
  const allChip = document.createElement("button");
  allChip.type = "button";
  const allNineOn = (state.extraFormats || []).length === ALL_EXTRA_FORMATS.length;
  allChip.className = `fmt-chip${allNineOn ? " active" : ""}`;
  allChip.textContent = "9/9";
  allChip.title = "9 formatın tamamını seç / sıfırla";
  allChip.addEventListener("click", async () => {
    state.extraFormats = allNineOn ? [] : [...ALL_EXTRA_FORMATS];
    state.selectedStages = [...ALL_STAGE_IDS];
    await window.hhStudio.saveSettings({
      extraFormats: state.extraFormats,
      selectedStages: state.selectedStages,
    });
    renderAll();
  });
  formatsGrid.appendChild(allChip);
}

function renderAll() {
  renderCenterAndInspector();
  renderWheel();
}

// Unified Purpose & Saved Profiles Selector
purposeSelect.addEventListener("change", async () => {
  const val = purposeSelect.value;
  if (val.startsWith("preset:")) {
    const presetId = val.slice("preset:".length);
    const chosen = (state.savedPresets || []).find((p) => p.id === presetId);
    if (chosen) {
      state.activePresetId = chosen.id;
      state.usagePurpose = "custom";
      state.selectedStages = chosen.selectedStages || [...ALL_STAGE_IDS];
      state.extraFormats = chosen.extraFormats || [];
      state.fitMode = chosen.fitMode || "keep";
      await window.hhStudio.saveSettings({
        activePresetId: state.activePresetId,
        usagePurpose: "custom",
        selectedStages: state.selectedStages,
        extraFormats: state.extraFormats,
        fitMode: state.fitMode,
      });
    }
    renderAll();
    return;
  }

  const rec = USAGE_RECOMMENDATIONS[val];
  if (rec && rec.stages) {
    state.usagePurpose = val;
    state.activePresetId = "";
    state.selectedStages = [...rec.stages];
    state.extraFormats = [...rec.extraFormats];
    state.fitMode = rec.fitMode;
    await window.hhStudio.saveSettings({
      activePresetId: "",
      usagePurpose: state.usagePurpose,
      selectedStages: state.selectedStages,
      extraFormats: state.extraFormats,
      fitMode: state.fitMode,
    });
  } else {
    state.usagePurpose = "custom";
    await window.hhStudio.saveSettings({ usagePurpose: "custom" });
  }
  renderAll();
});

if (advToggleBtn && advDrawer) {
  advToggleBtn.addEventListener("click", () => {
    const willOpen = advDrawer.classList.contains("hidden");
    advDrawer.classList.toggle("hidden", !willOpen);
    inspectorPanel.classList.toggle("drawer-open", willOpen);
    advToggleBtn.setAttribute("aria-expanded", String(willOpen));
    setTimeout(() => renderWheel(), 30);
  });
}

document.getElementById("toggleAllFormatsBtn").addEventListener("click", async () => {
  const allOn = (state.extraFormats || []).length === ALL_EXTRA_FORMATS.length;
  state.extraFormats = allOn ? [] : [...ALL_EXTRA_FORMATS];
  await window.hhStudio.saveSettings({ extraFormats: state.extraFormats });
  renderAll();
});

document.getElementById("showSavePresetBtn").addEventListener("click", () => {
  savePresetBox.classList.toggle("hidden");
  if (!savePresetBox.classList.contains("hidden")) {
    presetNameInput.focus();
  }
});

document.getElementById("confirmSavePresetBtn").addEventListener("click", async () => {
  const name = presetNameInput.value.trim() || `Özel Profil (${buildActiveSummaryLine().slice(0, 18)})`;
  const updated = await window.hhStudio.savePreset({
    name,
    usagePurpose: state.usagePurpose,
    selectedStages: state.selectedStages,
    extraFormats: state.extraFormats,
    fitMode: state.fitMode,
  });
  presetNameInput.value = "";
  savePresetBox.classList.add("hidden");
  if (updated) state = { ...state, ...updated };
  renderAll();
});

document.getElementById("openGuideBtn").addEventListener("click", () => {
  window.hhStudio.openGuide();
});

// Center Hub interactions
centerHub.addEventListener("click", () => {
  triggerSectorAction(SECTORS[state.activeIndex] || SECTORS[0]);
});
centerHub.addEventListener("dragover", (e) => {
  e.preventDefault();
  centerHub.classList.add("drag-over");
});
centerHub.addEventListener("dragleave", () => centerHub.classList.remove("drag-over"));
centerHub.addEventListener("drop", async (e) => {
  e.preventDefault();
  e.stopPropagation();
  centerHub.classList.remove("drag-over");
  const dropped = extractDroppedPaths(e.dataTransfer);
  if (dropped.length > 0) {
    await triggerSectorAction(SECTORS[state.activeIndex] || SECTORS[0], dropped);
  }
});

document.getElementById("backHintBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  window.hhStudio.hideHud();
});

document.getElementById("cycleFitBtn").addEventListener("click", async () => {
  state.fitMode = state.fitMode === "keep" ? "cover" : "keep";
  await window.hhStudio.saveSettings({ fitMode: state.fitMode });
  renderAll();
});

for (const b of srSegBtns) {
  b.addEventListener("click", async () => {
    state.upscale = b.dataset.up;
    await window.hhStudio.saveSettings({ upscale: state.upscale });
    renderAll();
  });
}

function renderSrState(sr) {
  if (!sr) return;
  const downloading = sr.status === "downloading";
  srStatusEl.classList.toggle("ready", sr.status === "ready");
  srStatusEl.disabled = sr.status !== "missing";
  srStatusEl.textContent =
    sr.status === "ready"
      ? "AI GPU Hazır"
      : downloading
        ? `AI Motoru İndiriliyor... %${sr.percent || 0}`
        : sr.status === "missing"
          ? `AI Motorunu İndir (~${sr.sizeMB || 50} MB, tek seferlik)`
          : "Klasik Büyütme (CPU Fallback)";
  srStatusEl.title = sr.error ? `${sr.error} · Klasik büyütme kullanılacak.` : "";
  srProgressWrap.classList.toggle("hidden", !downloading);
  srProgressBar.style.width = `${sr.percent || 0}%`;
}

srStatusEl.addEventListener("click", () => window.hhStudio.installSrEngine());
window.hhStudio.onSrProgress(renderSrState);

document.getElementById("changeOutputBtn").addEventListener("click", async () => {
  const updated = await window.hhStudio.pickOutputRoot();
  if (updated) {
    state = { ...state, ...updated };
    renderAll();
  }
});

document.getElementById("pickFolderBtn").addEventListener("click", async () => {
  const picked = await window.hhStudio.pickInputs("folder");
  if (picked && picked.length > 0) {
    await window.hhStudio.startJob({
      inputs: picked,
      stages: state.selectedStages,
      extraFormats: state.extraFormats,
    });
  }
});

document.getElementById("pickZipBtn").addEventListener("click", async () => {
  const picked = await window.hhStudio.pickInputs("files");
  if (picked && picked.length > 0) {
    await window.hhStudio.startJob({
      inputs: picked,
      stages: state.selectedStages,
      extraFormats: state.extraFormats,
    });
  }
});

autoStartToggle.addEventListener("change", async () => {
  state.autoStart = autoStartToggle.checked;
  await window.hhStudio.saveSettings({ autoStart: state.autoStart });
});

recordHotkeyBtn.addEventListener("click", () => {
  state.recordingHotkey = true;
  recordHotkeyBtn.classList.add("recording");
  hotkeyLabel.textContent = "Tuşa bas…";
});

window.addEventListener("keydown", async (e) => {
  if (document.activeElement === presetNameInput) {
    if (e.key === "Enter") {
      document.getElementById("confirmSavePresetBtn").click();
    } else if (e.key === "Escape") {
      savePresetBox.classList.add("hidden");
    }
    return;
  }

  if (state.recordingHotkey) {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") {
      state.recordingHotkey = false;
      recordHotkeyBtn.classList.remove("recording");
      renderAll();
      return;
    }
    if (["Control", "Shift", "Alt", "Meta"].includes(e.key)) return;
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push("CommandOrControl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    let keyName = e.key.length === 1 ? e.key.toUpperCase() : e.key;
    if (keyName === " ") keyName = "Space";
    if (parts.length === 0 && !/^F\d{1,2}$/.test(keyName)) {
      parts.push("CommandOrControl", "Shift");
    }
    parts.push(keyName);
    state.recordingHotkey = false;
    recordHotkeyBtn.classList.remove("recording");
    const saved = await window.hhStudio.saveSettings({ hotkey: parts.join("+") });
    state = { ...state, ...saved };
    renderAll();
    return;
  }

  // Arrow keys must keep working inside the purpose <select> and text inputs
  if (e.key !== "Escape" && e.target instanceof Element && e.target.closest("input, select, textarea, [contenteditable]")) return;

  if (e.key === "Escape") {
    window.hhStudio.hideHud();
  } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    state.activeIndex = (state.activeIndex + 1) % SECTORS.length;
    renderAll();
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    state.activeIndex = (state.activeIndex - 1 + SECTORS.length) % SECTORS.length;
    renderAll();
  } else if (e.key === "Enter") {
    triggerSectorAction(SECTORS[state.activeIndex] || SECTORS[0]);
  }
});

document.getElementById("backdrop").addEventListener("mousedown", (e) => {
  if (e.target.id === "backdrop" || e.target.id === "wheelBox") {
    window.hhStudio.hideHud();
  }
});

window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

window.hhStudio.onSettingsUpdated((next) => {
  state = { ...state, ...next };
  renderAll();
});

window.hhStudio.onHudShown(() => {
  state.activeIndex = 0;
  state.dragIndex = -1;
  if (advDrawer && inspectorPanel && advToggleBtn) {
    advDrawer.classList.add("hidden");
    inspectorPanel.classList.remove("drawer-open");
    advToggleBtn.setAttribute("aria-expanded", "false");
  }
  renderAll();
});

(async () => {
  const initial = await window.hhStudio.getSettings();
  if (initial) state = { ...state, ...initial };
  renderAll();
  renderSrState(await window.hhStudio.getSrState());
  if (window.hhStudio.getUpdateState) {
    renderUpdateBanner(await window.hhStudio.getUpdateState());
  }
})();

// Auto-Update Banner UI
const updateBannerEl = document.getElementById("updateBanner");
const updateTextEl = document.getElementById("updateText");
const installUpdateBtnEl = document.getElementById("installUpdateBtn");
const updateProgressWrapEl = document.getElementById("updateProgressWrap");
const updateProgressBarEl = document.getElementById("updateProgressBar");
const checkUpdateBtnEl = document.getElementById("checkUpdateBtn");
let autoHideUpToDateTimer = null;

function renderUpdateBanner(upd) {
  if (checkUpdateBtnEl && upd && upd.currentVersion) {
    checkUpdateBtnEl.textContent = `↻ v${upd.currentVersion}`;
  }
  if (!updateBannerEl || !upd) return;
  if (autoHideUpToDateTimer) {
    clearTimeout(autoHideUpToDateTimer);
    autoHideUpToDateTimer = null;
  }
  updateBannerEl.classList.remove("is-info", "is-error");

  if (upd.status === "available") {
    updateBannerEl.classList.remove("hidden");
    updateTextEl.textContent = `⬆️ Güncelleme geldi: v${upd.latestVersion}`;
    installUpdateBtnEl.classList.remove("hidden");
    installUpdateBtnEl.disabled = false;
    installUpdateBtnEl.textContent = "Şimdi Güncelle";
    updateProgressWrapEl.classList.add("hidden");
  } else if (upd.status === "downloading" || upd.status === "installing") {
    updateBannerEl.classList.remove("hidden");
    updateTextEl.textContent = upd.message || `İndiriliyor... %${upd.percent || 0}`;
    installUpdateBtnEl.classList.remove("hidden");
    installUpdateBtnEl.disabled = true;
    installUpdateBtnEl.textContent = upd.status === "installing" ? "Kuruluyor…" : `%${upd.percent || 0}`;
    updateProgressWrapEl.classList.remove("hidden");
    updateProgressBarEl.style.width = `${Math.max(4, upd.percent || 0)}%`;
  } else if (upd.status === "checking") {
    updateBannerEl.classList.add("is-info");
    updateBannerEl.classList.remove("hidden");
    updateTextEl.textContent = "Güncellemeler denetleniyor…";
    installUpdateBtnEl.classList.add("hidden");
    updateProgressWrapEl.classList.add("hidden");
  } else if (upd.status === "up-to-date") {
    updateBannerEl.classList.add("is-info");
    updateBannerEl.classList.remove("hidden");
    updateTextEl.textContent = `✓ Sürüm güncel (v${upd.currentVersion || "1.1.0"})`;
    installUpdateBtnEl.classList.add("hidden");
    updateProgressWrapEl.classList.add("hidden");
    autoHideUpToDateTimer = setTimeout(() => updateBannerEl.classList.add("hidden"), 3500);
  } else if (upd.status === "error") {
    updateBannerEl.classList.add("is-error");
    updateBannerEl.classList.remove("hidden");
    updateTextEl.textContent = upd.message || "Güncelleme hatası";
    installUpdateBtnEl.classList.remove("hidden");
    installUpdateBtnEl.disabled = false;
    installUpdateBtnEl.textContent = "Tekrar Dene";
    updateProgressWrapEl.classList.add("hidden");
  } else {
    updateBannerEl.classList.add("hidden");
  }
}

if (checkUpdateBtnEl && window.hhStudio.checkForUpdates) {
  checkUpdateBtnEl.addEventListener("click", () => window.hhStudio.checkForUpdates(true));
}
if (installUpdateBtnEl && window.hhStudio.installUpdate) {
  installUpdateBtnEl.addEventListener("click", () => window.hhStudio.installUpdate());
}
if (window.hhStudio.onUpdateState) {
  window.hhStudio.onUpdateState((upd) => renderUpdateBanner(upd));
}

// Native <select> popups blur the HUD on Windows; tell main to ignore that blur while one is open.
document.querySelectorAll("select").forEach((sel) => {
  const set = (open) => window.hhStudio.setHudSelectOpen && window.hhStudio.setHudSelectOpen(open);
  sel.addEventListener("mousedown", () => set(true));
  sel.addEventListener("keydown", (e) => (e.key === " " || e.key === "Enter" || (e.altKey && e.key === "ArrowDown")) && set(true));
  sel.addEventListener("change", () => set(false));
  // a blur caused by the window losing focus (popup open) must not clear the guard
  sel.addEventListener("blur", () => document.hasFocus() && set(false));
});
