/* Nakkaş — Android WebView UI (wheel, advisor, profiles, jobs). Engine: photo-engine.js (window.HHEngine). */
(function () {
  "use strict";
  const E = window.HHEngine;
  const Bridge = window.AndroidBridge || null;
  const $ = (id) => document.getElementById(id);
  const ZIP_NAME = "Nakkas-Paket.zip";
  const LS = { state: "nakkas.state.v1", profiles: "nakkas.profiles.v1", recents: "nakkas.recents.v1" };
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* quota */ } };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // ------------------------------------------------------------ model
  const SECTORS = [
    { id: "all", label: "Tümü", title: "Hepsini Toplu Yap", sub: "Seçili halkalar + formatlar tek pakette", color: "#B8F335", fg: "#141A05", icon: "all" },
    { id: "split", label: "Yan Yana", title: "Yan Yana Ayır", sub: "Birleşik kareyi Before / After böler", color: "#1B56FF", fg: "#fff", icon: "split" },
    { id: "cms_webp", label: "CMS WebP", title: "Site / CMS WebP", sub: "≤780 KB WebP + kamera EXIF", color: "#F03226", fg: "#fff", icon: "webp" },
    { id: "camera_jpg", label: "Kamera", title: "Kamera + EXIF JPG", sub: "Canon · Sony · Nikon, 6–12 ay", color: "#0E8A68", fg: "#fff", icon: "camera" },
    { id: "combined_jpg", label: "Birleşik", title: "Birleşik / Tekil Koru", sub: "Bölmeden temiz JPG", color: "#08B6F6", fg: "#071924", icon: "combined" },
    { id: "audit_zip", label: "Denetim", title: "AI & GPS Denetle", sub: "Yalnızca tarama + rapor", color: "#636B78", fg: "#fff", icon: "audit" },
    { id: "all_9_formats", label: "9 Format", title: "Danışman & 9 Format", sub: "Tüm halkalar + 9 formatın hepsi", color: "#00E1FF", fg: "#051B22", icon: "formats" },
  ];
  const SOLO = { split: ["split"], cms_webp: ["split", "cms_webp"], camera_jpg: ["split", "camera_jpg"], combined_jpg: ["combined_jpg"], audit_zip: ["audit_zip"] };
  const USAGE = [
    { id: "web_cms", label: "Web / CMS", icon: "globe", stages: ["split", "cms_webp", "audit_zip"], extras: ["avif"], fit: "keep", note: "Site galerisi için ≤780 KB WebP + AVIF; EXIF kamera imzası, AI/GPS izi yok." },
    { id: "social_ads", label: "Instagram / Sosyal", icon: "phone", stages: ["split", "camera_jpg", "audit_zip"], extras: ["png"], fit: "cover", note: "4:5 dikey kadraj, kamera EXIF'li JPG + kayıpsız PNG." },
    { id: "print_archive", label: "Baskı / Klinik Arşiv", icon: "printer", stages: ["split", "audit_zip"], extras: ["png", "tiff", "pdf"], fit: "keep", note: "Arşiv için PNG + sıkıştırmasız TIFF + tek sayfa PDF." },
    { id: "whatsapp_consult", label: "E-Posta / Sunum", icon: "chat", stages: ["split", "camera_jpg", "combined_jpg", "audit_zip"], extras: ["pdf"], fit: "keep", note: "Danışana gönderim: JPG, birleşik kare ve PDF." },
    { id: "all_formats_9", label: "Hepsi (9 Format)", icon: "widget", stages: E.ALL_STAGE_IDS, extras: E.ALL_EXTRA_FORMATS, fit: "keep", note: "Tüm halkalar ve 9 formatın tamamı tek ZIP'te." },
  ];
  const FORMATS = [
    { id: "webp", stage: "cms_webp", sub: "CMS" }, { id: "jpg", stage: "camera_jpg", sub: "EXIF" },
    { id: "png", sub: "Kayıpsız" }, { id: "avif", sub: "Yeni nesil" }, { id: "tiff", sub: "Baskı" }, { id: "bmp", sub: "Ham" },
    { id: "ico", sub: "16–256" }, { id: "gif", sub: "256 renk" }, { id: "pdf", sub: "Sunum" },
  ];

  const saved = load(LS.state, {});
  const state = {
    sector: SECTORS.some((s) => s.id === saved.sector) ? saved.sector : "all",
    usage: saved.usage ?? "web_cms",
    stages: new Set(saved.stages || USAGE[0].stages),
    extras: new Set(saved.extras || USAGE[0].extras),
    fit: ["keep", "cover", "square"].includes(saved.fit) ? saved.fit : "keep",
    busy: false, pendingShared: [],
  };
  const persist = () => store(LS.state, { sector: state.sector, usage: state.usage, stages: [...state.stages], extras: [...state.extras], fit: state.fit });

  function jobConfig(sectorId) {
    const fitMode = state.fit;
    if (sectorId === "all_9_formats") return { stages: [...E.ALL_STAGE_IDS], extraFormats: [...E.ALL_EXTRA_FORMATS], fitMode };
    if (sectorId === "all") return { stages: E.ALL_STAGE_IDS.filter((s) => state.stages.has(s)), extraFormats: E.ALL_EXTRA_FORMATS.filter((f) => state.extras.has(f)), fitMode };
    return { stages: SOLO[sectorId], extraFormats: [], fitMode };
  }

  // ------------------------------------------------------------ wheel (geometry from win-app hud.js)
  const CX = 300, CY = 300, R_IN = 123, R_OUT = 236, SPAN = 360 / 7, GAP = 1.9, START = -142;
  const polar = (r, deg) => ({ x: CX + r * Math.cos((deg * Math.PI) / 180), y: CY + r * Math.sin((deg * Math.PI) / 180) });
  const f2 = (p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`;
  function sectorPath(startDeg, endDeg, corner) {
    const s = startDeg + GAP / 2, e = endDeg - GAP / 2;
    const dOut = Math.min((e - s) * 0.28, (corner / R_OUT) * (180 / Math.PI));
    const dIn = Math.min((e - s) * 0.28, (corner / R_IN) * (180 / Math.PI));
    const pad = Math.min(corner, (R_OUT - R_IN) * 0.28);
    return [
      `M ${f2(polar(R_OUT - pad, s))}`, `Q ${f2(polar(R_OUT, s))} ${f2(polar(R_OUT, s + dOut))}`,
      `A ${R_OUT} ${R_OUT} 0 0 1 ${f2(polar(R_OUT, e - dOut))}`, `Q ${f2(polar(R_OUT, e))} ${f2(polar(R_OUT - pad, e))}`,
      `L ${f2(polar(R_IN + pad, e))}`, `Q ${f2(polar(R_IN, e))} ${f2(polar(R_IN, e - dIn))}`,
      `A ${R_IN} ${R_IN} 0 0 0 ${f2(polar(R_IN, s + dIn))}`, `Q ${f2(polar(R_IN, s))} ${f2(polar(R_IN + pad, s))}`, "Z",
    ].join(" ");
  }
  const medallion = (c) => `background: radial-gradient(120% 70% at 50% 0%, rgba(255,255,255,.55), rgba(255,255,255,0) 55%), linear-gradient(165deg, color-mix(in srgb, ${c} 62%, #fff) 0%, ${c} 52%, color-mix(in srgb, ${c} 68%, #000) 100%); box-shadow: 0 6px 18px color-mix(in srgb, ${c} 55%, transparent), inset 0 1px 0 rgba(255,255,255,.55), inset 0 -2px 4px rgba(0,0,0,.22);`;

  function buildWheel() {
    const defs = [], groups = [];
    SECTORS.forEach((sec, i) => {
      const mid = START + i * SPAN;
      // rim ▶ sits in the trailing outer corner so it never covers the label on the mid-line
      const badge = polar(156, mid), label = polar(208, mid), rim = polar(R_OUT - 6, mid + SPAN / 2 - 10);
      const dir = polar(14, mid);
      defs.push(`<radialGradient id="wg${i}" cx="300" cy="300" r="${R_OUT}" gradientUnits="userSpaceOnUse"><stop offset="0.5" stop-color="${sec.color}" stop-opacity="0"/><stop offset="1" stop-color="${sec.color}" stop-opacity=".22"/></radialGradient>`);
      groups.push(`<g class="wedge-group" data-id="${sec.id}" data-dx="${(dir.x - CX).toFixed(2)}" data-dy="${(dir.y - CY).toFixed(2)}" tabindex="0" role="button" aria-label="${esc(sec.title)}" style="--active-rim:${sec.color}">
        <path class="wedge" d="${sectorPath(mid - SPAN / 2, mid + SPAN / 2, 11.5)}"/>
        <path d="${sectorPath(mid - SPAN / 2, mid + SPAN / 2, 11.5)}" fill="url(#wg${i})" pointer-events="none"/>
        <foreignObject x="${(badge.x - 35.5).toFixed(2)}" y="${(badge.y - 35.5).toFixed(2)}" width="71" height="71" pointer-events="none">
          <div xmlns="http://www.w3.org/1999/xhtml" class="sector-badge" style="${medallion(sec.color)} color:${sec.fg}">${hhIcon("w-" + sec.icon, "ico-" + sec.icon)}</div>
        </foreignObject>
        <text class="wedge-label" x="${label.x.toFixed(2)}" y="${(label.y + 5).toFixed(2)}">${esc(sec.label)}</text>
        <g class="rim-node" data-run="1"><circle cx="${rim.x.toFixed(2)}" cy="${rim.y.toFixed(2)}" r="13" fill="${sec.color}"/><text x="${rim.x.toFixed(2)}" y="${(rim.y + 4.5).toFixed(2)}" text-anchor="middle" font-size="12" fill="${sec.fg}">▶</text></g>
      </g>`);
    });
    $("wheel").innerHTML = `<defs>${defs.join("")}</defs><circle class="guide-ring" cx="300" cy="300" r="113"/>${groups.join("")}`;
    let last = { id: null, t: 0 };
    $("wheel").addEventListener("click", (ev) => {
      const g = ev.target.closest(".wedge-group");
      if (!g) return;
      const now = Date.now();
      const double = last.id === g.dataset.id && now - last.t < 420;
      last = { id: g.dataset.id, t: now };
      if (ev.target.closest("[data-run]") && g.classList.contains("active")) return pickAndRun();
      focusSector(g.dataset.id);
      if (double) pickAndRun();
    });
    $("wheel").addEventListener("keydown", (ev) => {
      const g = ev.target.closest(".wedge-group");
      if (g && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); g.dataset.id === state.sector ? pickAndRun() : focusSector(g.dataset.id); }
    });
  }

  function focusSector(id) {
    const changed = id !== state.sector;
    state.sector = id;
    persist();
    document.querySelectorAll(".wedge-group").forEach((g) => {
      const on = g.dataset.id === id;
      g.classList.toggle("active", on);
      g.setAttribute("aria-pressed", on);
      g.style.transform = on ? `translate(${g.dataset.dx}px, ${g.dataset.dy}px) scale(1.035)` : "";
      if (on) g.parentNode.appendChild(g); // paint on top
    });
    const sec = SECTORS.find((s) => s.id === id);
    $("hubIcon").innerHTML = `<span class="sector-badge hub-badge" style="${medallion(sec.color)} color:${sec.fg}; width:46px; height:46px">${hhIcon("w-" + sec.icon, "ico-" + sec.icon)}</span>`;
    $("hubTitle").textContent = sec.title;
    const cfg = jobConfig(id);
    $("hubSub").textContent = id === "all" ? `${cfg.stages.length} halka · ${cfg.extraFormats.length} ekstra format` : sec.sub;
    if (changed) { const h = $("hub"); h.classList.remove("hub-swap"); void h.offsetWidth; h.classList.add("hub-swap"); }
  }

  // ------------------------------------------------------------ advisor
  function renderAdvisor() {
    $("useTabs").innerHTML = USAGE.map((u) => `<button role="tab" data-u="${u.id}" aria-selected="${state.usage === u.id}">${hhIcon(u.icon)}${esc(u.label)}</button>`).join("");
    const u = USAGE.find((x) => x.id === state.usage);
    $("useNote").textContent = u ? u.note : "Özel seçim: formatları aşağıdan aç/kapat.";
    $("formatGrid").innerHTML = FORMATS.map((f) => {
      const on = f.stage ? state.stages.has(f.stage) : state.extras.has(f.id);
      return `<button class="chip" data-f="${f.id}" aria-pressed="${on}">${f.id.toUpperCase()}<small>${f.sub}</small></button>`;
    }).join("");
    document.querySelectorAll("#fitSeg button").forEach((b) => b.setAttribute("aria-checked", b.dataset.fit === state.fit));
    focusSector(state.sector);
  }
  function applyUsage(u) {
    state.usage = u.id;
    state.stages = new Set(u.stages);
    state.extras = new Set(u.extras);
    state.fit = u.fit;
    state.sector = u.id === "all_formats_9" ? "all_9_formats" : "all";
    persist();
    renderAdvisor();
  }

  // ------------------------------------------------------------ profiles & recents
  function renderProfiles() {
    const list = load(LS.profiles, []);
    $("profiles").innerHTML = list.length ? list.map((p, i) => `<button class="chip" data-p="${i}">${esc(p.name)}<small>${p.stages.length} halka · ${p.extras.length} format · ${p.fit}</small><span class="x" data-del="${i}" aria-label="Sil">✕</span></button>`).join("") : `<p class="empty">Henüz profil yok. Ayarlarını adlandırıp kaydet.</p>`;
  }
  function renderRecents() {
    const list = load(LS.recents, []);
    $("recents").innerHTML = list.length ? list.map((r) => `<li><div><b>${esc(r.title)}</b><br><span>${new Date(r.at).toLocaleString("tr-TR")} · ${r.sources} kaynak → ${r.outputs} çıktı</span></div><span>${r.ai} AI · ${r.gps} GPS<br>temizlendi</span></li>`).join("") : `<li class="empty">Henüz iş yok.</li>`;
  }

  // ------------------------------------------------------------ run pipeline
  function pickAndRun() {
    if (state.busy) return;
    if (state.pendingShared.length) return runFiles(state.pendingShared.splice(0));
    $("picker").value = "";
    $("picker").click();
  }

  async function runFiles(files) {
    if (state.busy || !files.length) return;
    state.busy = true;
    hideBanner();
    const sec = SECTORS.find((s) => s.id === state.sector);
    $("progress").hidden = false;
    $("progTitle").textContent = sec.title;
    const prog = (p, m) => { $("progBar").style.width = p + "%"; $("progMsg").textContent = m; };
    try {
      prog(1, "Dosyalar okunuyor");
      const inputs = [];
      // File has a native .bytes() method in Chromium 132+, so test for Blob, not .bytes
      for (const f of files) inputs.push(f instanceof Blob ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : f);
      const res = await E.runJob(inputs, jobConfig(state.sector), prog);
      prog(99, "Kaydediliyor");
      const saveRes = await saveZip(res.zip, ZIP_NAME);
      if (!saveRes.ok) throw new Error(saveRes.error || "Kaydedilemedi");
      const s = res.summary;
      const recents = load(LS.recents, []);
      recents.unshift({ at: Date.now(), title: sec.title, sources: s.source_images, outputs: s.total_outputs, ai: s.source_ai_hits_removed, gps: s.source_gps_tags_removed });
      store(LS.recents, recents.slice(0, 10));
      renderRecents();
      showResult(s, saveRes.savedPath, res.zip.length);
    } catch (e) {
      toast(e.message || String(e), true);
    } finally {
      $("progress").hidden = true;
      state.busy = false;
    }
  }

  function showResult(s, path, size) {
    $("resStats").innerHTML = [
      [s.total_outputs, "çıktı dosyası"], [s.paired_cases, "Before / After vaka"],
      [s.source_ai_hits_removed, "AI izi silindi"], [s.source_gps_tags_removed, "GPS etiketi silindi"],
      [`${s.output_ai_hits} / ${s.output_gps_tags}`, "çıktıda AI / GPS"], [(size / 1048576).toFixed(1) + " MB", ZIP_NAME],
    ].map(([b, t]) => `<div><b>${esc(b)}</b><span>${esc(t)}</span></div>`).join("");
    $("resPath").textContent = "Kaydedildi: " + path;
    $("resNotes").innerHTML = [...s.notes, ...s.skipped_files.map((x) => "Atlandı: " + x)].map((n) => `<li>${esc(n)}</li>`).join("");
    $("resShare").hidden = !Bridge;
    $("result").hidden = false;
  }

  const b64 = (bytes) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(",") + 1));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(new Blob([bytes]));
  });
  function fromB64(s) {
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function saveZip(bytes, name) {
    if (!Bridge) { // desktop browser preview
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      return { ok: true, savedPath: "İndirilenler/" + name };
    }
    const CHUNK = 3 * 1024 * 1024; // keep each bridge string ~4 MB
    if (bytes.length <= CHUNK) return JSON.parse(Bridge.saveAndShareFile(await b64(bytes), name, "application/zip", false));
    Bridge.saveBegin();
    for (let o = 0; o < bytes.length; o += CHUNK) {
      if (!Bridge.saveChunk(await b64(bytes.subarray(o, o + CHUNK)))) throw new Error("Geçici dosyaya yazılamadı");
    }
    return JSON.parse(Bridge.saveFinish(name, "application/zip", false));
  }

  // ------------------------------------------------------------ shared intents (ACTION_SEND / SEND_MULTIPLE)
  window.hhOnShared = function (n) {
    if (!Bridge || !n) return;
    const files = [];
    for (let i = 0; i < n; i++) {
      try { const s = JSON.parse(Bridge.readPendingShare(i)); if (s && s.base64) files.push({ name: s.name, bytes: fromB64(s.base64) }); } catch (_) { /* skip unreadable */ }
    }
    Bridge.clearPendingShares();
    if (!files.length) return;
    state.pendingShared = files;
    $("shareText").textContent = `${files.length} paylaşılan dosya hazır → ${SECTORS.find((s) => s.id === state.sector).title}`;
    $("shareBanner").hidden = false;
  };
  function hideBanner() { $("shareBanner").hidden = true; }

  // ------------------------------------------------------------ guide
  const GUIDE = [
    ["Nerede Kullanacaksın?", "Önce kullanım yerini seç: Web / CMS, Instagram, Baskı, E-Posta veya Hepsi. Nakkaş halkaları, 9 formatı ve kadrajı senin için ayarlar."],
    ["Dilimli Çark & Tuş Önizleme", "Çarktaki bir dilime bir kez dokun, merkezde ne yapacağını gör. Çift dokun veya merkeze dokun → fotoğraf/ZIP seçilir ve hemen uygulanır."],
    ["3 Hızlı Kullanım Yolu", "1) Büyük “Fotoğraf / ZIP Seç & Uygula” tuşu. 2) Galeriden “Paylaş → Nakkaş”. 3) Hafıza profiline dokun, sonra merkeze dokun."],
    ["Canlı Kapsül & Hafızaya Kaydet", "İlerleme kapsülü canlı akar; bitince ZIP İndirilenler/Nakkas-Outputs klasörüne kaydedilir ve tek dokunuşla paylaşılır. Ayarlarını profil olarak sakla."],
  ];
  let gStep = 0;
  function renderGuide() {
    $("guideSteps").innerHTML = GUIDE.map(([t, p], i) => `<li class="${i === gStep ? "on" : ""}"><h3><b>${i + 1}</b>${esc(t)}</h3><p>${esc(p)}</p></li>`).join("");
    $("guideDots").innerHTML = GUIDE.map((_, i) => `<i class="${i === gStep ? "on" : ""}"></i>`).join("");
    $("guidePrev").disabled = gStep === 0;
    $("guideNext").textContent = gStep === GUIDE.length - 1 ? "Başla" : "İleri";
  }

  // ------------------------------------------------------------ misc UI
  let toastTimer;
  function toast(msg, err) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.toggle("err", !!err);
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, err ? 5000 : 2600);
  }

  /** Android back button: close the top-most layer; false → let the Activity handle it. */
  window.hhBack = function () {
    if (!$("guide").hidden) { $("guide").hidden = true; return true; }
    if (!$("result").hidden) { $("result").hidden = true; return true; }
    if (!$("shareBanner").hidden) { state.pendingShared = []; hideBanner(); return true; }
    return false;
  };

  function wire() {
    $("hub").addEventListener("click", pickAndRun);
    $("cta").addEventListener("click", pickAndRun);
    $("picker").addEventListener("change", (e) => runFiles([...e.target.files]));
    $("useTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-u]"); if (b) applyUsage(USAGE.find((u) => u.id === b.dataset.u)); });
    $("formatGrid").addEventListener("click", (e) => {
      const b = e.target.closest("[data-f]");
      if (!b) return;
      const f = FORMATS.find((x) => x.id === b.dataset.f);
      const set = f.stage ? state.stages : state.extras, key = f.stage || f.id;
      set.has(key) ? set.delete(key) : set.add(key);
      state.usage = "custom";
      state.sector = "all";
      persist();
      renderAdvisor();
    });
    $("fitSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-fit]"); if (b) { state.fit = b.dataset.fit; persist(); renderAdvisor(); } });
    $("profileSave").addEventListener("click", () => {
      const name = $("profileName").value.trim() || `Profil ${load(LS.profiles, []).length + 1}`;
      const list = load(LS.profiles, []).filter((p) => p.name !== name);
      list.unshift({ name, sector: state.sector, usage: state.usage, stages: [...state.stages], extras: [...state.extras], fit: state.fit });
      store(LS.profiles, list.slice(0, 12));
      $("profileName").value = "";
      renderProfiles();
      toast(`“${name}” hafızaya kaydedildi`);
    });
    $("profiles").addEventListener("click", (e) => {
      const list = load(LS.profiles, []);
      const del = e.target.closest("[data-del]");
      if (del) { list.splice(+del.dataset.del, 1); store(LS.profiles, list); renderProfiles(); return; }
      const b = e.target.closest("[data-p]");
      if (!b) return;
      const p = list[+b.dataset.p];
      Object.assign(state, { sector: p.sector, usage: p.usage, stages: new Set(p.stages), extras: new Set(p.extras), fit: p.fit });
      persist();
      renderAdvisor();
      toast(`“${p.name}” yüklendi — merkeze dokun`);
    });
    $("resClose").addEventListener("click", () => { $("result").hidden = true; });
    $("resShare").addEventListener("click", () => { if (Bridge && !Bridge.shareLastSaved()) toast("Paylaşılacak dosya yok", true); });
    $("shareGo").addEventListener("click", () => runFiles(state.pendingShared.splice(0)));
    $("shareDrop").addEventListener("click", () => { state.pendingShared = []; hideBanner(); });
    $("guideBtn").addEventListener("click", () => { gStep = 0; renderGuide(); $("guide").hidden = false; });
    $("guideClose").addEventListener("click", () => { $("guide").hidden = true; });
    $("guidePrev").addEventListener("click", () => { gStep = Math.max(0, gStep - 1); renderGuide(); });
    $("guideNext").addEventListener("click", () => { if (gStep === GUIDE.length - 1) { $("guide").hidden = true; return; } gStep++; renderGuide(); });
    $("checkUpdBtn").addEventListener("click", () => {
      if (Bridge && Bridge.checkUpdatesManual) { toast("Güncellemeler denetleniyor…"); Bridge.checkUpdatesManual(); }
      else toast("Sürüm güncel (v1.0.2)");
    });
    $("updateGo").addEventListener("click", () => {
      if (Bridge && Bridge.openUpdateDownload && state.updateUrl) Bridge.openUpdateDownload(state.updateUrl);
    });
    $("updateDrop").addEventListener("click", () => { $("updateBanner").hidden = true; });
  }

  window.hhOnUpdate = function (info) {
    if (!info) return;
    if (info.error) { toast("Güncelleme sunucusuna ulaşılamadı", true); return; }
    if (info.hasUpdate && info.url) {
      state.updateUrl = info.url;
      $("updateText").textContent = `Yeni sürüm geldi: Nakkaş v${info.latestVersion}`;
      $("updateBanner").hidden = false;
    } else {
      toast(`✓ Sürüm güncel (v${info.latestVersion || "1.0.2"})`);
    }
  };

  buildWheel();
  wire();
  renderAdvisor();
  renderProfiles();
  renderRecents();
  if (!localStorage.getItem("nakkas.guided")) { localStorage.setItem("nakkas.guided", "1"); renderGuide(); $("guide").hidden = false; }
  if (Bridge) { const n = Bridge.getPendingShareCount(); if (n > 0) window.hhOnShared(n); }
})();
