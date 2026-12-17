"use strict";

const ALL_STAGE_IDS = ["split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"];
const ALL_EXTRA_FORMATS = ["png", "avif", "tiff", "bmp", "ico", "gif", "pdf"];

const PURPOSES = [
  {
    id: "all_suite",
    icon: hhIcon("bolt", "p-ico"),
    title: "Tam Paket (Her Yer)",
    desc: "Web + Sosyal Medya + Sunum paketlerinin hepsini tek bırakışta üretir.",
    tag: "★ En Çok Tercih Edilen",
    rec: hhIcon("bulb", "tip-ico") + " <b>Akıllı Öneri (Tam Paket):</b> Hem <b>WebP</b> (site için ≤780 KB), hem <b>Kamera EXIF'li JPG</b> (sosyal medya için), hem <b>Birleşik JPG</b> ve <b>ZIP</b> bir arada üretilir.",
    stages: [...ALL_STAGE_IDS],
    extraFormats: [],
    fitMode: "keep",
  },
  {
    id: "web_cms",
    icon: hhIcon("globe", "p-ico"),
    title: "Web Sitesi & SEO",
    desc: "Web / E-Ticaret CMS, blog ve hızlı açılan ürün/vaka sayfaları.",
    tag: "WebP + AVIF",
    rec: hhIcon("bulb", "tip-ico") + " <b>Web & SEO Önerisi:</b> <b>WebP + AVIF</b> otomatik seçildi. Sayfa açılış hızını (Core Web Vitals LCP) 3× hızlandırır, kurumsal EXIF yazar, 0 AI izi bırakır.",
    stages: ["split", "cms_webp", "audit_zip"],
    extraFormats: ["avif"],
    fitMode: "keep",
  },
  {
    id: "social_ads",
    icon: hhIcon("phone", "p-ico"),
    title: "Instagram & Reklam",
    desc: "4:5 dikey akış kadrajı ve organik telefon/kamera EXIF kurgusu.",
    tag: "4:5 JPG + PNG",
    rec: hhIcon("bulb", "tip-ico") + " <b>Sosyal Medya Önerisi:</b> <b>4:5 Dikey (1200×1500)</b> kadraj, eşleşmiş gerçek <b>iPhone 16 Pro / Canon R6 II</b> çekim EXIF'i ve kayıpsız <b>PNG</b> seçildi.",
    stages: ["split", "camera_jpg", "audit_zip"],
    extraFormats: ["png"],
    fitMode: "cover",
  },
  {
    id: "whatsapp_consult",
    icon: hhIcon("chat", "p-ico"),
    title: "WhatsApp & Sunum",
    desc: "Hastalara gönderilecek yan yana karşılaştırma + PDF vaka föyü.",
    tag: "JPG + PDF",
    rec: hhIcon("bulb", "tip-ico") + " <b>Hasta Danışmanlığı Önerisi:</b> Hem yan yana birleşik karşılaştırma <b>JPG</b>, hem ayrı Before/After <b>JPG</b>, hem de tek tıkla paylaşılabilir <b>PDF</b> üretilir.",
    stages: ["split", "camera_jpg", "combined_jpg", "audit_zip"],
    extraFormats: ["pdf"],
    fitMode: "keep",
  },
  {
    id: "print_archive",
    icon: hhIcon("printer", "p-ico"),
    title: "Baskı & Klinik Arşiv",
    desc: "Photoshop, katalog baskısı ve sıfır kayıplı klinik arşivleme.",
    tag: "PNG + TIFF + PDF",
    rec: hhIcon("bulb", "tip-ico") + " <b>Baskı & Arşiv Önerisi:</b> Sıfır sıkıştırma kaybı için <b>PNG + TIFF + PDF</b> seçildi; renk doğruluğu için temiz sRGB ICC profili gömülür.",
    stages: ["split", "audit_zip"],
    extraFormats: ["png", "tiff", "pdf"],
    fitMode: "keep",
  },
];

const FORMAT_META = [
  { id: "webp", label: "WEBP", note: "Web/CMS" },
  { id: "jpg", label: "JPG", note: "Kamera EXIF" },
  { id: "png", label: "PNG", note: "Kayıpsız" },
  { id: "avif", label: "AVIF", note: "Ultra Hafif" },
  { id: "tiff", label: "TIFF", note: "Baskı/Arşiv" },
  { id: "pdf", label: "PDF", note: "Sunum" },
  { id: "bmp", label: "BMP", note: "Ham Piksel" },
  { id: "gif", label: "GIF", note: "256 Renk" },
  { id: "ico", label: "ICO", note: "İkon 256px" },
];

