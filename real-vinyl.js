// Real Vinyl for Spotify (Spicetify extension)
// Puts the album's actual record, spinning with the music, where Spotify shows the cover.
// Order: your own photo > disc photo from Discogs > plain record with the album cover.
(function realVinyl() {
  const S = window.Spicetify;
  if (!S || !S.Player || !S.Player.data || !S.Platform || !document.body) { setTimeout(realVinyl, 300); return; }
  if (window.__realVinyl) return;

  const KEY = "real-vinyl:", SIZE = 900, SIX_HOURS = 6 * 3600e3;
  const ls = { get: k => { try { return localStorage.getItem(KEY + k); } catch { return null; } },
               set: (k, v) => { try { localStorage.setItem(KEY + k, v); } catch {} } };

  // ---------- storage for cut-out records ----------
  const db = new Promise(res => {
    try {
      const r = indexedDB.open("real-vinyl", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("discs");
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch { res(null); }
  });
  const store = async (mode, fn) => { const d = await db; if (!d) return null;
    return new Promise(res => { try { const q = fn(d.transaction("discs", mode).objectStore("discs"));
      q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch { res(null); } }); };
  const load = k => store("readonly", s => s.get(k));
  const save = (k, v) => store("readwrite", s => s.put(v, k));
  const drop = k => store("readwrite", s => s.delete(k));

  // ---------- finding the record in a photo ----------
  // A 12" record has an outer edge and a label about a third as wide, with the same centre.
  // We look for that pair, so album covers and sleeves get rejected.
  function findDisc(img) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const sc = 260 / Math.max(iw, ih), w = Math.round(iw * sc), h = Math.round(ih * sc);
    if (Math.min(w, h) < 90) return null;
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high"; x.filter = "blur(0.8px)"; x.drawImage(img, 0, 0, w, h);
    const p = x.getImageData(0, 0, w, h).data;
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h), gm = new Float32Array(w * h);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const o = (j * w + i) * 4; let best = 0, bx = 0, by = 0;
      for (let k = 0; k < 3; k++) {
        const a = p[o - w * 4 - 4 + k], b = p[o - w * 4 + k], d = p[o - w * 4 + 4 + k], e = p[o - 4 + k],
          f = p[o + 4 + k], g = p[o + w * 4 - 4 + k], m = p[o + w * 4 + k], n = p[o + w * 4 + 4 + k];
        const sx = d + 2 * f + n - a - 2 * e - g, sy = g + 2 * m + n - a - 2 * b - d, q = sx * sx + sy * sy;
        if (q > best) { best = q; bx = sx; by = sy; }
      }
      const m = Math.sqrt(best); gm[j * w + i] = m; if (m) { gx[j * w + i] = bx / m; gy[j * w + i] = by / m; }
    }
    const sorted = Float32Array.from(gm).sort(), thr = Math.max(28, sorted[Math.floor(sorted.length * 0.80)]);
    const side = Math.min(w, h), rMin = side * 0.24, rMax = side * 0.56;
    // every edge votes for the centres it could belong to
    const acc = new Float32Array(w * h);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const o = j * w + i; if (gm[o] < thr) continue;
      for (const s of [1, -1]) for (let r = rMin * 0.33; r <= rMax; r++) {
        const a = Math.round(i + s * r * gx[o]), b = Math.round(j + s * r * gy[o]);
        if (a < 0 || b < 0 || a >= w || b >= h) break; acc[b * w + a] += 1 / Math.sqrt(r);
      }
    }
    const peaks = [];
    for (let j = 4; j < h - 4; j++) for (let i = 4; i < w - 4; i++) {
      let v = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) v += acc[(j + b) * w + i + a];
      peaks.push([v, i, j]);
    }
    peaks.sort((a, b) => b[0] - a[0]);
    const centres = [];
    for (const q of peaks) { if (centres.length >= 14) break;
      if (centres.every(z => Math.hypot(z[1] - q[1], z[2] - q[2]) > 5)) centres.push(q); }
    const N = 90, cos = [], sin = [];
    for (let k = 0; k < N; k++) { cos.push(Math.cos(k / N * 2 * Math.PI)); sin.push(Math.sin(k / N * 2 * Math.PI)); }
    // how much of this ellipse really lies on an edge
    const support = (e, k, tol) => {
      const ct = Math.cos(e.t), st = Math.sin(e.t); let hit = 0, seen = 0;
      for (let n = 0; n < N; n++) {
        const u = cos[n] / e.a, v = sin[n] / e.b, l = Math.hypot(u, v), nx = (u * ct - v * st) / l, ny = (u * st + v * ct) / l;
        const ex = e.a * k * cos[n], ey = e.b * k * sin[n], px = e.x + ex * ct - ey * st, py = e.y + ex * st + ey * ct;
        if (px < 2 || py < 2 || px > w - 3 || py > h - 3) continue;
        seen++; let best = 0;
        for (let d = -tol; d <= tol; d++) {
          const o = Math.round(py + d * ny) * w + Math.round(px + d * nx);
          if (!(gm[o] > 24)) continue;
          const al = Math.abs(gx[o] * nx + gy[o] * ny);
          if (al > 0.86) best = Math.max(best, (1 - Math.abs(d) / (tol + 1.5)) * Math.min(1, gm[o] / 60));
        }
        hit += best;
      }
      return { s: seen ? hit / seen : 0, seen: seen / N };
    };
    const labelIn = (e, tol) => { let l = 0, lk = 0.33;
      for (let k = 0.29; k <= 0.385; k += 0.01) { const q = support(e, k, tol); if (q.s > l) { l = q.s; lk = k; } } return { l, lk }; };
    let best = null;
    for (const [, i, j] of centres) for (let r = rMin; r <= rMax; r += 1.5) {
      const e = { x: i, y: j, a: r, b: r, t: 0 }, o = support(e, 1, 4); if (o.seen < 0.8) continue;
      const v = o.s * 1.2 + labelIn(e, 2).l; if (!best || v > best.v) best = { e, v };
    }
    if (!best) return null;
    // photos are rarely perfectly straight: fit a slight ellipse to the outer edge on its own
    let e = best.e;
    for (const tol of [5, 3, 1]) { let cur = support(e, 1, tol).s;
      for (let step = tol; step > 0.12; step *= 0.6) for (let it = 0; it < 8; it++) { let moved = false;
        for (const [k, d] of [["x", step], ["y", step], ["a", step], ["b", step], ["t", step * 0.12]]) for (const s of [1, -1]) {
          const n = { ...e, [k]: e[k] + s * d }; if (Math.min(n.a, n.b) / Math.max(n.a, n.b) < 0.82) continue;
          const q = support(n, 1, tol); if (q.seen >= 0.8 && q.s > cur + 1e-4) { cur = q.s; e = n; moved = true; } }
        if (!moved) break; } }
    const outer = support(e, 1, 2).s;
    // at an angle the label looks slightly off-centre, so give it its own centre
    let lab = { l: 0 }; const reach = Math.max(2, e.a * 0.1);
    for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1) {
      if (Math.hypot(dx, dy) > reach) continue; const q = labelIn({ ...e, x: e.x + dx, y: e.y + dy }, 1); const l2 = q.l - 0.012 * Math.hypot(dx, dy); if (l2 > (lab.v ?? 0)) lab = { ...q, v: l2, x: e.x + dx, y: e.y + dy }; }
    const ok = outer > 0.6 && lab.l > 0.68;
    return { x: e.x / sc, y: e.y / sc, a: e.a / sc, b: e.b / sc, t: e.t, lx: lab.x / sc, ly: lab.y / sc, label: lab.lk, outer, inner: lab.l, score: outer * 1.2 + lab.l, ok };
  }

  // Cuts the record out and straightens it, keeping the label centred so it doesn't wobble
  function cutDisc(img, d) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, f = Math.min(1, 1600 / Math.max(iw, ih));
    const w = Math.round(iw * f), h = Math.round(ih * f), sc = document.createElement("canvas"); sc.width = w; sc.height = h;
    const sx = sc.getContext("2d", { willReadFrequently: true }); sx.imageSmoothingQuality = "high"; sx.drawImage(img, 0, 0, w, h);
    const src = sx.getImageData(0, 0, w, h).data, c = document.createElement("canvas"); c.width = c.height = SIZE;
    const x = c.getContext("2d"), out = x.createImageData(SIZE, SIZE), o = out.data, R = SIZE / 2, ct = Math.cos(d.t), st = Math.sin(d.t);
    const A = d.a * f * 0.976, B = d.b * f * 0.976;
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const u = (i + 0.5 - R) / (R - 1), v = (j + 0.5 - R) / (R - 1), r = Math.hypot(u, v); if (r > 1.004) continue;
      const m = r <= 0.33 ? 0 : Math.min(1, (r - 0.33) / 0.67), cx = (d.lx + (d.x - d.lx) * m) * f, cy = (d.ly + (d.y - d.ly) * m) * f;
      const p = A * (u * ct + v * st), q = B * (-u * st + v * ct);
      const px = Math.min(w - 1.001, Math.max(0, cx + p * ct - q * st - 0.5)), py = Math.min(h - 1.001, Math.max(0, cy + p * st + q * ct - 0.5));
      const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, k = (y0 * w + x0) * 4, n = (j * SIZE + i) * 4;
      for (let z = 0; z < 3; z++) o[n + z] = (src[k + z] * (1 - fx) + src[k + 4 + z] * fx) * (1 - fy) + (src[k + w * 4 + z] * (1 - fx) + src[k + w * 4 + 4 + z] * fx) * fy;
      o[n + 3] = 255 * Math.min(1, Math.max(0, (1.002 - r) * R));
    }
    x.putImageData(out, 0, 0); return c;
  }

  function coverDisc(img) {
    const c = document.createElement("canvas"); c.width = c.height = SIZE;
    const x = c.getContext("2d"), R = SIZE / 2;
    x.fillStyle = "#121213"; x.beginPath(); x.arc(R, R, R - 1, 0, 7); x.fill();
    for (let r = R * 0.4; r < R * 0.965; r += 2.6) {
      x.strokeStyle = `rgba(255,255,255,${0.02 + 0.03 * Math.abs(Math.sin(r * 0.31) * Math.sin(r * 0.047))})`;
      x.lineWidth = 1; x.beginPath(); x.arc(R, R, r, 0, 7); x.stroke();
    }
    x.strokeStyle = "#08080a"; x.lineWidth = 4;
    for (const r of [0.5, 0.63, 0.78]) { x.beginPath(); x.arc(R, R, R * r, 0, 7); x.stroke(); }
    const l = R * 0.345; x.save(); x.beginPath(); x.arc(R, R, l, 0, 7); x.clip();
    if (img) { const s = Math.max(2 * l / img.width, 2 * l / img.height); x.drawImage(img, R - img.width * s / 2, R - img.height * s / 2, img.width * s, img.height * s); }
    else { x.fillStyle = "#c9c3b5"; x.fillRect(0, 0, SIZE, SIZE); }
    x.restore(); x.fillStyle = "#050505"; x.beginPath(); x.arc(R, R, R * 0.022, 0, 7); x.fill();
    return c;
  }

  // ---------- Discogs ----------
  const loadImg = (src, cross) => new Promise((res, rej) => { const i = new Image(); if (cross) i.crossOrigin = "anonymous";
    i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
  // Reading pixels needs permission from the image server. If it says no, go through Spicetify's own proxy (image address only, never the token).
  const photo = async u => { try { return await loadImg(u, true); } catch { return loadImg("https://cors-proxy.spicetify.app/" + u, true); } };
  let nextCall = 0;
  async function discogs(path, params) {
    const token = ls.get("token"); if (!token) throw new Error("token");
    const wait = nextCall - Date.now(); nextCall = Math.max(Date.now(), nextCall) + 1100; // stay under 60 a minute
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const r = await fetch(`https://api.discogs.com${path}?${new URLSearchParams({ ...params, token })}`);
    if (r.status === 401) throw new Error("badtoken"); if (r.status === 429) throw new Error("busy");
    if (!r.ok) throw new Error("discogs"); return r.json();
  }
  const clean = s => s.replace(/\s*[([][^)\]]*(deluxe|remaster|edition|version|expanded|anniversary|bonus|explicit|mono|stereo)[^)\]]*[)\]]/gi, "")
    .replace(/\s+-\s+(single|ep|.*remaster.*|.*edition.*)$/i, "").trim();
  const plain = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s\(\d+\)/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  async function searchDiscogs(song, alive) {
    const album = clean(song.album);
    const found = await discogs("/database/search", { type: "release", format: "Vinyl", artist: song.artist, release_title: album, per_page: 25 });
    const want = plain(album), who = plain(song.artist);
    const hits = (found.results || []).filter(r => { const t = plain(r.title || ""); return t.includes(want) && t.includes(who); })
      .sort((a, b) => (b.community?.have || 0) - (a.community?.have || 0)).slice(0, 8);
    const out = [];
    for (const h of hits) {
      if (!alive()) return null;
      const rel = await discogs("/releases/" + h.id, {});
      for (const im of (rel.images || []).filter(i => i.uri).slice(0, 12)) {
        if (!alive()) return null;
        try { const el = await photo(im.uri), d = findDisc(el);
          if (d && d.ok) out.push({ url: cutDisc(el, d).toDataURL("image/webp", 0.9), score: d.score, link: rel.uri }); } catch {}
      }
      if (out.length >= 6) break;
    }
    return out.sort((a, b) => b.score - a.score);
  }

  // ---------- the record on screen ----------
  const disc = document.createElement("canvas"); disc.width = disc.height = SIZE; disc.className = "rv-disc";
  const dctx = disc.getContext("2d"); let ui = null;
  const tell = (msg, bad) => { try { S.showNotification(msg, !!bad); } catch {} };

  let song = null, choices = [], pick = 0, note = "", job = 0, shownAt = 0;
  const readSong = () => { const t = S.Player.data?.item || S.Player.data?.track; if (!t) return null; const m = t.metadata || {};
    const art = m.image_xlarge_url || m.image_large_url || m.image_url || "";
    return { title: m.title || t.name || "", artist: (m.artist_name || t.artists?.[0]?.name || ""), album: m.album_title || t.album?.name || "",
      id: m.album_uri || t.album?.uri || m.album_title || "", art: art.replace("spotify:image:", "https://i.scdn.co/image/") }; };

  function paint(src) { dctx.clearRect(0, 0, SIZE, SIZE); dctx.drawImage(src, 0, 0, SIZE, SIZE); }
  const text = () => ui?.refresh();
  async function showChoice() { const c = choices[pick]; if (!c) return; const mine = job, i = await loadImg(c.url); if (mine === job) { paint(i); text(); } }
  async function showCover(why) { const mine = job; note = why; let i = null; try { i = await loadImg(song.art, true); } catch { try { i = await loadImg(song.art); } catch {} }
    if (mine === job && !choices.length) { paint(coverDisc(i)); text(); } }

  async function update(force) {
    const s = readSong(); if (!s) { text(); return; }
    if (song && s.id === song.id && !force) { song = s; text(); return; }
    song = s; choices = []; pick = 0; shownAt = 0; const mine = ++job, alive = () => mine === job;
    const own = await load("own:" + s.id); if (!alive()) return;
    if (own) { choices = [{ url: own, own: true }]; return showChoice(); }
    const kept = await load("dg:" + s.id); if (!alive()) return;
    if (kept && Date.now() - kept.at < SIX_HOURS) { choices = kept.list; shownAt = kept.at; return choices.length ? showChoice() : showCover("No photo of this record found, so here's the cover."); }
    if (kept) drop("dg:" + s.id);
    if (!ls.get("token")) return showCover("Add a Discogs token to find the real record, or use your own photo.");
    if (!ui.isShown()) { song = null; return; } // don't search while hidden
    await showCover("Looking for the real record…"); if (!alive()) return;
    try {
      const list = await searchDiscogs(s, alive); if (!alive() || !list) return;
      choices = list; shownAt = Date.now(); save("dg:" + s.id, { at: shownAt, list });
      if (list.length) showChoice(); else { note = "No photo of this record found, so here's the cover."; text(); }
    } catch (e) { if (!alive()) return;
      note = { badtoken: "Discogs didn't accept that token. Paste a new one under Discogs token.", busy: "Discogs is busy. Skip back to this song in a minute." }[e.message] || "Couldn't reach Discogs, so here's the cover."; if (e.message === "badtoken") tell(note, true); text(); }
  }

  async function useOwn(f) {
    if (!f || !song || !f.type.startsWith("image/")) return; const mine = ++job, id = song.id, url = URL.createObjectURL(f);
    try { const img = await loadImg(url), d = findDisc(img);
      if (mine !== job) return;
      if (!d || !d.ok) { tell("Couldn't find a whole record in that photo. Try one taken straight on, with the full disc showing.", true); return; }
      const cut = cutDisc(img, d).toDataURL("image/webp", 0.92); choices = [{ url: cut, own: true }]; pick = 0; save("own:" + id, cut); showChoice();
    } catch { tell("Couldn't open that photo. Try a JPG or PNG.", true); } finally { URL.revokeObjectURL(url); }
  }

  // Discogs photos may not be shown once they are six hours old, even if the same album is still playing
  setInterval(() => { if (choices.length && !choices[pick]?.own && shownAt && Date.now() - shownAt >= SIX_HOURS) update(true); }, 60e3);

  // ---------- motion ----------
  let ang = 0, vel = 0, last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (ui.isShown()) {
      const on = S.Player.isPlaying(); vel += ((on ? 200 : 0) - vel) * (1 - Math.exp(-dt / (on ? 0.35 : 0.6))); if (!on && vel < 0.4) vel = 0; // 200 degrees a second is 33 1/3 rpm
      ang = (ang + vel * dt) % 360; disc.style.transform = `rotate(${ang}deg)`;
    }
    crackle(S.Player.isPlaying());
    requestAnimationFrame(frame);
  }

  // soft crackle, made on the fly so there is no sound file
  let ac = null, gain = null, crackOn = ls.get("crackle") === "1";
  function crackle(on) { if (gain) gain.gain.setTargetAtTime(crackOn && on && ui.isShown() ? 0.35 : 0, ac.currentTime, 0.15); }
  function startCrackle() { if (ac) return; ac = new AudioContext(); const n = ac.sampleRate * 7, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let lp = 0;
    for (let i = 0; i < n; i++) { lp += 0.05 * (Math.random() * 2 - 1 - lp); d[i] = lp * 0.05; }
    for (let k = 0; k < 85; k++) { const at = Math.floor(Math.random() * (n - 400)), a = Math.pow(Math.random(), 3) * 0.5 + 0.03; for (let i = 0; i < 200; i++) d[at + i] += a * Math.exp(-i / 22) * (Math.random() * 2 - 1); }
    const s = ac.createBufferSource(); s.buffer = b; s.loop = true; gain = ac.createGain(); gain.gain.value = 0; s.connect(gain).connect(ac.destination); s.start(); }

  // ---------- Spotify's screens ----------
