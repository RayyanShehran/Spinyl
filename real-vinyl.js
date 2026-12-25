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
  silver: { arm: "data:image/webp;base64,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", base: "data:image/webp;base64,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" },
  black: { arm: "data:image/webp;base64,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", base: "data:image/webp;base64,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" },
  armShadow: "data:image/webp;base64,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",
  baseShadow: "data:image/webp;base64,UklGRswEAABXRUJQVlA4WAoAAAAQAAAAdwAAdwAAQUxQSF8EAAANCQZtIznSydHx59y+IIjo/wSMP87CASrtioQNtG5aMA/tcmjJReQw3igX49GXFk+2bUuSJEmSiMx/zJUqgawlH0C6snbrQgvOGCImAIHDwplbUD/5pf8y0q8AAH/4FzwDMUAM9PAUw2gIIfbcMNgAVgxAjSeCwQyYpaElII8EDWsMwERAtGBPuoWBgf30YAUCZQ+C/QaaaUxmAplo0ijrMbSxibEMAsgiliLTU2iLGTRNQLs0hBZlj2CzBosGDS4fGkuTPGheIxvRpP3O7BJGGYk85NY0KyDBVpgBW6IH/GWXdYIWgOQjY9ZgoqWsOwPmw2BFSDANM7ZgeMWd4zBfy4RAxKUMY4OBrN0Klhk+6x0hNJrVpgUzDN/yIjeiGVtBIyALJgAYDbai2xzjA9WyKNNmYYhsLOvbwEs3ICwbCyoEW61mhsB6g2EfWHQTGjZLCSDLF4FJmQHGN0v3OdEAAFhgICwAmNCYGwBMCwwCrAHAaAGGGqyJOa/QABjYawBAli8QLEvDnPZFGixYgC8AAOwFLFiNZjodBoBhAQAAgAawUHODsCBhTAYWAACABTIhZnDYljGy9s8dGrC0jIh2+hdszQ1CwXbYJ2j6tAYCAAAAQmDNz0bT6TUaM4EBAAAASGNAY8pOxsUsTBstAAAAgEYjQ5acTVgylq1GAAAAAATrE5DzC6ExwJzTjEXD0MnVgllGZ5yYAYLl5NhguOJOumUEgnawtASMdsqJMcvCaOcKbe8QWGddW2Do66Bj7wSDs2kIwPQdzCxrIdZZKn72wbKj18Jq2sEdMDWM7GwHxCZzWllgbhBiueFkyA2nRYPs8ACrtixuqGiXxkEYNE03VC0ZdpYAQY3jnqktBquToS2Z0CwHw3o/gjbaudo0CGbv1tF1ZTC0ddJrAuLLsfubAIPRKYsRBOvwsAiNuUFaNKyd/AIZGM0ZC80KMpOD1yibDHaMDVyGJTYHF2KK6QNoAAAAwALIagxHFxCyPu0UbgB7W30wc1YXlDXHlWVlx7fwM1mGBbR/TBeyoPN0QcGwDKwBAIAWyEKY4XRokQHDAmQAADLAQu5UQ2DBApsGAGgCFixodtyxhAYLBoABCAAB0LiBEGABQ+DDAsDCCwaBNd1QWBAAwN8gA9EUAEBjN0Q0AYsJIJsJzKQMYGQEN8GGVkZD+BaYIYEFQyZm6IYBi5ZNaFkyxsIsIixrmNCYG0TT9FW2NAKAyQAYzcqm6SbmGuJTRgjWrDZpwTCyeVlzE4PFWvIJUQS2GhjDMK9Z6zYGjRirwYqQJhjGFrRFjNyrtXf6BC0Ar1kDa6x5p6/lGVrTrIB0qTBgWvOcDVgjG9G05GtrjBoPS80aLBqXAAFYLt4e8j+0mEFz+VgTI7SG9xm3aGxiLAMYmcSSx1CgD5ppTAYmE02a51BgYWBgC6YVCOR5alhjwJgA0eJhDEwMsLWG9tMeS4HJYDJiy+TRCaxmWFwMaZ6uIZh/o+Y/HAQAVlA4IEYAAABwBgCdASp4AHgAPrVaqlAnJSOioIgA4BaJaW7hdJAAT22IvEFRz2xF4gqOe2IvEFRz2xF4gqOe2IvEE2AA/v8Miw0AAAAA",
};

/* ------------------------------------------------------------------ layout
 * Everything is a percentage of the cover square. The record is centered in it
 * and as wide as it is; the arm's pivot sits in the empty top right corner.
 */