const MINI_SECTORS = [
  { title: "Hepsini Toplu Yap", sub: "Hafızadaki tam profil", color: "#B8F335" },
  { title: "Yan Yana Ayır", sub: "Orta çizgi tıraşlı bölme", color: "#1B56FF" },
  { title: "CMS WebP Paketi", sub: "≤780 KB siteye hazır", color: "#F03226" },
  { title: "Kamera + JPG", sub: "Cihaz & +6–12 ay tarih", color: "#0E8A68" },
  { title: "Birleşik / Tekil", sub: "Bölmeden temiz JPG", color: "#08B6F6" },
  { title: "AI & GPS Denetle", sub: "0 AI · 0 GPS kontrolü", color: "#636B78" },
  { title: "Tüm 9 Format", sub: "WEBP..PDF hepsi birden", color: "#00E1FF" },
];

let state = {
  step: 0,
  hotkey: "CommandOrControl+Shift+H",
  usagePurpose: "all_suite",
  selectedStages: [...ALL_STAGE_IDS],
  extraFormats: [],
  fitMode: "keep",
  autoStart: false,
  outputRoot: "",
  miniActive: 0,
  recordingHotkey: false,
};

const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent || "");

function formatAccel(a) {
  return String(a || "CommandOrControl+Shift+H")
    .replace("CommandOrControl", IS_MAC ? "⌘" : "Ctrl")
    .replace(/\+/g, " + ");
}

function renderStepNav() {
  document.querySelectorAll(".step-tab").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.step) === state.step);
  });
  document.querySelectorAll(".step-pane").forEach((pane) => {
    pane.classList.toggle("active", Number(pane.dataset.pane) === state.step);
  });

  const dots = document.getElementById("stepDots");
  dots.innerHTML = "";
  for (let i = 0; i < 4; i++) {
    const d = document.createElement("span");
    d.className = `dot-pip${i === state.step ? " active" : ""}`;
    dots.appendChild(d);
  }

  document.getElementById("prevStepBtn").style.visibility = state.step === 0 ? "hidden" : "visible";
  document.getElementById("nextStepBtn").classList.toggle("hidden", state.step === 3);
  document.getElementById("finishGuideBtn").classList.toggle("hidden", state.step !== 3);
}

function renderStep1() {
  const cardsEl = document.getElementById("purposeCards");
  cardsEl.innerHTML = "";
  const activePurpose = PURPOSES.find((p) => p.id === state.usagePurpose) || PURPOSES[0];

  for (const p of PURPOSES) {
    const el = document.createElement("div");
    el.className = `p-card${p.id === state.usagePurpose ? " selected" : ""}`;
    el.innerHTML = `
      <div class="p-icon">${p.icon}</div>
      <div class="p-title">${p.title}</div>
      <div class="p-desc">${p.desc}</div>
      <span class="p-tag">${p.tag}</span>
    `;
    el.addEventListener("click", async () => {
      state.usagePurpose = p.id;
      state.selectedStages = [...p.stages];
      state.extraFormats = [...p.extraFormats];
      state.fitMode = p.fitMode;
      await window.hhStudio.saveSettings({
        usagePurpose: state.usagePurpose,
        selectedStages: state.selectedStages,
        extraFormats: state.extraFormats,
        fitMode: state.fitMode,
      });
      renderAll();
    });
    cardsEl.appendChild(el);
  }

  document.getElementById("guideRecBanner").innerHTML = activePurpose.rec;

  const row = document.getElementById("guideFormatsRow");
  row.innerHTML = "";
  for (const fm of FORMAT_META) {
    const isOn =
      (fm.id === "webp" && state.selectedStages.includes("cms_webp")) ||
      (fm.id === "jpg" &&
        (state.selectedStages.includes("camera_jpg") || state.selectedStages.includes("combined_jpg"))) ||
      (state.extraFormats || []).includes(fm.id);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `g-fmt-btn${isOn ? " on" : ""}`;
    btn.innerHTML = `<b>${fm.label}</b><span>${fm.note}</span>`;
    btn.addEventListener("click", async () => {
      if (fm.id === "webp") {
        const has = state.selectedStages.includes("cms_webp");
        state.selectedStages = has
          ? state.selectedStages.filter((s) => s !== "cms_webp")
          : [...state.selectedStages, "cms_webp"];
      } else if (fm.id === "jpg") {
        const has = state.selectedStages.includes("camera_jpg");
        state.selectedStages = has
          ? state.selectedStages.filter((s) => s !== "camera_jpg" && s !== "combined_jpg")
          : [...state.selectedStages, "camera_jpg"];
      } else {
        const has = (state.extraFormats || []).includes(fm.id);
        state.extraFormats = has
          ? state.extraFormats.filter((x) => x !== fm.id)
          : [...(state.extraFormats || []), fm.id];
      }
      await window.hhStudio.saveSettings({
        selectedStages: state.selectedStages,
        extraFormats: state.extraFormats,
      });
      renderAll();
    });
    row.appendChild(btn);
  }
}