/*
 * Real Vinyl: Spotify integration.
 *
 * Puts a record element where Spotify shows the album cover, and leaves the
 * rest of Spotify's UI alone. Finding, cutting and spinning the record belong
 * to the engine passed to createRealVinylUI(); nothing here knows how they work.
 *
 * engine = {
 *   element           the canvas that shows the record
 *   settings          { get(key), set(key, text) }
 *   getState() -> { source: "discogs" | "own" | "none", discogsUrl, note,
 *                   canTryAnother, crackle, hasToken }
 *   onShown()         the record came on screen
 *   useOwnPhoto(file), removeOwnPhoto(), tryAnotherPhoto(), setCrackle(on), setToken(text)
 * }
 */
const RV_SPRITES = {
  arm: "data:image/webp;base64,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",
  armShadow: "data:image/webp;base64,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",
  base: "data:image/webp;base64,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",
  baseShadow: "data:image/webp;base64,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",
};

/* ------------------------------------------------------------------ layout
 * Everything is a percentage of the cover square. The proportions follow a
 * real deck: 215 mm from pivot to spindle, 230 mm of arm, a 150 mm record.
 */
const RV_GEO = {
  record: { x: 43, y: 57, r: 42 },
  pivot: { x: 87, y: 17 },
  armLength: 63.6,
  grooveOuter: 0.965, // share of the record's radius
  grooveInner: 0.42,
  // Sprite boxes relative to the pivot: left, top, width, height.
  arm: [-10, -16, 24, 82],
  base: [-12, -12, 24, 45],
  shadowPad: 4, // blank edge around the shadow sprites
};