const RV_GEO = {
  record: { x: 50, y: 50, r: 50 },
  pivot: { x: 94, y: 7 },
  armLength: 66,
  restAngle: -5, // clear of the record's edge
  grooveOuter: 0.965, // share of the record's radius
  grooveInner: 0.42,
  // Sprite boxes relative to the pivot: left, top, width, height.
  arm: [-7, -10, 16, 79],
  base: [-8, -8, 16, 16],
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
  baseShadow.style.transform = "translate(3%, 3.6%)";
  baseShadow.style.opacity = 0.5;
  const foot = layer(RV_SPRITES.silver.base, base);
  const shadow = layer(RV_SPRITES.armShadow, arm, pad);
  const metal = layer(RV_SPRITES.silver.arm, arm);

  // Heights above the record, in % of the square; the light comes from the upper left.
  const PIVOT_HEIGHT = 2.6;
  const LIFT_HEIGHT = 2.2;
  const LIGHT = [0.62, 0.78];

  let angle = RV_GEO.restAngle;
  let lift = 1;
  let target = angle;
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
    /* "silver", "black" or "off" */
    setFinish(finish) {
      root.hidden = finish === "off";
      if (root.hidden) return;
      foot.src = RV_SPRITES[finish].base;
      metal.src = RV_SPRITES[finish].arm;
    },
    /* progress 0..1; the arm waits on its rest while paused */
    update(progress, isPlaying) {
      const nextTarget = isPlaying && progress !== null ? rvArmAngle(progress) : RV_GEO.restAngle;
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
  // Full screen, with or without lyrics. Newer builds only keep the inner class, if that.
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

function rvIsCover(img, track, min) {
  if (img.closest('.rv-overlay, [inert], [hidden], [aria-hidden="true"]')) return false;
  const id = rvArtId(img.currentSrc || img.src);
  if (!(id ? track.artIds.has(id) : track.urls.includes(img.src) || img.closest(RV_COVER_MARKERS))) return false;
  const { width: w, height: h } = img.getBoundingClientRect();
  return w >= min && Math.abs(w / h - 1) < 0.06;
}

function rvFindCover(track) {
  const [fullscreen, panel] = RV_SURFACES.map((s) => s.find());
  const inside = (root, surface) => {
    const img = root && [...root.querySelectorAll("img")].find((i) => rvIsCover(i, track, RV_MIN_COVER));
    return img ? { surface, root, img } : null;
  };
  return inside(fullscreen, "fullscreen") || rvFindBigCover(track, panel) || inside(panel, "panel");
}

/* Full screen again, for builds that rename even the classes above: nothing but
 * full screen shows the playing cover this large outside the main page. */
function rvFindBigCover(track, panel) {
  const min = Math.max(240, innerHeight * 0.35);
  for (const img of document.images) {
    if (panel?.contains(img) || img.closest('#main-view, .Root__main-view, [role="dialog"], [aria-modal="true"]')) continue;
    if (!rvIsCover(img, track, min)) continue;
    let root = img.parentElement;
    while (root.parentElement !== document.body && root.offsetWidth < innerWidth * 0.8) root = root.parentElement;
    return { surface: "fullscreen", root, img };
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
.rv-record { position: absolute; inset: 0; }
.rv-tonearm[hidden] { display: none; }
/* Its inner line keeps a black record visible on Spotify's dark panel. */
.rv-record::before { content: ""; position: absolute; inset: 0; border-radius: 50%;
  z-index: 1; box-shadow: 1.2cqw 1.6cqw 4cqw rgb(0 0 0 / .5), inset 0 0 0 1px rgb(255 255 255 / .14); }
.rv-disc { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 50%; will-change: transform; }
/* Light from the upper left, as on the tonearm. It stays still while the record turns. */
.rv-record::after { content: ""; position: absolute; inset: 0; border-radius: 50%; mix-blend-mode: screen;
  background: conic-gradient(from -45deg, rgb(255 250 242 / .20), transparent 9%, transparent 41%, rgb(235 242 255 / .11) 50%, transparent 59%, transparent 91%, rgb(255 250 242 / .20));
  mask: radial-gradient(closest-side, transparent 35%, #000 38%); }
.rv-tonearm + .rv-credit { text-shadow: 0 0 4px rgb(0 0 0 / .8); }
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
[data-rv-host]:hover .rv-overlay:not(.rv-idle) .rv-more, .rv-more:focus-visible, .rv-more[aria-expanded="true"] { opacity: 1; }
.rv-more:hover { background: rgb(0 0 0 / .8); }

.rv-menu { position: fixed; z-index: 10000; width: 248px; padding: 4px; border-radius: 4px; box-sizing: border-box;
  background: #282828; color: #eaeaea; box-shadow: 0 16px 24px rgb(0 0 0 / .3), 0 6px 8px rgb(0 0 0 / .2);
  font-size: 14px; line-height: 20px; }
.rv-menu button { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%;
  padding: 10px 12px; border: 0; border-radius: 2px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.rv-menu button:hover:not(:disabled), .rv-menu button:focus-visible { background: rgb(255 255 255 / .1); outline: none; }
.rv-menu button:disabled { opacity: .4; cursor: default; }
.rv-menu hr { height: 1px; margin: 0; border: 0; background: rgb(255 255 255 / .1); }
.rv-menu button span { color: #b3b3b3; }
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

/* Optional: album colors behind Spotify's own full screen and panel */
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
  let tintOn = store.get(TINT_KEY) === "on";
  const ARM_LOOKS = ["silver", "black", "off"];
  let armLook = ARM_LOOKS.includes(store.get("arm")) ? store.get("arm") : "silver";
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
  tonearm.setFinish(armLook);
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

  // Spotify's full screen clears its controls when the mouse rests, so the button goes too.
  let idleTimer = 0;
  document.addEventListener("mousemove", () => {
    overlay.classList.remove("rv-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => overlay.classList.add("rv-idle"), 2500);
  }, { passive: true, capture: true });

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
    const item = (label, run, { checked, disabled, keepOpen, value } = {}) => {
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
      const shown = value && b.appendChild(document.createElement("span"));
      if (shown) shown.textContent = value();
      b.addEventListener("click", () => {
        if (checked !== undefined) mark((checked = !checked));
        run(checked);
        if (shown) shown.textContent = value();
        else if (checked === undefined && !keepOpen) closeMenu(true);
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
    item("Tonearm", () => {
      armLook = ARM_LOOKS[(ARM_LOOKS.indexOf(armLook) + 1) % ARM_LOOKS.length];
      store.set("arm", armLook);
      tonearm.setFinish(armLook);
    }, { value: () => armLook[0].toUpperCase() + armLook.slice(1) });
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