function polar(cx, cy, r, deg) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function sectorPath(cx, cy, rIn, rOut, a0, a1, cornerPx = 7) {
  const s = a0 + 1.1;
  const e = a1 - 1.1;
  const dOut = Math.min((e - s) * 0.28, (cornerPx / rOut) * (180 / Math.PI));
  const dIn = Math.min((e - s) * 0.28, (cornerPx / rIn) * (180 / Math.PI));
  const rPad = Math.min(cornerPx, (rOut - rIn) * 0.28);

  const osRad = polar(cx, cy, rOut - rPad, s);
  const osCtrl = polar(cx, cy, rOut, s);
  const osArc = polar(cx, cy, rOut, s + dOut);
  const oeArc = polar(cx, cy, rOut, e - dOut);
  const oeCtrl = polar(cx, cy, rOut, e);
  const oeRad = polar(cx, cy, rOut - rPad, e);
  const ieRad = polar(cx, cy, rIn + rPad, e);
  const ieCtrl = polar(cx, cy, rIn, e);
  const ieArc = polar(cx, cy, rIn, e - dIn);
  const isArc = polar(cx, cy, rIn, s + dIn);
  const isCtrl = polar(cx, cy, rIn, s);
  const isRad = polar(cx, cy, rIn + rPad, s);

  return [
    `M ${osRad.x.toFixed(1)} ${osRad.y.toFixed(1)}`,
    `Q ${osCtrl.x.toFixed(1)} ${osCtrl.y.toFixed(1)} ${osArc.x.toFixed(1)} ${osArc.y.toFixed(1)}`,
    `A ${rOut} ${rOut} 0 0 1 ${oeArc.x.toFixed(1)} ${oeArc.y.toFixed(1)}`,
    `Q ${oeCtrl.x.toFixed(1)} ${oeCtrl.y.toFixed(1)} ${oeRad.x.toFixed(1)} ${oeRad.y.toFixed(1)}`,
    `L ${ieRad.x.toFixed(1)} ${ieRad.y.toFixed(1)}`,
    `Q ${ieCtrl.x.toFixed(1)} ${ieCtrl.y.toFixed(1)} ${ieArc.x.toFixed(1)} ${ieArc.y.toFixed(1)}`,
    `A ${rIn} ${rIn} 0 0 0 ${isArc.x.toFixed(1)} ${isArc.y.toFixed(1)}`,
    `Q ${isCtrl.x.toFixed(1)} ${isCtrl.y.toFixed(1)} ${isRad.x.toFixed(1)} ${isRad.y.toFixed(1)}`,
    "Z",
  ].join(" ");
}

const miniRefs = [];