/* Clockwise turn of the arm from hanging straight down, for a groove radius. */
function rvArmAngle(progress) {
  const { record, pivot, armLength: L, grooveOuter, grooveInner } = RV_GEO;
  const dx = pivot.x - record.x;
  const dy = record.y - pivot.y;
  const d = Math.hypot(dx, dy);
  const p = Math.min(1, Math.max(0, progress || 0));
  const r = record.r * (grooveOuter + (grooveInner - grooveOuter) * p);
  const toSpindle = Math.atan2(dx, dy);
  const offset = Math.acos((d * d + L * L - r * r) / (2 * d * L));
  return ((toSpindle - offset) * 180) / Math.PI;
}

/* ----------------------------------------------------------------- tonearm */
function rvCreateTonearm() {
  const { pivot, arm, base, shadowPad: pad, armLength: L } = RV_GEO;
  const root = document.createElement("div");
  root.className = "rv-tonearm";
  const layer = (src, [l, t, w, h], extra = 0) => {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.draggable = false;
    img.style.cssText =
      `left:${pivot.x + l - extra}%;top:${pivot.y + t - extra}%;` +
      `width:${w + extra * 2}%;height:${h + extra * 2}%;` +
      `transform-origin:${((extra - l) / (w + extra * 2)) * 100}% ${((extra - t) / (h + extra * 2)) * 100}%`;
    root.append(img);
    return img;
  };
  const baseShadow = layer(RV_SPRITES.baseShadow, base, pad);
  baseShadow.style.transform = "translate(3%, 2.4%)";
  baseShadow.style.opacity = 0.5;
  layer(RV_SPRITES.base, base);
  const shadow = layer(RV_SPRITES.armShadow, arm, pad);
  const metal = layer(RV_SPRITES.arm, arm);

  // Heights above the record, in % of the square; the light comes from the upper left.
  const PIVOT_HEIGHT = 3.4;
  const LIFT_HEIGHT = 2.6;
  const LIGHT = [0.62, 0.78];

  let angle = 0;
  let lift = 1;
  let target = 0;
  let playing = false;
  let frame = 0;
  let last = 0;

  const draw = () => {
    metal.style.transform = `rotate(${angle.toFixed(3)}deg) scale(${(1 + lift * 0.008).toFixed(4)})`;
    // The shadow touches the needle on the groove and drifts away from it with
    // height, so it is the arm's outline moved by two known points.
    const a = (angle * Math.PI) / 180;
    const p = [LIGHT[0] * PIVOT_HEIGHT, LIGHT[1] * PIVOT_HEIGHT];
    const s = [
      -Math.sin(a) * L + LIGHT[0] * lift * LIFT_HEIGHT,
      Math.cos(a) * L + LIGHT[1] * lift * LIFT_HEIGHT,
    ];
    const v = [s[0] - p[0], s[1] - p[1]];
    const turn = (Math.atan2(-v[0], v[1]) * 180) / Math.PI;
    const w = arm[2] + pad * 2;
    const h = arm[3] + pad * 2;
    shadow.style.transform =
      `translate(${((p[0] / w) * 100).toFixed(2)}%, ${((p[1] / h) * 100).toFixed(2)}%) ` +
      `rotate(${turn.toFixed(3)}deg) scale(${(Math.hypot(...v) / L).toFixed(4)})`;
    shadow.style.opacity = (0.62 - lift * 0.2).toFixed(3);
  };

  const step = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const gap = target - angle;
    // Like a cueing lever: up, across, then down.
    const mustMove = Math.abs(gap) > 0.6;
    const wantLift = mustMove ? 1 : playing ? 0 : 0.5;
    lift += (wantLift - lift) * (1 - Math.exp(-dt * (wantLift ? 9 : 5)));
    if (Math.abs(wantLift - lift) < 0.002) lift = wantLift;
    if (!mustMove) angle = lift < 0.05 ? target : angle + gap * (1 - Math.exp(-dt * 6));
    else if (lift > 0.8) angle += Math.sign(gap) * Math.min(Math.abs(gap), Math.max(2, Math.abs(gap) * 3.2) * dt);
    draw();
    const settled = lift === wantLift && Math.abs(target - angle) < 0.01;
    if (settled) angle = target;
    frame = settled ? 0 : requestAnimationFrame(step);
  };

  draw();
  return {
    element: root,
    /* progress 0..1; the arm waits on its rest while paused */
    update(progress, isPlaying) {
      const nextTarget = isPlaying && progress !== null ? rvArmAngle(progress) : 0;
      if (nextTarget === target && isPlaying === playing) return;
      target = nextTarget;
      playing = isPlaying && progress !== null;
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    },
    getPose: () => ({ angle, lift, target }),
  };
}

