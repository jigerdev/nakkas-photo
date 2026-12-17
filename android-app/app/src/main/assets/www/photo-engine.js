/*
 * Nakkaş — offline photo engine (UMD: browser global `HHEngine` + Node `require`).
 * Pure binary helpers (ZIP, EXIF/TIFF, BMP, TIFF, PNG, ICO, GIF, PDF, marker scan, split detection)
 * run anywhere; runJob() needs a browser/WebView (createImageBitmap + <canvas>).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HHEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const BRAND_NAME = "Nakkas Studio";
  const SITE_DOMAIN = "nakkas.studio";
  const CMS_MAX_BYTES = 780 * 1024;
  const MAX_EDGE = 1600;
  const ALL_STAGE_IDS = ["split", "cms_webp", "camera_jpg", "combined_jpg", "audit_zip"];
  const ALL_EXTRA_FORMATS = ["png", "avif", "tiff", "bmp", "ico", "gif", "pdf"];
  const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;
  const te = new TextEncoder();
  const td = new TextDecoder();

  // ---------------------------------------------------------------- bytes
  function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  function ascii(s) { return te.encode(String(s).replace(/[^\x20-\x7e]/g, "")); }
  function latin1(bytes, start, end) {
    let s = "";
    for (let i = start; i < end; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(end, i + 0x8000)));
    return s;
  }
  const be16 = (b, o) => (b[o] << 8) | b[o + 1];
  const le16 = (b, o) => b[o] | (b[o + 1] << 8);
  const le32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  function put16(b, o, v) { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; }
  function put32(b, o, v) { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255; }
  function putBE32(b, o, v) { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes, start = 0, end = bytes.length) {
    let c = 0xffffffff;
    for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // ---------------------------------------------------------------- deflate (CompressionStream / Node zlib)
  async function streamBytes(bytes, Ctor, fmt) {
    const s = new Blob([bytes]).stream().pipeThrough(new Ctor(fmt));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  function nodeZlib() {
    try { return typeof process !== "undefined" && process.versions && process.versions.node ? require("zlib") : null; } catch (_) { return null; }
  }
  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== "undefined") {
      try { return await streamBytes(bytes, DecompressionStream, "deflate-raw"); } catch (e) { if (!nodeZlib()) throw e; }
    }
    const z = nodeZlib();
    if (!z) throw new Error("deflate-raw desteklenmiyor");
    return new Uint8Array(z.inflateRawSync(bytes));
  }
  async function deflateRaw(bytes) {
    if (typeof CompressionStream !== "undefined") {
      try { return await streamBytes(bytes, CompressionStream, "deflate-raw"); } catch (_) { /* fall through */ }
    }
    const z = nodeZlib();
    return z ? new Uint8Array(z.deflateRawSync(bytes)) : null;
  }

  // ---------------------------------------------------------------- ZIP reader / writer
  function safeZipName(raw) {
    const name = raw.replace(/\\/g, "/");
    if (!name || name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return null;
    const parts = name.split("/");
    if (parts.some((p) => p === "..")) return null;
    return parts.filter((p) => p && p !== ".").join("/");
  }

  async function readZip(bytes) {
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (le32(bytes, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("Geçersiz ZIP (EOCD yok)");
    const count = le16(bytes, eocd + 10);
    let p = le32(bytes, eocd + 16);
    const entries = [];
    const rejected = [];
    for (let i = 0; i < count; i++) {
      if (le32(bytes, p) !== 0x02014b50) throw new Error("Bozuk ZIP merkez dizini");
      const flags = le16(bytes, p + 8);
      const method = le16(bytes, p + 10);
      const csize = le32(bytes, p + 20);
      const usize = le32(bytes, p + 24);
      const nlen = le16(bytes, p + 28);
      const xlen = le16(bytes, p + 30);
      const clen = le16(bytes, p + 32);
      const lho = le32(bytes, p + 42);
      const rawName = flags & 0x800 ? td.decode(bytes.subarray(p + 46, p + 46 + nlen)) : latin1(bytes, p + 46, p + 46 + nlen);
      p += 46 + nlen + xlen + clen;
      if (rawName.endsWith("/")) continue;
      const name = safeZipName(rawName);
      if (!name) { rejected.push(rawName); continue; }
      if (flags & 1) { rejected.push(rawName + " (şifreli)"); continue; }
      if (le32(bytes, lho) !== 0x04034b50) throw new Error("Bozuk ZIP yerel başlık");
      const start = lho + 30 + le16(bytes, lho + 26) + le16(bytes, lho + 28);
      const comp = bytes.subarray(start, start + csize);
      let data;
      if (method === 0) data = comp.slice();
      else if (method === 8) data = await inflateRaw(comp);
      else { rejected.push(rawName + " (yöntem " + method + ")"); continue; }
      if (data.length !== usize) throw new Error("ZIP boyut uyuşmazlığı: " + name);
      entries.push({ name, data });
    }
    return { entries, rejected };
  }

  function dosDateTime(d) {
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { time, date };
  }

  async function writeZip(files, opts = {}) {
    const when = dosDateTime(opts.date || new Date());
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const f of files) {
      const name = te.encode(f.name);
      const data = typeof f.data === "string" ? te.encode(f.data) : f.data;
      const crc = crc32(data);
      let method = 0;
      let body = data;
      if (opts.compress !== false && data.length > 64) {
        const d = await deflateRaw(data);
        if (d && d.length < data.length) { method = 8; body = d; }
      }
      const lh = new Uint8Array(30 + name.length);
      put32(lh, 0, 0x04034b50); put16(lh, 4, 20); put16(lh, 6, 0x800); put16(lh, 8, method);
      put16(lh, 10, when.time); put16(lh, 12, when.date); put32(lh, 14, crc);
      put32(lh, 18, body.length); put32(lh, 22, data.length); put16(lh, 26, name.length);
      lh.set(name, 30);
      const ch = new Uint8Array(46 + name.length);
      put32(ch, 0, 0x02014b50); put16(ch, 4, 20); put16(ch, 6, 20); put16(ch, 8, 0x800); put16(ch, 10, method);
      put16(ch, 12, when.time); put16(ch, 14, when.date); put32(ch, 16, crc);
      put32(ch, 20, body.length); put32(ch, 24, data.length); put16(ch, 28, name.length);
      put32(ch, 42, offset);
      ch.set(name, 46);
      locals.push(lh, body);
      centrals.push(ch);
      offset += lh.length + body.length;
    }
    const cd = concat(centrals);
    const end = new Uint8Array(22);
    put32(end, 0, 0x06054b50); put16(end, 8, files.length); put16(end, 10, files.length);
    put32(end, 12, cd.length); put32(end, 16, offset);
    return concat([...locals, cd, end]);
  }

  // ---------------------------------------------------------------- TIFF / EXIF
  const T = { ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5, UNDEFINED: 7 };
  const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };

  function encodeValue(type, value) {
    if (type === T.ASCII) { const a = ascii(value); const b = new Uint8Array(a.length + 1); b.set(a); return b; }
    if (type === T.UNDEFINED) return value instanceof Uint8Array ? value : ascii(value);
    const vals = Array.isArray(value) && type !== T.RATIONAL ? value : type === T.RATIONAL && !Array.isArray(value[0]) ? [value] : Array.isArray(value) ? value : [value];
    const b = new Uint8Array(vals.length * TYPE_SIZE[type]);
    vals.forEach((v, i) => {
      if (type === T.SHORT) put16(b, i * 2, v);
      else if (type === T.LONG) put32(b, i * 4, v);
      else { put32(b, i * 8, v[0]); put32(b, i * 8 + 4, v[1]); }
    });
    return b;
  }

  /** Little-endian TIFF: ifd0 entries, optional ExifIFD entries, optional tail bytes (TIFF strip). */
  function buildTiff(ifd0, exif, tail) {
    const enc = (list) => list.slice().sort((a, b) => a.tag - b.tag).map((e) => {
      const bytes = e.ptr ? new Uint8Array(4) : encodeValue(e.type, e.value);
      return { tag: e.tag, type: e.ptr ? T.LONG : e.type, count: e.ptr ? 1 : bytes.length / TYPE_SIZE[e.type], bytes, ptr: e.ptr };
    });
    const blockSize = (list) => 6 + 12 * list.length + list.reduce((s, e) => s + (e.bytes.length > 4 ? e.bytes.length + (e.bytes.length & 1) : 0), 0);
    const i0 = enc(exif ? [...ifd0, { tag: 0x8769, ptr: "exif" }] : ifd0);
    const ie = exif ? enc(exif) : null;
    const off0 = 8;
    const offExif = off0 + blockSize(i0);
    const offTail = offExif + (ie ? blockSize(ie) : 0);
    const out = new Uint8Array(offTail + (tail ? tail.length : 0));
    out.set([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
    const writeIfd = (list, at) => {
      put16(out, at, list.length);
      let data = at + 2 + 12 * list.length + 4;
      list.forEach((e, i) => {
        const p = at + 2 + i * 12;
        put16(out, p, e.tag); put16(out, p + 2, e.type); put32(out, p + 4, e.count);
        if (e.ptr) put32(out, p + 8, e.ptr === "exif" ? offExif : offTail);
        else if (e.bytes.length <= 4) out.set(e.bytes, p + 8);
        else { put32(out, p + 8, data); out.set(e.bytes, data); data += e.bytes.length + (e.bytes.length & 1); }
      });
    };
    writeIfd(i0, off0);
    if (ie) writeIfd(ie, offExif);
    if (tail) out.set(tail, offTail);
    return out;
  }

  function parseTiff(b) {
    const le = b[0] === 0x49;
    const r16 = (o) => (le ? le16(b, o) : be16(b, o));
    const r32 = (o) => (le ? le32(b, o) : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
    const readIfd = (at) => {
      const tags = {};
      if (at + 2 > b.length) return tags;
      const n = r16(at);
      for (let i = 0; i < n; i++) {
        const p = at + 2 + i * 12;
        const tag = r16(p), type = r16(p + 2), count = r32(p + 4);
        const size = (TYPE_SIZE[type] || 1) * count;
        const vo = size <= 4 ? p + 8 : r32(p + 8);
        if (vo + size > b.length) continue;
        let v;
        if (type === T.ASCII) v = latin1(b, vo, vo + count).replace(/\0+$/, "");
        else if (type === T.SHORT) v = count === 1 ? r16(vo) : Array.from({ length: count }, (_, k) => r16(vo + 2 * k));
        else if (type === T.LONG) v = count === 1 ? r32(vo) : Array.from({ length: count }, (_, k) => r32(vo + 4 * k));
        else if (type === T.RATIONAL) v = [r32(vo), r32(vo + 4)];
        else v = b.subarray(vo, vo + size);
        tags[tag] = v;
      }
      return tags;
    };
    const ifd0 = readIfd(r32(4));
    const exif = ifd0[0x8769] ? readIfd(ifd0[0x8769]) : {};
    const gps = ifd0[0x8825] ? readIfd(ifd0[0x8825]) : null;
    return { ifd0, exif, gps };
  }

  // ---------------------------------------------------------------- camera profiles & deterministic schedule
  const CAMERA_PROFILES = [
    { make: "Canon", model: "Canon EOS R5", lensMake: "Canon", lensModel: "RF24-105mm F4 L IS USM", software: "Firmware Version 1.8.1", focal: 85, fNumbers: [4, 4.5, 5, 5.6], exposures: [[1, 125], [1, 160], [1, 200]], isos: [100, 125, 160, 200, 250] },
    { make: "SONY", model: "ILCE-7M4", lensMake: "SONY", lensModel: "FE 24-70mm F2.8 GM II", software: "ILCE-7M4 v3.01", focal: 70, fNumbers: [3.5, 4, 4.5, 5], exposures: [[1, 125], [1, 160], [1, 200]], isos: [100, 125, 160, 200] },
    { make: "NIKON CORPORATION", model: "NIKON Z 7_2", lensMake: "NIKON", lensModel: "NIKKOR Z 24-70mm f/4 S", software: "Ver.01.60", focal: 70, fNumbers: [4, 4.5, 5, 5.6], exposures: [[1, 125], [1, 160], [1, 200]], isos: [64, 100, 125, 160] },
  ];

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(seed) {
    return function () {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
  const randInt = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
  const DAY = 86400000;

  function clinicTime(d, rng) {
    const out = new Date(d.getTime());
    if (out.getDay() === 0) out.setDate(out.getDate() - 1);
    out.setHours(randInt(rng, 9, 17), randInt(rng, 0, 59), randInt(rng, 0, 59), 0);
    return out;
  }

  /** Deterministic per case key: same key + same `now` day => same camera & dates. Before = After − 6..12 months. */
  function caseSchedule(caseKey, now) {
    const ref = now ? new Date(now) : new Date();
    ref.setHours(12, 0, 0, 0);
    const rng = mulberry32(hashStr(caseKey));
    const camera = pick(rng, CAMERA_PROFILES);
    const monthsAfter = randInt(rng, 6, 12);
    const after = clinicTime(new Date(ref.getTime() - randInt(rng, 10, 110) * DAY), rng);
    const b = new Date(after.getTime());
    b.setDate(Math.min(b.getDate(), 26));
    b.setMonth(b.getMonth() - monthsAfter);
    b.setDate(b.getDate() + (monthsAfter === 12 ? randInt(rng, 0, 4) : randInt(rng, -4, 0))); // jitter never leaves 6..12 months
    const before = clinicTime(b, rng);
    return { camera, monthsAfter, before, after, rng };
  }

  function exifDate(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  /** Camera EXIF TIFF block — never contains GPS IFD or AI tags. */
  function buildCameraExif({ camera, date, width, height, rng }) {
    const r = rng || mulberry32(hashStr(camera.model + exifDate(date)));
    const fn = pick(r, camera.fNumbers);
    const dt = exifDate(date);
    const ifd0 = [
      { tag: 0x010f, type: T.ASCII, value: camera.make },
      { tag: 0x0110, type: T.ASCII, value: camera.model },
      { tag: 0x0112, type: T.SHORT, value: [1] },
      { tag: 0x011a, type: T.RATIONAL, value: [300, 1] },
      { tag: 0x011b, type: T.RATIONAL, value: [300, 1] },
      { tag: 0x0128, type: T.SHORT, value: [2] },
      { tag: 0x0131, type: T.ASCII, value: camera.software },
      { tag: 0x0132, type: T.ASCII, value: dt },
      { tag: 0x013b, type: T.ASCII, value: BRAND_NAME },
      { tag: 0x8298, type: T.ASCII, value: `Copyright (c) ${date.getFullYear()} ${BRAND_NAME} (${SITE_DOMAIN}). All rights reserved.` },
    ];
    const exif = [
      { tag: 0x829a, type: T.RATIONAL, value: pick(r, camera.exposures) },
      { tag: 0x829d, type: T.RATIONAL, value: [Math.round(fn * 10), 10] },
      { tag: 0x8827, type: T.SHORT, value: [pick(r, camera.isos)] },
      { tag: 0x9000, type: T.UNDEFINED, value: "0232" },
      { tag: 0x9003, type: T.ASCII, value: dt },
      { tag: 0x9004, type: T.ASCII, value: dt },
      { tag: 0x920a, type: T.RATIONAL, value: [camera.focal * 10, 10] },
      { tag: 0xa001, type: T.SHORT, value: [1] },
      { tag: 0xa002, type: T.LONG, value: [width >>> 0] },
      { tag: 0xa003, type: T.LONG, value: [height >>> 0] },
      { tag: 0xa433, type: T.ASCII, value: camera.lensMake },
      { tag: 0xa434, type: T.ASCII, value: camera.lensModel },
    ];
    return buildTiff(ifd0, exif, null);
  }

  // ---------------------------------------------------------------- JPEG / WebP container surgery
  /** Rebuild JPEG keeping only decode-critical segments; optional new APP1 Exif. */
  function rewriteJpeg(jpeg, tiff) {
    if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error("JPEG değil");
    const keep = [];
    let p = 2;
    while (p + 4 <= jpeg.length) {
      if (jpeg[p] !== 0xff) throw new Error("Bozuk JPEG segmenti");
      const m = jpeg[p + 1];
      if (m === 0xff) { p++; continue; }
      if (m === 0xda) break;
      const len = be16(jpeg, p + 2);
      const isMeta = (m >= 0xe0 && m <= 0xef) || m === 0xfe;
      if (!isMeta) keep.push(jpeg.subarray(p, p + 2 + len));
      p += 2 + len;
    }
    const parts = [new Uint8Array([0xff, 0xd8])];
    if (tiff) {
      const seg = new Uint8Array(4 + 6 + tiff.length);
      seg[0] = 0xff; seg[1] = 0xe1; seg[2] = (seg.length - 2) >> 8; seg[3] = (seg.length - 2) & 255;
      seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);
      seg.set(tiff, 10);
      parts.push(seg);
    }
    return concat([...parts, ...keep, jpeg.subarray(p)]);
  }
  const stripJpegMetadata = (jpeg) => rewriteJpeg(jpeg, null);
  const injectJpegExif = (jpeg, tiff) => rewriteJpeg(jpeg, tiff);

  function riffChunks(webp) {
    if (latin1(webp, 0, 4) !== "RIFF" || latin1(webp, 8, 12) !== "WEBP") throw new Error("WebP değil");
    const chunks = [];
    let p = 12;
    while (p + 8 <= webp.length) {
      const id = latin1(webp, p, p + 4);
      const size = le32(webp, p + 4);
      chunks.push({ id, data: webp.subarray(p + 8, p + 8 + size) });
      p += 8 + size + (size & 1);
    }
    return chunks;
  }
  function webpDims(chunks) {
    const vp8 = chunks.find((c) => c.id === "VP8 ");
    if (vp8) return { w: le16(vp8.data, 6) & 0x3fff, h: le16(vp8.data, 8) & 0x3fff, alpha: chunks.some((c) => c.id === "ALPH") };
    const l = chunks.find((c) => c.id === "VP8L");
    if (l) {
      const bits = le32(l.data, 1);
      return { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1, alpha: !!((bits >>> 28) & 1) };
    }
    throw new Error("WebP bitstream yok");
  }
  function chunk(id, data) {
    const h = new Uint8Array(8);
    h.set(ascii(id));
    put32(h, 4, data.length);
    return data.length & 1 ? concat([h, data, new Uint8Array(1)]) : concat([h, data]);
  }
  /** Insert RIFF `EXIF` chunk (VP8X extended container), dropping any old EXIF/XMP. */
  function injectWebpExif(webp, tiff) {
    let chunks = riffChunks(webp).filter((c) => c.id !== "EXIF" && c.id !== "XMP ");
    let vp8x = chunks.find((c) => c.id === "VP8X");
    if (!vp8x) {
      const d = webpDims(chunks);
      const data = new Uint8Array(10);
      data[0] = d.alpha ? 0x10 : 0;
      put16(data, 4, (d.w - 1) & 0xffff); data[6] = ((d.w - 1) >>> 16) & 255;
      put16(data, 7, (d.h - 1) & 0xffff); data[9] = ((d.h - 1) >>> 16) & 255;
      vp8x = { id: "VP8X", data };
      chunks = [vp8x, ...chunks];
    } else {
      vp8x.data = vp8x.data.slice();
    }
    vp8x.data[0] = (vp8x.data[0] & ~0x04) | 0x08;
    chunks.push({ id: "EXIF", data: tiff });
    const body = concat(chunks.map((c) => chunk(c.id, c.data)));
    const head = new Uint8Array(12);
    head.set(ascii("RIFF")); put32(head, 4, body.length + 4); head.set(ascii("WEBP"), 8);
    return concat([head, body]);
  }

  /** Locate EXIF TIFF blocks inside JPEG APP1 / WebP EXIF / PNG eXIf. */
  function findExifBlocks(b) {
    const out = [];
    try {
      if (b[0] === 0xff && b[1] === 0xd8) {
        let p = 2;
        while (p + 4 <= b.length && b[p] === 0xff && b[p + 1] !== 0xda) {
          const len = be16(b, p + 2);
          if (b[p + 1] === 0xe1 && latin1(b, p + 4, p + 10) === "Exif\0\0") out.push(b.subarray(p + 10, p + 2 + len));
          p += 2 + len;
        }
      } else if (latin1(b, 0, 4) === "RIFF") {
        for (const c of riffChunks(b)) if (c.id === "EXIF") out.push(latin1(c.data, 0, 6) === "Exif\0\0" ? c.data.subarray(6) : c.data);
      } else if (b[0] === 0x89 && latin1(b, 1, 4) === "PNG") {
        let p = 8;
        while (p + 8 <= b.length) {
          const len = (be16(b, p) << 16 >>> 0) + be16(b, p + 2);
          if (latin1(b, p + 4, p + 8) === "eXIf") out.push(b.subarray(p + 8, p + 8 + len));
          p += 12 + len;
        }
      }
    } catch (_) { /* malformed container: text scan still runs */ }
    return out;
  }

  // ---------------------------------------------------------------- AI / GPS marker scanner
  const AI_MARKERS = [
    ["c2pa", /c2pa/gi], ["jumbf", /jumbf|jumb/g], ["c2pa-claim", /c2cl|c2as/g],
    ["Midjourney", /midjourney/gi], ["Stable Diffusion", /stable\s*diffusion/gi], ["DALL-E", /dall[-_\s]?e[\s\-_0-9]/gi],
    ["Adobe Firefly", /adobe\s*firefly/gi], ["ComfyUI", /comfyui/gi], ["GPT-4o", /gpt-4o|gpt-image/gi],
    ["ChatGPT", /chatgpt/gi], ["SynthID", /synthid/gi], ["trainedAlgorithmicMedia", /trainedalgorithmicmedia/gi],
    ["Photoshop", /photoshop/gi],
  ];
  const GPS_TEXT = /GPSInfo|GPSLatitude|GPSLongitude/g;

  function scanMarkers(bytes) {
    const text = latin1(bytes, 0, bytes.length);
    const ai = [];
    for (const [id, re] of AI_MARKERS) {
      const m = text.match(re);
      if (m) ai.push({ id, count: m.length });
    }
    let gps = (text.match(GPS_TEXT) || []).length;
    for (const block of findExifBlocks(bytes)) {
      try { if (parseTiff(block).ifd0[0x8825] !== undefined) gps++; } catch (_) { /* ignore */ }
    }
    return { ai, aiCount: ai.reduce((s, a) => s + a.count, 0), gpsCount: gps };
  }

  // ---------------------------------------------------------------- side-by-side split detection
  function luma(d, i) { return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; }

  /** Like imaging.py: wide (w/h ≥ 1.22) → find divider in 35..65 % X (white/black gutter run, else strongest vertical edge, else centre). */
  function findSplitX(img) {
    const { width: w, height: h, data } = img;
    if (h <= 0 || w / h < 1.22) return null;
    const x0 = Math.floor(w * 0.35), x1 = Math.ceil(w * 0.65);
    const step = Math.max(1, Math.floor(h / 200));
    const rows = [];
    for (let y = 0; y < h; y += step) rows.push(y);
    const mean = new Float64Array(w), std = new Float64Array(w), edge = new Float64Array(w);
    for (let x = x0 - 1; x <= x1; x++) {
      let s = 0, s2 = 0, e = 0;
      for (const y of rows) {
        const l = luma(data, (y * w + x) * 4);
        s += l; s2 += l * l;
        if (x > 0) e += Math.abs(l - luma(data, (y * w + x - 1) * 4));
      }
      mean[x] = s / rows.length;
      std[x] = Math.sqrt(Math.max(0, s2 / rows.length - mean[x] * mean[x]));
      edge[x] = e / rows.length;
    }
    const mid = w / 2;
    // gutter runs
    let best = null;
    for (let x = x0; x <= x1; x++) {
      const isG = (c) => std[c] < 8 && (mean[c] > 236 || mean[c] < 14);
      if (!isG(x)) continue;
      let e = x;
      while (e + 1 <= x1 && isG(e + 1)) e++;
      const run = { cut0: x, cut1: e + 1, kind: "gutter" };
      if (!best || Math.abs((x + e + 1) / 2 - mid) < Math.abs((best.cut0 + best.cut1) / 2 - mid)) best = run;
      x = e;
    }
    if (best) return best;
    const sorted = Array.from(edge.subarray(x0, x1 + 1)).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] || 0;
    let bx = -1, bs = 0;
    for (let x = x0; x <= x1; x++) {
      const s = edge[x] * (1 - 0.5 * Math.abs(x - mid) / (0.15 * w));
      if (s > bs) { bs = s; bx = x; }
    }
    if (bx > 0 && edge[bx] > Math.max(12, 3 * median)) return { cut0: bx, cut1: bx, kind: "edge" };
    const m = Math.floor(mid);
    return { cut0: m, cut1: m, kind: "center" };
  }

  /** Equal-width Before (left) / After (right) rectangles around the cut. */
  function splitRects(width, split) {
    const half = Math.max(2, Math.min(split.cut0, width - split.cut1));
    return { before: { x: 0, w: half }, after: { x: width - half, w: half } };
  }

  // ---------------------------------------------------------------- naming / pairing
  const TR = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", İ: "i", Ö: "o", Ş: "s", Ü: "u" };
  function slugify(s) {
    return String(s).replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => TR[c]).normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/-{2,}/g, "-");
  }
  const BEFORE_WORDS = new Set(["before", "oncesi", "once", "pre", "bfr"]);
  const AFTER_WORDS = new Set(["after", "sonrasi", "sonra", "post", "aft"]);
  function detectRole(path) {
    const base = path.split("/").pop().replace(/\.[^.]+$/, "");
    const tokens = slugify(base).split("-").filter(Boolean);
    let role = null;
    const rest = tokens.filter((t) => {
      if (!role && BEFORE_WORDS.has(t)) { role = "before"; return false; }
      if (!role && AFTER_WORDS.has(t)) { role = "after"; return false; }
      return true;
    });
    const dir = path.includes("/") ? slugify(path.slice(0, path.lastIndexOf("/"))) : "";
    const key = [dir, rest.join("-") || slugify(base) || "gorsel"].filter(Boolean).join("--");
    return { role, key, slug: (rest.join("-") || slugify(base) || "gorsel").slice(0, 48) };
  }
  /** Group inputs into paired cases (before+after by name) and single items. */
  function groupInputs(items) {
    const byKey = new Map();
    items.forEach((it) => {
      const r = detectRole(it.name);
      if (!byKey.has(r.key)) byKey.set(r.key, { key: r.key, slug: r.slug, before: [], after: [], single: [] });
      byKey.get(r.key)[r.role || "single"].push(it);
    });
    const cases = [];
    for (const g of byKey.values()) {
      const n = Math.min(g.before.length, g.after.length);
      for (let i = 0; i < n; i++) cases.push({ key: g.key + (i ? "-" + i : ""), slug: g.slug + (i ? "-" + (i + 1) : ""), paired: true, before: g.before[i], after: g.after[i] });
      [...g.before.slice(n), ...g.after.slice(n), ...g.single].forEach((it, i) => cases.push({ key: g.key + "#" + it.name, slug: g.slug + (i ? "-" + (i + 1) : ""), paired: false, single: it }));
    }
    return cases;
  }

  // ---------------------------------------------------------------- pixel helpers
  function cropImageData(img, x, y, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4);
    return { width: w, height: h, data: out };
  }
  /** Area-average resize (downscale) / nearest (upscale). */
  function resizeImageData(img, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    const sx = img.width / w, sy = img.height / h;
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
      for (let x = 0; x < w; x++) {
        const xa = Math.floor(x * sx), xb = Math.max(xa + 1, Math.floor((x + 1) * sx));
        let r = 0, g = 0, b = 0, a = 0, n = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = xa; xx < xb; xx++) {
          const i = (yy * img.width + xx) * 4;
          r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; a += img.data[i + 3]; n++;
        }
        const o = (y * w + x) * 4;
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
      }
    }
    return { width: w, height: h, data: out };
  }
  function squareCover(img) {
    const s = Math.min(img.width, img.height);
    return cropImageData(img, Math.floor((img.width - s) / 2), Math.floor((img.height - s) * 0.45), s, s);
  }

  // ---------------------------------------------------------------- BMP / TIFF / PNG / ICO / GIF / PDF encoders
  function encodeBMP(img) {
    const { width: w, height: h, data } = img;
    const row = (w * 3 + 3) & ~3;
    const out = new Uint8Array(54 + row * h);
    out[0] = 0x42; out[1] = 0x4d; put32(out, 2, out.length); put32(out, 10, 54);
    put32(out, 14, 40); put32(out, 18, w); put32(out, 22, h); put16(out, 26, 1); put16(out, 28, 24);
    put32(out, 34, row * h); put32(out, 38, 2835); put32(out, 42, 2835);
    for (let y = 0; y < h; y++) {
      let o = 54 + (h - 1 - y) * row, i = y * w * 4;
      for (let x = 0; x < w; x++, i += 4) { out[o++] = data[i + 2]; out[o++] = data[i + 1]; out[o++] = data[i]; }
    }
    return out;
  }

  function encodeTIFF(img) {
    const { width: w, height: h, data } = img;
    const rgb = new Uint8Array(w * h * 3);
    for (let i = 0, o = 0; i < data.length; i += 4) { rgb[o++] = data[i]; rgb[o++] = data[i + 1]; rgb[o++] = data[i + 2]; }
    return buildTiff([
      { tag: 256, type: T.LONG, value: [w] }, { tag: 257, type: T.LONG, value: [h] },
      { tag: 258, type: T.SHORT, value: [8, 8, 8] }, { tag: 259, type: T.SHORT, value: [1] },
      { tag: 262, type: T.SHORT, value: [2] }, { tag: 273, ptr: "tail" },
      { tag: 277, type: T.SHORT, value: [3] }, { tag: 278, type: T.LONG, value: [h] },
      { tag: 279, type: T.LONG, value: [rgb.length] }, { tag: 282, type: T.RATIONAL, value: [300, 1] },
      { tag: 283, type: T.RATIONAL, value: [300, 1] }, { tag: 284, type: T.SHORT, value: [1] },
      { tag: 296, type: T.SHORT, value: [2] }, { tag: 305, type: T.ASCII, value: "Nakkas" },
    ], null, rgb);
  }

  function adler32(b) {
    let a = 1, c = 0;
    for (let i = 0; i < b.length; i++) { a = (a + b[i]) % 65521; c = (c + a) % 65521; }
    return ((c << 16) | a) >>> 0;
  }
  /** zlib stream with stored (uncompressed) deflate blocks — sync, dependency-free. */
  function zlibStored(raw) {
    const blocks = Math.max(1, Math.ceil(raw.length / 65535));
    const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
    out[0] = 0x78; out[1] = 0x01;
    let o = 2;
    for (let i = 0; i < blocks; i++) {
      const s = i * 65535, len = Math.min(65535, raw.length - s);
      out[o] = i === blocks - 1 ? 1 : 0; put16(out, o + 1, len); put16(out, o + 3, ~len & 0xffff);
      out.set(raw.subarray(s, s + len), o + 5);
      o += 5 + len;
    }
    putBE32(out, o, adler32(raw));
    return out;
  }
  function pngChunk(type, data) {
    const c = new Uint8Array(12 + data.length);
    putBE32(c, 0, data.length); c.set(ascii(type), 4); c.set(data, 8);
    putBE32(c, 8 + data.length, crc32(c, 4, 8 + data.length));
    return c;
  }
  function encodePNG(img) {
    const { width: w, height: h, data } = img;
    const raw = new Uint8Array((w * 4 + 1) * h);
    for (let y = 0; y < h; y++) raw.set(data.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
    const ihdr = new Uint8Array(13);
    putBE32(ihdr, 0, w); putBE32(ihdr, 4, h); ihdr[8] = 8; ihdr[9] = 6;
    return concat([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk("IHDR", ihdr), pngChunk("IDAT", zlibStored(raw)), pngChunk("IEND", new Uint8Array(0))]);
  }

  const ICO_SIZES = [16, 32, 48, 64, 128, 256];
  function encodeICO(img) {
    const sq = squareCover(img);
    const pngs = ICO_SIZES.map((s) => encodePNG(resizeImageData(sq, s, s)));
    const head = new Uint8Array(6 + 16 * pngs.length);
    put16(head, 2, 1); put16(head, 4, pngs.length);
    let off = head.length;
    pngs.forEach((p, i) => {
      const e = 6 + i * 16, s = ICO_SIZES[i];
      head[e] = s & 255; head[e + 1] = s & 255; put16(head, e + 4, 1); put16(head, e + 6, 32);
      put32(head, e + 8, p.length); put32(head, e + 12, off);
      off += p.length;
    });
    return concat([head, ...pngs]);
  }

  /** Median-cut 256-colour palette over a 15-bit histogram. */
  function quantize(img) {
    const hist = new Uint32Array(32768);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) hist[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++;
    const colors = [];
    for (let k = 0; k < 32768; k++) if (hist[k]) colors.push(k);
    const ch = (k, c) => (k >> (10 - 5 * c)) & 31;
    const boxOf = (cs) => {
      const lo = [31, 31, 31], hi = [0, 0, 0];
      let n = 0;
      for (const k of cs) { for (let c = 0; c < 3; c++) { const v = ch(k, c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } n += hist[k]; }
      return { cs, lo, hi, n };
    };
    const boxes = [boxOf(colors)];
    while (boxes.length < 256) {
      let bi = -1, bscore = 0;
      boxes.forEach((b, i) => {
        if (b.cs.length < 2) return;
        const score = Math.max(b.hi[0] - b.lo[0], b.hi[1] - b.lo[1], b.hi[2] - b.lo[2]) * Math.log2(b.n + 1);
        if (score > bscore) { bscore = score; bi = i; }
      });
      if (bi < 0) break;
      const b = boxes[bi];
      const spans = [0, 1, 2].map((c) => b.hi[c] - b.lo[c]);
      const c = spans.indexOf(Math.max(...spans));
      b.cs.sort((x, y) => ch(x, c) - ch(y, c));
      let acc = 0, cut = 1;
      for (let i = 0; i < b.cs.length - 1; i++) { acc += hist[b.cs[i]]; if (acc >= b.n / 2) { cut = i + 1; break; } cut = i + 1; }
      boxes.splice(bi, 1, boxOf(b.cs.slice(0, cut)), boxOf(b.cs.slice(cut)));
    }
    const palette = new Uint8Array(256 * 3);
    boxes.forEach((b, i) => {
      let r = 0, g = 0, bl = 0;
      for (const k of b.cs) { const n = hist[k]; r += ch(k, 0) * n; g += ch(k, 1) * n; bl += ch(k, 2) * n; }
      palette[i * 3] = Math.round((r / b.n) * 8.226); palette[i * 3 + 1] = Math.round((g / b.n) * 8.226); palette[i * 3 + 2] = Math.round((bl / b.n) * 8.226);
    });
    const cache = new Int16Array(32768).fill(-1);
    const idx = new Uint8Array(d.length / 4);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
      if (cache[k] < 0) {
        let best = 0, bd = Infinity;
        for (let j = 0; j < boxes.length; j++) {
          const dr = palette[j * 3] - d[i], dg = palette[j * 3 + 1] - d[i + 1], db = palette[j * 3 + 2] - d[i + 2];
          const dd = dr * dr + dg * dg + db * db;
          if (dd < bd) { bd = dd; best = j; }
        }
        cache[k] = best;
      }
      idx[p] = cache[k];
    }
    return { palette, idx };
  }

  function lzwEncode(idx) {
    const out = [];
    let block = new Uint8Array(255), bl = 0, acc = 0, nbits = 0;
    const flushByte = (v) => { block[bl++] = v; if (bl === 255) { out.push(255, ...block); bl = 0; } };
    let size = 9, next = 258, gen = 1;
    const stamp = new Uint32Array(4096 * 256), code = new Uint16Array(4096 * 256);
    const emit = (c) => { acc |= c << nbits; nbits += size; while (nbits >= 8) { flushByte(acc & 255); acc >>>= 8; nbits -= 8; } };
    emit(256);
    let prefix = idx[0];
    for (let i = 1; i < idx.length; i++) {
      const k = idx[i], key = prefix * 256 + k;
      if (stamp[key] === gen) { prefix = code[key]; continue; }
      emit(prefix);
      if (next === 4096) { emit(256); size = 9; next = 258; gen++; }
      else { if (next >= 1 << size) size++; stamp[key] = gen; code[key] = next++; }
      prefix = k;
    }
    emit(prefix);
    emit(257);
    if (nbits > 0) flushByte(acc & 255);
    if (bl) out.push(bl, ...block.subarray(0, bl));
    out.push(0);
    return Uint8Array.from(out);
  }

  function encodeGIF(img) {
    const { palette, idx } = quantize(img);
    const head = new Uint8Array(13 + 768 + 10 + 1);
    head.set(ascii("GIF89a"));
    put16(head, 6, img.width); put16(head, 8, img.height); head[10] = 0xf7;
    head.set(palette, 13);
    let o = 13 + 768;
    head[o] = 0x2c; put16(head, o + 5, img.width); put16(head, o + 7, img.height);
    head[o + 10] = 8;
    return concat([head, lzwEncode(idx), new Uint8Array([0x3b])]);
  }

  /** PDF-1.4 single page sized to pixels with the cleaned JPEG as /DCTDecode XObject. */
  function encodePDF(jpeg, w, h) {
    const parts = [];
    const offsets = [];
    let len = 0;
    const add = (x) => { const b = typeof x === "string" ? te.encode(x) : x; parts.push(b); len += b.length; };
    add("%PDF-1.4\n%\xC2\xB5\xC2\xB6\n");
    const obj = (n, body, stream) => {
      offsets[n] = len;
      add(`${n} 0 obj\n${body}\n`);
      if (stream) { add("stream\n"); add(stream); add("\nendstream\n"); }
      add("endobj\n");
    };
    const content = te.encode(`q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`);
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
    obj(5, `<< /Length ${content.length} >>`, content);
    obj(6, `<< /Title (${BRAND_NAME} Clinical Visual) /Author (${BRAND_NAME}) /Creator (Nakkas Android) /Producer (${SITE_DOMAIN}) >>`);
    const xref = len;
    let x = "xref\n0 7\n0000000000 65535 f \n";
    for (let n = 1; n <= 6; n++) x += String(offsets[n]).padStart(10, "0") + " 00000 n \n";
    add(x + `trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return concat(parts);
  }

  // ---------------------------------------------------------------- browser pipeline (WebView only)
  const FIT = { keep: null, cover: [1200, 1500], square: [1200, 1200] };

  async function decodeImage(bytes) {
    const blob = new Blob([bytes]);
    try { return await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch (_) { /* fallback */ }
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      return im;
    } finally { URL.revokeObjectURL(url); }
  }

  /** Draw a source rect into a fresh canvas (strips 100 % of container metadata). */
  function renderClean(src, rect, fitMode, lockSize) {
    let tw, th;
    const target = lockSize || FIT[fitMode];
    let sx = rect.x, sy = rect.y, sw = rect.w, sh = rect.h;
    if (target) {
      [tw, th] = target;
      const scale = Math.max(tw / sw, th / sh);
      const cw = tw / scale, chh = th / scale;
      sx += (sw - cw) / 2; sy += (sh - chh) * 0.45; sw = cw; sh = chh;
    } else {
      const s = Math.min(1, MAX_EDGE / Math.max(sw, sh));
      tw = Math.max(2, Math.round(sw * s) & ~1); th = Math.max(2, Math.round(sh * s) & ~1);
    }
    const c = document.createElement("canvas");
    c.width = tw; c.height = th;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.fillRect(0, 0, tw, th);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(src, sx, sy, sw, sh, 0, 0, tw, th);
    return c;
  }

  function canvasBytes(canvas, mime, q) {
    return new Promise((resolve, reject) => canvas.toBlob(async (b) => {
      if (!b) return reject(new Error(mime + " kodlanamadı"));
      resolve({ type: b.type, bytes: new Uint8Array(await b.arrayBuffer()) });
    }, mime, q));
  }

  async function webpWithinBudget(canvas, budget) {
    let c = canvas;
    for (let attempt = 0; attempt < 4; attempt++) {
      const first = await canvasBytes(c, "image/webp", 0.92);
      if (first.type !== "image/webp") throw new Error("WebP kodlayıcı yok");
      if (first.bytes.length <= budget) return { bytes: first.bytes, q: 0.92, canvas: c };
      let lo = 0.4, hi = 0.92, best = null;
      for (let i = 0; i < 6; i++) {
        const q = (lo + hi) / 2;
        const r = await canvasBytes(c, "image/webp", q);
        if (r.bytes.length <= budget) { best = { bytes: r.bytes, q, canvas: c }; lo = q; } else hi = q;
      }
      if (best) return best;
      const n = document.createElement("canvas");
      n.width = Math.round(c.width * 0.85) & ~1; n.height = Math.round(c.height * 0.85) & ~1;
      n.getContext("2d").drawImage(c, 0, 0, n.width, n.height);
      c = n;
    }
    throw new Error("WebP 780 KB altına indirilemedi");
  }

  const pixels = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height);

  async function extraFormat(fmt, canvas, notes) {
    switch (fmt) {
      case "png": return { ext: "png", bytes: (await canvasBytes(canvas, "image/png")).bytes };
      case "avif": {
        const r = await canvasBytes(canvas, "image/avif", 0.82);
        if (r.type === "image/avif") return { ext: "avif", bytes: r.bytes };
        notes.add("AVIF: Bu cihazın WebView kodlayıcısı AVIF desteklemiyor → kayıpsız PNG olarak 04-format-avif/ içine yazıldı.");
        return { ext: "png", bytes: (await canvasBytes(canvas, "image/png")).bytes };
      }
      case "tiff": return { ext: "tiff", bytes: encodeTIFF(pixels(canvas)) };
      case "bmp": return { ext: "bmp", bytes: encodeBMP(pixels(canvas)) };
      case "ico": return { ext: "ico", bytes: encodeICO(pixels(canvas)) };
      case "gif": return { ext: "gif", bytes: encodeGIF(pixels(canvas)) };
      case "pdf": {
        const j = stripJpegMetadata((await canvasBytes(canvas, "image/jpeg", 0.92)).bytes);
        return { ext: "pdf", bytes: encodePDF(j, canvas.width, canvas.height) };
      }
      default: throw new Error("Bilinmeyen format " + fmt);
    }
  }

  /**
   * files: [{name, bytes}], cfg: {stages, extraFormats, fitMode, now}, onProgress(pct, msg)
   * → {zip: Uint8Array, summary, records, notes}
   */
  async function runJob(files, cfg, onProgress) {
    const progress = onProgress || (() => {});
    const stages = new Set(cfg.stages || ALL_STAGE_IDS);
    const extras = (cfg.extraFormats || []).filter((f) => ALL_EXTRA_FORMATS.includes(f));
    const fitMode = cfg.fitMode || "keep";
    const out = [];
    const records = [];
    const skipped = [];
    const notes = new Set();
    const used = new Set();
    const uniq = (path) => {
      let p = path, n = 2;
      while (used.has(p)) p = path.replace(/(\.[^.]+)$/, `-${n++}$1`);
      used.add(p);
      return p;
    };

    // 1. expand ZIPs
    const items = [];
    for (const f of files) {
      if (/\.zip$/i.test(f.name) || (f.bytes[0] === 0x50 && f.bytes[1] === 0x4b)) {
        try {
          const z = await readZip(f.bytes);
          z.rejected.forEach((r) => skipped.push(`${f.name}:${r} (güvensiz yol reddedildi)`));
          z.entries.filter((e) => IMAGE_EXT.test(e.name) && !/(^|\/)(__MACOSX|\.)/.test(e.name)).forEach((e) => items.push({ name: e.name, bytes: e.data }));
        } catch (e) { skipped.push(`${f.name}: ${e.message}`); }
      } else items.push({ name: f.name.replace(/^.*[\\/]/, ""), bytes: f.bytes });
    }
    if (!items.length) throw new Error("İşlenecek görsel bulunamadı");

    // 2. scan sources
    let srcAi = 0, srcGps = 0;
    const scans = new Map();
    items.forEach((it) => { const s = scanMarkers(it.bytes); scans.set(it, s); srcAi += s.aiCount; srcGps += s.gpsCount; });

    const imageStages = ["cms_webp", "camera_jpg", "combined_jpg"].some((s) => stages.has(s)) || extras.length > 0 || stages.has("split");
    const cases = imageStages ? groupInputs(items) : [];
    let pairedCases = 0, singles = 0;

    const emitShot = async (canvas, c, role, src, sched) => {
      const date = role === "before" ? sched.before : sched.after;
      const base = role === "single" ? c.slug : `${c.slug}-${role}`;
      const rec = (path, bytes, fmt, exifOn) => {
        out.push({ name: path, data: bytes });
        records.push({ case_id: c.slug, role, source_rel: src.name, output_rel: path, format: fmt, paired: role !== "single",
          source_ai_traces: scans.get(src).ai.map((a) => a.id), source_gps: scans.get(src).gpsCount,
          make: exifOn ? sched.camera.make : null, model: exifOn ? sched.camera.model : null,
          date_time_original: exifOn ? exifDate(date) : null, months_after: role === "after" ? sched.monthsAfter : null,
          width: canvas.width, height: canvas.height, size_kb: Math.round(bytes.length / 102.4) / 10 });
      };
      const tiff = (cv) => buildCameraExif({ camera: sched.camera, date, width: cv.width, height: cv.height, rng: sched.rng });
      if (stages.has("cms_webp")) {
        const w = await webpWithinBudget(canvas, CMS_MAX_BYTES);
        rec(uniq(`01-cms-webp/${base}.webp`), injectWebpExif(w.bytes, tiff(w.canvas)), "webp", true);
      }
      if (stages.has("camera_jpg")) {
        const j = await canvasBytes(canvas, "image/jpeg", 0.92);
        rec(uniq(`02-kamera-jpg/${base}.jpg`), injectJpegExif(j.bytes, tiff(canvas)), "jpg", true);
      }
      for (const fmt of extras) {
        const r = await extraFormat(fmt, canvas, notes);
        rec(uniq(`04-format-${fmt}/${base}.${r.ext}`), r.bytes, fmt, false);
      }
    };

    for (let ci = 0; ci < cases.length; ci++) {
      const c = cases[ci];
      const sched = caseSchedule(c.key, cfg.now);
      progress(Math.round((ci / cases.length) * 90), `${ci + 1}/${cases.length} · ${c.slug}`);
      try {
        if (c.paired) {
          pairedCases++;
          const bImg = await decodeImage(c.before.bytes);
          const bCanvas = renderClean(bImg, { x: 0, y: 0, w: bImg.width, h: bImg.height }, fitMode);
          const aImg = await decodeImage(c.after.bytes);
          const aCanvas = renderClean(aImg, { x: 0, y: 0, w: aImg.width, h: aImg.height }, fitMode, [bCanvas.width, bCanvas.height]);
          await emitShot(bCanvas, c, "before", c.before, sched);
          await emitShot(aCanvas, c, "after", c.after, sched);
          if (stages.has("combined_jpg")) {
            for (const [role, im, src] of [["before", bImg, c.before], ["after", aImg, c.after]]) {
              const cv = renderClean(im, { x: 0, y: 0, w: im.width, h: im.height }, "keep");
              const j = await canvasBytes(cv, "image/jpeg", 0.92);
              const path = uniq(`03-birlesik-jpg/${c.slug}-${role}.jpg`);
              out.push({ name: path, data: injectJpegExif(j.bytes, buildCameraExif({ camera: sched.camera, date: role === "before" ? sched.before : sched.after, width: cv.width, height: cv.height, rng: sched.rng })) });
              records.push({ case_id: c.slug, role: "combined", source_rel: src.name, output_rel: path, format: "jpg", paired: true, source_ai_traces: scans.get(src).ai.map((a) => a.id), source_gps: scans.get(src).gpsCount, make: sched.camera.make, model: sched.camera.model, date_time_original: exifDate(role === "before" ? sched.before : sched.after), months_after: null, width: cv.width, height: cv.height, size_kb: Math.round(j.bytes.length / 102.4) / 10 });
            }
          }
          [bImg, aImg].forEach((i) => i.close && i.close());
        } else {
          const src = c.single;
          const im = await decodeImage(src.bytes);
          const full = { x: 0, y: 0, w: im.width, h: im.height };
          let split = null;
          if (stages.has("split") && im.width / im.height >= 1.22) {
            const probe = renderClean(im, full, "keep");
            const small = probe.width > 600 ? (() => { const s = document.createElement("canvas"); s.width = 600; s.height = Math.round(probe.height * 600 / probe.width); s.getContext("2d").drawImage(probe, 0, 0, s.width, s.height); return s; })() : probe;
            const found = findSplitX(pixels(small));
            if (found) {
              const k = im.width / small.width;
              split = splitRects(im.width, { cut0: Math.round(found.cut0 * k), cut1: Math.round(found.cut1 * k) });
            }
          }
          if (split) {
            pairedCases++;
            const bCanvas = renderClean(im, { x: split.before.x, y: 0, w: split.before.w, h: im.height }, fitMode);
            const aCanvas = renderClean(im, { x: split.after.x, y: 0, w: split.after.w, h: im.height }, fitMode, [bCanvas.width, bCanvas.height]);
            await emitShot(bCanvas, c, "before", src, sched);
            await emitShot(aCanvas, c, "after", src, sched);
          } else {
            singles++;
            if (["cms_webp", "camera_jpg"].some((s) => stages.has(s)) || extras.length) await emitShot(renderClean(im, full, fitMode), c, "single", src, sched);
          }
          if (stages.has("combined_jpg")) {
            const cv = renderClean(im, full, "keep");
            const j = await canvasBytes(cv, "image/jpeg", 0.92);
            const path = uniq(`03-birlesik-jpg/${c.slug}.jpg`);
            out.push({ name: path, data: injectJpegExif(j.bytes, buildCameraExif({ camera: sched.camera, date: sched.after, width: cv.width, height: cv.height, rng: sched.rng })) });
            records.push({ case_id: c.slug, role: "combined", source_rel: src.name, output_rel: path, format: "jpg", paired: !!split, source_ai_traces: scans.get(src).ai.map((a) => a.id), source_gps: scans.get(src).gpsCount, make: sched.camera.make, model: sched.camera.model, date_time_original: exifDate(sched.after), months_after: null, width: cv.width, height: cv.height, size_kb: Math.round(j.bytes.length / 102.4) / 10 });
          }
          if (im.close) im.close();
        }
      } catch (e) {
        skipped.push(`${c.slug}: ${e.message}`);
      }
    }

    // 3. audit every output
    progress(92, "AI & GPS denetimi");
    let outAi = 0, outGps = 0;
    const byName = new Map(out.map((f) => [f.name, f.data]));
    records.forEach((r) => {
      const s = scanMarkers(byName.get(r.output_rel));
      r.output_ai = s.aiCount; r.output_gps = s.gpsCount;
      r.verified = s.aiCount === 0 && s.gpsCount === 0;
      outAi += s.aiCount; outGps += s.gpsCount;
    });

    const summary = {
      generated_at: new Date().toISOString(), brand: BRAND_NAME, site: SITE_DOMAIN,
      stages: [...stages], extra_formats: extras, fit_mode: fitMode,
      source_images: items.length, total_outputs: records.length, paired_cases: pairedCases, unpaired_items: singles,
      source_ai_hits_removed: srcAi, source_gps_tags_removed: srcGps, output_ai_hits: outAi, output_gps_tags: outGps,
      skipped_files: skipped, notes: [...notes],
      source_audit: items.map((it) => ({ file: it.name, ai: scans.get(it).ai, gps: scans.get(it).gpsCount })),
    };
    const reports = buildReports(summary, records, out);
    progress(96, "ZIP paketleniyor");
    const zip = await writeZip([...out, ...reports]);
    progress(100, "Hazır");
    return { zip, summary, records };
  }

  function buildReports(summary, records, out) {
    const md = [
      `# ${BRAND_NAME} — Before / After Görsel Dönüşüm Raporu (Android)`, "",
      `- **Tarih:** ${summary.generated_at}`,
      `- **Toplam Kaynak:** ${summary.source_images} · **Çıktı:** ${summary.total_outputs} (${summary.paired_cases} Before/After vaka, ${summary.unpaired_items} tekil)`,
      `- **Halkalar:** ${summary.stages.join(", ")} · **Ekstra Formatlar:** ${summary.extra_formats.join(", ") || "—"} · **Kadraj:** ${summary.fit_mode}`,
      `- **Silinen kaynak AI izi:** ${summary.source_ai_hits_removed} · **Silinen kaynak GPS etiketi:** ${summary.source_gps_tags_removed}`,
      `- **Çıktı:** \`${summary.output_ai_hits} AI izi\` · \`${summary.output_gps_tags} GPS etiketi\``, "",
      "| Vaka | Rol | Kaynak | Çıktı | Silinen AI İzleri | Cihaz | Çekim Tarihi | Ay Farkı | Boyut | KB | Durum |",
      "|---|---|---|---|---|---|---|---|---|---|---|",
      ...records.map((r) => `| \`${r.case_id}\` | \`${r.role}\` | \`${r.source_rel}\` | \`${r.output_rel}\` | ${r.source_ai_traces.length ? r.source_ai_traces.length + " iz silindi" : "Temizdi (yenilendi)"} | ${r.make ? r.model : "—"} | \`${r.date_time_original || "—"}\` | ${r.months_after ? "+" + r.months_after + " ay" : "—"} | ${r.width}x${r.height} | ${r.size_kb} | **${r.verified ? "OK" : "HATA"}** |`),
    ];
    if (summary.source_audit.length) {
      md.push("", "## Kaynak AI & GPS Denetimi", "", "| Dosya | AI İzleri | GPS |", "|---|---|---|");
      summary.source_audit.forEach((a) => md.push(`| \`${a.file}\` | ${a.ai.map((x) => `${x.id}×${x.count}`).join(", ") || "—"} | ${a.gps || "—"} |`));
    }
    if (summary.skipped_files.length) md.push("", "## Atlanan dosyalar", "", ...summary.skipped_files.map((s) => `- \`${s}\``));
    if (summary.notes.length) md.push("", "## Notlar", "", ...summary.notes.map((n) => `- ${n}`));
    const folders = {};
    out.forEach((f) => { const d = f.name.split("/")[0]; folders[d] = (folders[d] || 0) + 1; });
    const ozet = [
      "# Nakkaş — Tam Paket Özeti", "",
      `**${summary.total_outputs} çıktı** · ${summary.paired_cases} Before/After vaka · ${summary.unpaired_items} tekil`, "",
      "## Klasörler", "", ...Object.keys(folders).sort().map((d) => `- \`${d}/\` — ${folders[d]} dosya`), "",
      "## Temizlik", "",
      `- Silinen kaynak AI izi: **${summary.source_ai_hits_removed}**`,
      `- Silinen kaynak GPS etiketi: **${summary.source_gps_tags_removed}**`,
      `- Çıktı doğrulaması: **${summary.output_ai_hits} AI · ${summary.output_gps_tags} GPS**`, "",
      `_${BRAND_NAME} · ${SITE_DOMAIN} · %100 cihaz içinde (offline) işlendi._`, "",
    ];
    return [
      { name: "report.md", data: md.join("\n") + "\n" },
      { name: "report.json", data: JSON.stringify({ summary, images: records }, null, 2) },
      { name: "TAM-PAKET-OZET.md", data: ozet.join("\n") },
    ];
  }

  return {
    ALL_STAGE_IDS, ALL_EXTRA_FORMATS, CAMERA_PROFILES, CMS_MAX_BYTES,
    crc32, readZip, writeZip, safeZipName, inflateRaw, deflateRaw,
    buildTiff, parseTiff, buildCameraExif, caseSchedule, exifDate,
    stripJpegMetadata, injectJpegExif, injectWebpExif, findExifBlocks, riffChunks,
    scanMarkers, findSplitX, splitRects, slugify, detectRole, groupInputs,
    cropImageData, resizeImageData, encodeBMP, encodeTIFF, encodePNG, encodeICO, encodeGIF, encodePDF, quantize,
    runJob, buildReports,
  };
});