function renderStep2() {
  if (!state.recordingHotkey) {
    document.getElementById("guideHotkeyBtn").textContent = formatAccel(state.hotkey);
  }
  document.getElementById("wfKeyLabel").textContent = formatAccel(state.hotkey);
  document.getElementById("guideOutputHint").textContent =
    state.outputRoot || "Masaüstü\\Nakkas-Outputs";
  document.getElementById("guideAutoStartCheck").checked = Boolean(state.autoStart);

  const svg = document.getElementById("miniWheelSvg");
  const ns = "http://www.w3.org/2000/svg";
  const span = 360 / MINI_SECTORS.length;

  if (miniRefs.length === 0) {
    svg.innerHTML = "";
    MINI_SECTORS.forEach((s, idx) => {
      const mid = -142 + idx * span;
      const g = document.createElementNS(ns, "g");
      g.style.cursor = "pointer";
      g.style.transformOrigin = "170px 170px";
      g.style.transition = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";

      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", sectorPath(170, 170, 68, 136, mid - span / 2, mid + span / 2, 7.5));
      p.style.transition = "fill 260ms ease, stroke 260ms ease";
      g.appendChild(p);

      const pos = polar(170, 170, 102, mid);
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", pos.x.toFixed(1));
      dot.setAttribute("cy", pos.y.toFixed(1));
      dot.setAttribute("r", "13.5");
      dot.setAttribute("fill", s.color);
      g.appendChild(dot);

      g.addEventListener("mouseenter", () => {
        state.miniActive = idx;
        renderStep2();
      });
      g.addEventListener("click", () => {
        state.miniActive = idx;
        renderStep2();
      });
      svg.appendChild(g);
      miniRefs.push({ g, p, mid, color: s.color });
    });
  }

  miniRefs.forEach((ref, idx) => {
    const active = idx === state.miniActive;
    const rad = (ref.mid * Math.PI) / 180;
    ref.g.style.transform = active
      ? `translate(${(Math.cos(rad) * 9).toFixed(1)}px, ${(Math.sin(rad) * 9).toFixed(1)}px) scale(1.03)`
      : "translate(0px, 0px) scale(1)";
    ref.p.setAttribute("fill", active ? "#272a34" : "#1c1f26");
    ref.p.setAttribute("stroke", active ? ref.color : "rgba(255,255,255,0.09)");
    ref.p.setAttribute("stroke-width", active ? "1.6" : "1.1");
  });

  const cur = MINI_SECTORS[state.miniActive] || MINI_SECTORS[0];
  document.getElementById("miniHubDot").style.background = cur.color;
  document.getElementById("miniHubTitle").textContent = cur.title;
  document.getElementById("miniHubSub").textContent = cur.sub;
}

function renderStep4() {
  const fmts = [];
  if (state.selectedStages.includes("cms_webp")) fmts.push("WEBP");
  if (state.selectedStages.includes("camera_jpg") || state.selectedStages.includes("combined_jpg")) {
    fmts.push("JPG");
  }
  for (const ef of state.extraFormats || []) fmts.push(ef.toUpperCase());
  const kadraj = state.fitMode === "cover" ? "4:5 Dikey (1200×1500)" : "Orijinal Oran";
  document.getElementById("memorySummaryText").textContent =
    `Aktif Formatlar: ${fmts.join(" + ") || "WEBP + JPG"} · Kadraj: ${kadraj} · Kısayol: ${formatAccel(state.hotkey)}`;
}

function renderAll() {
  renderStepNav();
  renderStep1();
  renderStep2();
  renderStep4();
}

// Step navigation events
document.querySelectorAll(".step-tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.step = Number(btn.dataset.step);
    renderAll();
  });
});

document.getElementById("prevStepBtn").addEventListener("click", () => {
  if (state.step > 0) {
    state.step -= 1;
    renderAll();
  }
});

document.getElementById("nextStepBtn").addEventListener("click", () => {
  if (state.step < 3) {
    state.step += 1;
    renderAll();
  }
});

document.getElementById("finishGuideBtn").addEventListener("click", async () => {
  const customName = document.getElementById("guidePresetName").value.trim();
  if (customName) {
    await window.hhStudio.savePreset({
      name: customName,
      usagePurpose: state.usagePurpose,
      selectedStages: state.selectedStages,
      extraFormats: state.extraFormats,
      fitMode: state.fitMode,
    });
  }
  window.hhStudio.closeGuide(true);
});

document.getElementById("closeTopBtn").addEventListener("click", () => {
  window.hhStudio.closeGuide(false);
});

document.getElementById("guideSelectAllFmtsBtn").addEventListener("click", async () => {
  const allOn = (state.extraFormats || []).length === ALL_EXTRA_FORMATS.length;
  state.extraFormats = allOn ? [] : [...ALL_EXTRA_FORMATS];
  state.selectedStages = [...ALL_STAGE_IDS];
  await window.hhStudio.saveSettings({
    extraFormats: state.extraFormats,
    selectedStages: state.selectedStages,
  });
  renderAll();
});