/* ------------------------------------------------------------ album colors */
function rvToOklch(r, g, b) {
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(A, B),
    ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360,
  ];
}

/* Two colors from RGBA pixels, kept dark enough for Spotify's white text. */
function rvPalette(data) {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, l: 0, c: 0, x: 0, y: 0 }));
  let grayL = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [l, c, h] = rvToOklch(data[i], data[i + 1], data[i + 2]);
    grayL += l;
    count += 1;
    if (c < 0.03 || l < 0.12 || l > 0.97) continue;
    const bin = bins[Math.floor(h / 15) % 24];
    const w = c; // vivid areas speak louder than large dull ones
    bin.w += w;
    bin.l += l * w;
    bin.c += c * w;
    bin.x += Math.cos((h * Math.PI) / 180) * w;
    bin.y += Math.sin((h * Math.PI) / 180) * w;
  }
  const css = (l, c, h) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;
  const found = bins
    .filter((b) => b.w > count * 0.002)
    .sort((a, b) => b.w - a.w)
    .map((b) => ({ w: b.w, l: b.l / b.w, c: b.c / b.w, h: ((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360 }));
  if (!found.length) {
    const l = 0.2 + (grayL / Math.max(1, count)) * 0.16;
    return [css(l, 0, 0), css(l * 0.6, 0, 0)];
  }
  const first = found[0];
  const apart = (a, b) => Math.abs(((a.h - b.h + 540) % 360) - 180);
  // The second color should contrast in hue. Yellows are skipped: darkened, they turn to mud.
  const second =
    found
      .filter((b) => b.w > first.w * 0.08 && apart(b, first) > 35 && (b.h < 65 || b.h > 125))
      .sort((a, b) => b.w * apart(b, first) - a.w * apart(a, first))[0] || first;
  const level = (b, min, max) => Math.min(max, Math.max(min, b.l * 0.62));
  return [
    css(level(first, 0.28, 0.38), Math.min(first.c, 0.12), first.h),
    css(level(second, 0.18, 0.25), Math.min(second.c, 0.09), second.h),
  ];
}

function rvColorsFromImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 48;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 48, 48);
        resolve(rvPalette(ctx.getImageData(0, 0, 48, 48).data));
      } catch {
        resolve(null);
      }
    };
    img.src = url;
  });
}

