// Real Vinyl for Spotify (Spicetify extension)
// Puts the album's actual record, spinning with the music, where Spotify shows the cover.
// Order: your own photo > disc photo from Discogs > Spotify's own cover. Only real records are shown.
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
  // The graphite pressing comes first, then marbled ones, then other colors, then the pressing most people own.
  const isGraphite = r => (r.formats || []).some(f => /graphite/i.test([f.text, ...(f.descriptions || [])].join(" ")));
  const COLORS = /\b(red|blue|green|yellow|orange|purple|violet|pink|white|cream|ivory|bone|gold|golden|silver|bronze|copper|gr[ae]y|smoke|clear|transparent|translucent|turquoise|teal|aqua|cyan|mint|olive|lime|amber|brown|tan|beige|magenta|lavender|lilac|maroon|burgundy|crimson|coral|peach|colou?red|multi-?colou?r(ed)?|marbled?|splatter|swirl|galaxy|tie-dye|glitter|glow|smoky|opaque)\b/i;
  const isColored = r => (r.formats || []).some(f => COLORS.test((f.text || "").replace(/\b(clear|opaque|white|gold|silver|red|blue|green|yellow|orange) (labels?|sleeves?|vinyl labels?|stamps?|stickers?|print|text|letters)\b/gi, "").replace(/\b(opaque|solid) black\b|\bblack opaque\b/gi, "")));
  const isMarbled = r => (r.formats || []).some(f => /marbl|splatter|swirl|smok[ey]|galaxy|tie-dye|multi-?colou?r|tri-?colou?r/i.test(f.text || ""));
  const tier = r => isGraphite(r) ? 0 : isMarbled(r) ? 1 : isColored(r) ? 2 : 3;
  const order = (a, b) => a.rank - b.rank || b.score - a.score;
  async function searchDiscogs(song, alive, onFirst) {
    const album = clean(song.album);
    const found = await discogs("/database/search", { type: "release", format: "Vinyl", artist: song.artist, release_title: album, per_page: 100 });
    const want = plain(album), who = plain(song.artist);
    const all = (found.results || []).filter(r => { const t = plain(r.title || ""); return t.includes(want) && t.includes(who); })
      .sort((a, b) => tier(a) - tier(b) || (b.community?.have || 0) - (a.community?.have || 0));
    // Leave room for the popular ones, in case no colored pressing has a usable photo
    const special = all.filter(r => tier(r) < 3).slice(0, 6), hits = [...special, ...all.filter(r => tier(r) === 3).slice(0, 8 - special.length)];
    const out = [];
    for (const [rank, h] of hits.entries()) {
      if (!alive()) return null;
      const rel = await discogs("/releases/" + h.id, {});
      for (const im of (rel.images || []).filter(i => i.uri).slice(0, 12)) {
        if (!alive()) return null;
        try { const el = await photo(im.uri), d = findDisc(el);
          if (d && d.ok) out.push({ url: cutDisc(el, d).toDataURL("image/webp", 0.9), score: d.score, rank: isGraphite(rel) ? -1 : rank, link: rel.uri }); } catch {}
      }
      if (out.length >= 6) break;
      if (out.length && onFirst) { onFirst(out.slice().sort(order)); onFirst = null; } // no need to wait for the less wanted pressings
    }
    return out.sort(order);
  }

  // ---------- the record on screen ----------
  const disc = document.createElement("canvas"); disc.width = disc.height = SIZE; disc.className = "rv-disc";
  const dctx = disc.getContext("2d"); let ui = null;
  const tell = (msg, bad) => { try { S.showNotification(msg, !!bad); } catch {} };

  let song = null, choices = [], pick = 0, note = "", job = 0, shownAt = 0, photos = 0;
  const readSong = () => { const t = S.Player.data?.item || S.Player.data?.track; if (!t) return null; const m = t.metadata || {};
    const art = m.image_xlarge_url || m.image_large_url || m.image_url || "";
    return { title: m.title || t.name || "", artist: (m.artist_name || t.artists?.[0]?.name || ""), album: m.album_title || t.album?.name || "",
      id: m.album_uri || t.album?.uri || m.album_title || "", art: art.replace("spotify:image:", "https://i.scdn.co/image/") }; };

  function paint(src) { disc.dataset.photo = ++photos; dctx.clearRect(0, 0, SIZE, SIZE); dctx.drawImage(src, 0, 0, SIZE, SIZE); }
  const text = () => ui?.refresh();
  async function showChoice() { const c = choices[pick]; if (!c) return; const mine = job, i = await loadImg(c.url); if (mine === job) { paint(i); text(); } }
  // No real photo: nothing is made up, Spotify's cover stays and the menu says why
  const showNone = why => { note = why; text(); };

  async function update(force) {
    const s = readSong(); if (!s) { text(); return; }
    if (song && s.id === song.id && !force) { song = s; text(); return; }
    song = s; choices = []; pick = 0; shownAt = 0; const mine = ++job, alive = () => mine === job;
    const own = await load("own:" + s.id); if (!alive()) return;
    if (own) { choices = [{ url: own, own: true }]; return showChoice(); }
    const kept = await load("dg2:" + s.id); if (!alive()) return;
    if (kept && Date.now() - kept.at < SIX_HOURS) { choices = kept.list; shownAt = kept.at; return choices.length ? showChoice() : showNone("No photo of this record on Discogs. You can add your own."); }
    if (kept) drop("dg2:" + s.id);
    if (!ls.get("token")) return showNone("Add a Discogs token to find the real record, or use your own photo.");
    if (!ui.isShown()) { song = null; return; } // don't search while hidden
    showNone("Looking for the real record…");
    try {
      const list = await searchDiscogs(s, alive, first => { if (alive()) { choices = first; shownAt = Date.now(); showChoice(); } }); if (!alive() || !list) return;
      const now = choices[pick]?.url;
      choices = list; shownAt = Date.now(); save("dg2:" + s.id, { at: shownAt, list });
      if (list.length) { pick = Math.max(0, pick && list.findIndex(c => c.url === now)); if (list[pick].url === now) text(); else showChoice(); } else { note = "No photo of this record on Discogs. You can add your own."; text(); }
    } catch (e) { if (!alive()) return;
      note = { badtoken: "Discogs didn't accept that token. Paste a new one under Discogs token.", busy: "Discogs is busy. Skip back to this song in a minute." }[e.message] || "Couldn't reach Discogs. Skip back to this song to try again."; if (e.message === "badtoken") tell(note, true); text(); }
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
    crackle(S.Player.isPlaying() && choices.length > 0);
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
/*@@ui.js@@*/

  const discogsLink = c => c?.link && /^https:\/\/www\.discogs\.com\//.test(c.link) ? c.link : "https://www.discogs.com";
  try {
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
  } catch (e) { tell("Real Vinyl couldn't start: " + e.message, true); throw e; }
  if (crackOn) startCrackle();
  // Browsers keep sound suspended until the first click
  document.addEventListener("pointerdown", () => { if (ac?.state === "suspended") ac.resume(); }, true);
  S.Player.addEventListener("songchange", () => update());
  requestAnimationFrame(frame); update();
  window.__realVinyl = { findDisc, cutDisc, useOwn, save, ui };
})();