document.getElementById("guidePickOutBtn").addEventListener("click", async () => {
  const updated = await window.hhStudio.pickOutputRoot();
  if (updated) {
    state = { ...state, ...updated };
    renderAll();
  }
});

document.getElementById("guideAutoStartCheck").addEventListener("change", async (e) => {
  state.autoStart = e.target.checked;
  await window.hhStudio.saveSettings({ autoStart: state.autoStart });
});

document.getElementById("guideSavePresetBtn").addEventListener("click", async () => {
  const name = document.getElementById("guidePresetName").value.trim() || "Varsayılan Profilim";
  const updated = await window.hhStudio.savePreset({
    name,
    usagePurpose: state.usagePurpose,
    selectedStages: state.selectedStages,
    extraFormats: state.extraFormats,
    fitMode: state.fitMode,
  });
  if (updated) state = { ...state, ...updated };
  document.getElementById("guidePresetName").value = "";
  const toast = document.getElementById("savedToast");
  toast.classList.remove("hidden");
  setTimeout(() => toast.classList.add("hidden"), 3000);
});

// Live Process Pill Animation in Step 4
let simTimer = null;
document.getElementById("playSimBtn").addEventListener("click", () => {
  if (simTimer) clearInterval(simTimer);
  const pill = document.getElementById("simPill");
  const ring = document.getElementById("simRing");
  const title = document.getElementById("simTitle");
  const sub = document.getElementById("simSub");
  const c1 = document.getElementById("simChip1");
  const c2 = document.getElementById("simChip2");
  const c3 = document.getElementById("simChip3");
  const btns = document.getElementById("simBtns");

  pill.classList.remove("done");
  let pct = 6;
  simTimer = setInterval(() => {
    pct += 8;
    if (pct >= 100) {
      pct = 100;
      clearInterval(simTimer);
      simTimer = null;
      pill.classList.add("done");
      ring.textContent = "✓";
      title.textContent = "Dönüşüm Hazır · 0 AI İzi · 0 GPS";
      sub.textContent = "44 çıktı üretildi · Tüm formatlar doğrulandı";
      c1.className = "s-chip done";
      c1.textContent = "✓ WebP";
      c2.className = "s-chip done";
      c2.textContent = "✓ Kamera JPG";
      c3.className = "s-chip done";
      c3.textContent = "✓ Ek Formatlar";
      btns.innerHTML = `<span style="color:#b8f335;font-weight:700">${hhIcon("folder")} Ana Klasörü Aç</span> · <span>${hhIcon("archive")} Toplu ZIP</span> · <span>${hhIcon("report")} Rapor</span>`;
      return;
    }
    ring.textContent = `${pct}%`;
    title.textContent = "Tam Paket Toplu İşleniyor";
    sub.textContent = `Vaka ${Math.min(22, Math.ceil((pct / 100) * 22))}/22 · AI/C2PA izleri temizleniyor…`;
    if (pct < 40) {
      c1.className = "s-chip active";
      c1.textContent = "● WebP";
      c2.className = "s-chip";
      c2.textContent = "○ Kamera JPG";
      c3.className = "s-chip";
      c3.textContent = "○ Ek Formatlar";
    } else if (pct < 75) {
      c1.className = "s-chip done";
      c1.textContent = "✓ WebP";
      c2.className = "s-chip active";
      c2.textContent = "● Kamera JPG";
    } else {
      c2.className = "s-chip done";
      c2.textContent = "✓ Kamera JPG";
      c3.className = "s-chip active";
      c3.textContent = "● Ek Formatlar";
    }
    btns.innerHTML = `<span>${hhIcon("bolt")} İşini bölmeden çalışmaya devam et</span>`;
  }, 140);
});

// Hotkey recorder in Step 2
document.getElementById("guideHotkeyBtn").addEventListener("click", () => {
  state.recordingHotkey = true;
  document.getElementById("guideHotkeyBtn").textContent = "Tuşlara bas…";
});

window.addEventListener("keydown", async (e) => {
  if (!state.recordingHotkey) return;
  e.preventDefault();
  if (e.key === "Escape") {
    state.recordingHotkey = false;
    renderStep2();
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
  const saved = await window.hhStudio.saveSettings({ hotkey: parts.join("+") });
  state = { ...state, ...saved };
  renderAll();
});

(async () => {
  const initial = await window.hhStudio.getSettings();
  if (initial) state = { ...state, ...initial };
  renderAll();
})();