/* -------------------------------------------------- finding Spotify's cover
 * Spotify's class names are hashed anew in most releases, so the cover is
 * recognised by what it is: a large square image, inside full screen or the
 * Now Playing panel, showing the playing track's artwork.
 */
const RV_SURFACES = [
  // Full screen, with or without lyrics. Newer builds only keep the inner class.
  { name: "fullscreen", find: () => document.querySelector(".Root__cinema-view") || document.querySelector(".over-cinema-scroll")?.parentElement },
  {
    name: "panel",
    find: () =>
      document.querySelector("aside.NowPlayingView") ||
      document.querySelector("aside#Desktop_PanelContainer_Id") ||
      document.querySelector(".Root__right-sidebar aside"),
  },
];
const RV_COVER_MARKERS =
  '[data-testid="cover-art-slot"], [data-testid="track-visual-enhancement"], .main-nowPlayingView-coverArt';
const RV_MIN_COVER = 120;

/* The last 24 characters name the artwork; what is before them is the size. */
function rvArtId(url) {
  return /(?:image[/:])([0-9a-f]{40})/i.exec(url || "")?.[1].slice(16).toLowerCase() || null;
}

function rvCurrentTrack() {
  const item = Spicetify.Player.data?.item || Spicetify.Player.data?.track;
  if (!item) return null;
  const meta = item.metadata || {};
  const urls = [meta.image_xlarge_url, meta.image_large_url, meta.image_url, ...(item.images || []).map((i) => i.url)].filter(Boolean);
  return { uri: item.uri, urls, artIds: new Set(urls.map(rvArtId).filter(Boolean)) };
}

function rvFindCover(track) {
  for (const surface of RV_SURFACES) {
    const root = surface.find();
    if (!root || root.closest('[inert], [hidden], [aria-hidden="true"]')) continue;
    for (const img of root.querySelectorAll("img")) {
      if (img.closest(".rv-overlay")) continue;
      const id = rvArtId(img.currentSrc || img.src);
      const isCover = id ? track.artIds.has(id) : track.urls.includes(img.src) || !!img.closest(RV_COVER_MARKERS);
      if (!isCover) continue;
      const { width: w, height: h } = img.getBoundingClientRect();
      if (w >= RV_MIN_COVER && Math.abs(w / h - 1) < 0.06) return { surface: surface.name, root, img };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ styles */
const RV_CSS = `
@property --rv-c1 { syntax: "<color>"; inherits: true; initial-value: #121212; }
@property --rv-c2 { syntax: "<color>"; inherits: true; initial-value: #121212; }

/* Spotify's own cover and the card around it, while the record is in its place */
img[data-rv-cover] { opacity: 0 !important; }
[data-rv-frame] { background: none !important; box-shadow: none !important; overflow: visible !important; }
[data-rv-frame]::before, [data-rv-frame]::after { display: none !important; }

.rv-overlay { position: absolute; z-index: 1; pointer-events: none; container-type: size; }
.rv-record { position: absolute; left: 1%; top: 15%; width: 84%; height: 84%; }
.rv-record::before { content: ""; position: absolute; inset: 0; border-radius: 50%;
  box-shadow: 1.2cqw 1.6cqw 4cqw rgb(0 0 0 / .5); }
.rv-disc { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; will-change: transform; }
/* Light from the upper left, as on the tonearm. It stays still while the record turns. */
.rv-record::after { content: ""; position: absolute; inset: 0; border-radius: 50%; mix-blend-mode: screen;
  background: conic-gradient(from -45deg, rgb(255 250 242 / .20), transparent 9%, transparent 41%, rgb(235 242 255 / .11) 50%, transparent 59%, transparent 91%, rgb(255 250 242 / .20));
  mask: radial-gradient(closest-side, transparent 35%, #000 38%); }
.rv-host-drop .rv-record { outline: 2px dashed #fff; outline-offset: 2px; border-radius: 50%; }
.rv-tonearm, .rv-tonearm img { position: absolute; }
.rv-tonearm { inset: 0; }
.rv-tonearm img { max-width: none; user-select: none; will-change: transform; }

.rv-credit { position: absolute; right: 0; bottom: 0; width: min-content; min-width: 70px; text-align: right;
  font-size: 10px; line-height: 1.25; color: #fff; opacity: .7; pointer-events: auto; text-decoration: none; }
.rv-credit:hover, .rv-credit:focus-visible { opacity: 1; text-decoration: underline; }

.rv-more { position: absolute; left: 0; top: 0; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 50%;
  display: grid; place-items: center; background: rgb(0 0 0 / .55); color: #fff; cursor: pointer;
  pointer-events: auto; opacity: 0; transition: opacity .15s; }
[data-rv-host]:hover .rv-more, .rv-more:focus-visible, .rv-more[aria-expanded="true"] { opacity: 1; }
.rv-more:hover { background: rgb(0 0 0 / .8); }

.rv-menu { position: fixed; z-index: 10000; width: 248px; padding: 4px; border-radius: 4px; box-sizing: border-box;
  background: #282828; color: #eaeaea; box-shadow: 0 16px 24px rgb(0 0 0 / .3), 0 6px 8px rgb(0 0 0 / .2);
  font-size: 14px; line-height: 20px; }
.rv-menu button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%;
  padding: 10px 12px; border: 0; border-radius: 2px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.rv-menu button:hover:not(:disabled), .rv-menu button:focus-visible { background: rgb(255 255 255 / .1); outline: none; }
.rv-menu button:disabled { opacity: .4; cursor: default; }
.rv-menu hr { height: 1px; margin: 0; border: 0; background: rgb(255 255 255 / .1); }
.rv-menu svg { flex: none; color: #1ed760; }
.rv-menu p { margin: 0; padding: 8px 12px; color: #b3b3b3; font-size: 13px; line-height: 18px; }
.rv-menu form p { padding: 0 0 10px; }
.rv-menu form p:last-child { padding: 12px 0 0; }
.rv-menu a { color: inherit; text-decoration: underline; }
.rv-menu form { padding: 10px 12px 12px; }
.rv-menu label { display: block; margin-bottom: 8px; }
.rv-menu input { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid #7c7c7c; border-radius: 4px;
  background: #121212; color: #fff; font: inherit; }
.rv-menu input:focus { border-color: #fff; outline: none; }
.rv-menu form button { justify-content: center; margin-top: 10px; padding: 6px 12px; border-radius: 999px; background: #fff; color: #000; font-weight: 700; }
.rv-menu form button:hover:not(:disabled), .rv-menu form button:focus-visible { background: #f0f0f0; outline: 2px solid #fff; outline-offset: 2px; }

/* Album colors behind Spotify's own full screen and panel */
[data-rv-tint] { transition: --rv-c1 1.2s ease, --rv-c2 1.2s ease;
  background: radial-gradient(120% 80% at 20% 0%, var(--rv-c1), transparent 75%), linear-gradient(var(--rv-c1), var(--rv-c2)) !important; }
[data-rv-tint] :is([data-npv-root], .main-nowPlayingView-panel, .main-nowPlayingView-content, .over-cinema-scroll) { background-color: transparent !important; }
[data-rv-tint] { --section-background-base: rgb(255 255 255 / .08); --background-tinted-base: rgb(255 255 255 / .08); }
/* the panel's header stays opaque once text scrolls under it */
[data-rv-tint] [data-npv-root] > :first-child { --background-base: var(--rv-c1); }
`;

/* -------------------------------------------------------------------- main */
function createRealVinylUI(engine) {
  const TINT_KEY = "tint";
  const store = engine.settings;
  let tintOn = store.get(TINT_KEY) !== "off";
  let mounted = null; // { surface, root, img, host, frames }
  let colorsFor = null;
  let menu = null;

  const style = document.createElement("style");
  style.id = "rv-style";
  style.textContent = RV_CSS;
  document.head.append(style);

  const overlay = document.createElement("div");
  overlay.className = "rv-overlay";
  const record = document.createElement("div");
  record.className = "rv-record";
  record.append(engine.element);
  const tonearm = rvCreateTonearm();
  const credit = document.createElement("a");
  credit.className = "rv-credit";
  credit.target = "_blank";
  credit.rel = "noopener noreferrer";
  credit.textContent = "Data provided by Discogs";
  const more = document.createElement("button");
  more.className = "rv-more";
  more.type = "button";
  more.setAttribute("aria-label", "Real Vinyl options");
  more.setAttribute("aria-haspopup", "menu");
  more.setAttribute("aria-expanded", "false");
  more.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="13" cy="8" r="1.5"/></svg>';
  overlay.append(record, tonearm.element, credit, more);
  // The cover underneath is often a link; the add-on's own controls are not.
  for (const el of [more, credit]) for (const type of ["click", "mousedown", "pointerdown", "dblclick"]) el.addEventListener(type, (e) => e.stopPropagation());
  more.addEventListener("click", (e) => {
    e.preventDefault();
    menu ? closeMenu() : openMenu(more);
  });

  const filePicker = document.createElement("input");
  filePicker.type = "file";
  filePicker.accept = "image/*";
  filePicker.addEventListener("change", () => {
    const [file] = filePicker.files;
    if (file) engine.useOwnPhoto(file);
    filePicker.value = "";
  });

  // A photo can also be dropped on the record, or pasted while the menu is open.
  const overCover = (e) => mounted && mounted.host.contains(e.target) && [...(e.dataTransfer?.types || [])].includes("Files");
  const markDrop = (on) => overlay.classList.toggle("rv-host-drop", on);
  document.addEventListener("dragover", (e) => {
    const over = overCover(e);
    markDrop(over);
    if (over) e.preventDefault(), e.stopPropagation();
  }, true);
  document.addEventListener("dragleave", (e) => { if (!e.relatedTarget) markDrop(false); }, true);
  document.addEventListener("drop", (e) => {
    if (!overCover(e)) return;
    e.preventDefault();
    e.stopPropagation();
    markDrop(false);
    engine.useOwnPhoto(e.dataTransfer.files[0]);
  }, true);
  document.addEventListener("paste", (e) => {
    const photo = menu && [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (!photo) return;
    e.preventDefault();
    closeMenu(true);
    engine.useOwnPhoto(photo);
  });

  /* ---- cover swap ---- */
  function place() {
    if (!mounted) return;
    const a = mounted.img.getBoundingClientRect();
    const b = mounted.host.getBoundingClientRect();
    if (!a.width) return;
    // Layout pixels, in case Spotify is mid-way through a scale animation.
    const k = mounted.img.offsetWidth / a.width;
    Object.assign(overlay.style, {
      left: `${(a.left - b.left) * k + mounted.host.scrollLeft}px`,
      top: `${(a.top - b.top) * k + mounted.host.scrollTop}px`,
      width: `${mounted.img.offsetWidth}px`,
      height: `${mounted.img.offsetHeight}px`,
    });
  }
  const resizes = new ResizeObserver(place);

  function unmount() {
    if (!mounted) return;
    resizes.disconnect();
    closeMenu();
    overlay.remove();
    mounted.img.removeAttribute("data-rv-cover");
    mounted.host.removeAttribute("data-rv-host");
    if (mounted.madeRelative) mounted.host.style.position = "";
    for (const f of mounted.frames) f.removeAttribute("data-rv-frame");
    mounted.root.removeAttribute("data-rv-tint");
    mounted = null;
  }

  function mount(found) {
    const { img, root } = found;
    const host = img.parentElement;
    const size = img.offsetWidth;
    // Wrappers that hug the cover carry its rounded corners, clipping and shadow.
    const frames = [];
    for (let el = host; el && el !== root && Math.abs(el.offsetWidth - size) <= 4 && Math.abs(el.offsetHeight - size) <= 4; el = el.parentElement) frames.push(el);
    const madeRelative = getComputedStyle(host).position === "static";
    mounted = { ...found, host, frames, madeRelative };
    if (madeRelative) host.style.position = "relative";
    img.setAttribute("data-rv-cover", "");
    host.setAttribute("data-rv-host", "");
    for (const f of frames) f.setAttribute("data-rv-frame", "");
    host.append(overlay);
    place();
    resizes.observe(img);
    engine.onShown();
  }

  function sync() {
    const track = rvCurrentTrack();
    const found = track && rvFindCover(track);
    const same = found && mounted && found.img === mounted.img && overlay.parentElement === mounted.host && mounted.img.parentElement === mounted.host;
    if (!same) {
      unmount();
      if (found) mount(found);
    }
    applyTint(track);
  }

  let queued = false;
  const queueSync = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      sync();
    });
  };
  const watcher = new MutationObserver((list) => {
    if (list.some((m) => !overlay.contains(m.target) && !menu?.contains(m.target))) queueSync();
  });

  /* ---- background ---- */
  async function applyTint(track) {
    if (!mounted) return;
    mounted.root.toggleAttribute("data-rv-tint", tintOn);
    const url = mounted.img.currentSrc || mounted.img.src;
    if (!tintOn || !track || colorsFor === url) return;
    colorsFor = url;
    const colors = await rvColorsFromImage(url);
    if (colorsFor !== url) return; // the song changed meanwhile
    if (!colors) {
      // Unreadable artwork: keep Spotify's own background rather than a wrong color.
      mounted?.root.removeAttribute("data-rv-tint");
      return;
    }
    document.documentElement.style.setProperty("--rv-c1", colors[0]);
    document.documentElement.style.setProperty("--rv-c2", colors[1]);
  }

  /* ---- menu ---- */
  function closeMenu(returnFocus) {
    if (!menu) return;
    menu.remove();
    menu = null;
    more.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onOutside, true);
    if (returnFocus) more.focus();
  }
  function onOutside(e) {
    if (!menu.contains(e.target) && !more.contains(e.target)) closeMenu();
  }

  function openMenu(anchor) {
    closeMenu();
    const state = engine.getState();
    menu = document.createElement("div");
    menu.className = "rv-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Real Vinyl");
    const item = (label, run, { checked, disabled, keepOpen } = {}) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.disabled = !!disabled;
      b.setAttribute("role", checked === undefined ? "menuitem" : "menuitemcheckbox");
      const mark = (on) => {
        b.setAttribute("aria-checked", String(on));
        b.querySelector("svg")?.remove();
        if (on) b.insertAdjacentHTML("beforeend", '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2.5 8.5l3.5 3.5 7.5-8"/></svg>');
      };
      if (checked !== undefined) mark(checked);
      b.addEventListener("click", () => {
        if (checked !== undefined) mark((checked = !checked));
        run(checked);
        if (checked === undefined && !keepOpen) closeMenu(true);
      });
      menu.append(b);
    };
    const line = () => menu.append(document.createElement("hr"));
    if (state.note) {
      const p = document.createElement("p");
      p.textContent = state.note;
      menu.append(p);
      line();
    }

    item("Use my own photo", () => filePicker.click());
    if (state.source === "own") item("Remove my photo", () => engine.removeOwnPhoto());
    item("Try another photo", () => engine.tryAnotherPhoto(), { disabled: !state.canTryAnother });
    line();
    item("Vinyl crackle", (on) => engine.setCrackle(on), { checked: !!state.crackle });
    item("Album color background", (on) => {
      tintOn = on;
      store.set(TINT_KEY, on ? "on" : "off");
      sync();
    }, { checked: tintOn });
    line();
    item("Discogs token", showToken, { keepOpen: true });

    const layer = document.fullscreenElement || document.body;
    layer.append(menu);
    const box = anchor?.getBoundingClientRect() || { left: innerWidth - 272, bottom: 64, top: 64 };
    const position = () => {
      menu.style.left = `${Math.max(8, Math.min(box.left, innerWidth - menu.offsetWidth - 8))}px`;
      menu.style.top = `${Math.max(8, Math.min(box.bottom + 4, innerHeight - menu.offsetHeight - 8))}px`;
    };
    position();
    more.setAttribute("aria-expanded", "true");
    menu.querySelector("button").focus({ preventScroll: true });
    document.addEventListener("pointerdown", onOutside, true);
    menu.addEventListener("keydown", (e) => {
      // Spotify has shortcuts on the space bar, arrows and letters.
      e.stopPropagation();
      if (e.key === "Escape") return e.preventDefault(), closeMenu(true);
      if (e.key === "Tab" && !menu.querySelector("form")) return e.preventDefault(), closeMenu(true);
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step || e.target.tagName === "INPUT") return;
      e.preventDefault();
      const all = [...menu.querySelectorAll("button:not(:disabled)")];
      all[(all.indexOf(document.activeElement) + step + all.length) % all.length]?.focus();
    });

    function showToken() {
      menu.setAttribute("role", "dialog");
      const form = document.createElement("form");
      form.innerHTML =
        '<label for="rv-token">Discogs token</label>' +
        '<p>Paste a free token from <a href="https://www.discogs.com/settings/developers" target="_blank" rel="noopener noreferrer">your Discogs developer settings</a>. It stays on this computer.</p>' +
        '<input id="rv-token" type="password" autocomplete="off" spellcheck="false"><button type="submit">Save token</button>' +
        "<p>This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs.</p>";
      const input = form.querySelector("input");
      if (state.hasToken) input.placeholder = "Token saved";
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const token = input.value.trim();
        if (token) engine.setToken(token);
        closeMenu(true);
      });
      menu.replaceChildren(form);
      position();
      input.focus();
    }
  }

  /* ---- playback ---- */
  function tick() {
    const player = Spicetify.Player;
    const duration = player.getDuration();
    tonearm.update(player.data?.item && duration ? player.getProgress() / duration : null, player.isPlaying());
  }
  /* Call after the engine shows a different photo. */
  function refresh() {
    const { source, discogsUrl } = engine.getState();
    const discogs = source === "discogs";
    credit.hidden = !discogs;
    credit.style.display = discogs ? "" : "none";
    credit.href = discogsUrl || "https://www.discogs.com/";
  }

  Spicetify.Player.addEventListener("songchange", () => { tick(); queueSync(); });
  Spicetify.Player.addEventListener("onplaypause", tick);
  Spicetify.Player.addEventListener("onprogress", tick);
  watcher.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "aria-hidden", "inert"] });
  // Reaches the options (the token above all) when no cover is on screen.
  try {
    new Spicetify.Menu.Item("Real Vinyl options", false, () => setTimeout(() => openMenu(null))).register();
  } catch {}
  refresh();
  tick();
  queueSync();
  return { refresh, tonearm, isShown: () => !!mounted };
}


  const discogsLink = c => c?.link && /^https:\/\/www\.discogs\.com\//.test(c.link) ? c.link : "https://www.discogs.com";
  ui = createRealVinylUI({
    element: disc,
    settings: ls,
    getState: () => { const c = choices[pick]; return {
      source: c ? (c.own ? "own" : "discogs") : "none", discogsUrl: discogsLink(c), note: c ? "" : note,
      canTryAnother: choices.length > 1, crackle: crackOn, hasToken: !!ls.get("token") }; },
    onShown: () => update(!song),
    useOwnPhoto: useOwn,
    removeOwnPhoto: async () => { await drop("own:" + song.id); update(true); },
    tryAnotherPhoto: () => { pick = (pick + 1) % choices.length; showChoice(); },
    setCrackle: on => { crackOn = on; ls.set("crackle", on ? "1" : "0"); if (on) startCrackle(); },
    setToken: t => { ls.set("token", t); update(true); },
  });
  if (crackOn) startCrackle();
  // Browsers keep sound suspended until the first click
  document.addEventListener("pointerdown", () => { if (ac?.state === "suspended") ac.resume(); }, true);
  S.Player.addEventListener("songchange", () => update());
  requestAnimationFrame(frame); update();
  window.__realVinyl = { findDisc, cutDisc, useOwn, save, ui };
})();
