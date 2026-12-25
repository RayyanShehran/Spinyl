// Real Vinyl for Spotify (Spicetify extension)
// Shows a photo of the album's actual record, spinning with the music.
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

  // ---------- screen ----------
  const css = document.createElement("style");
  css.textContent = `
  #rv{position:fixed;inset:0;z-index:9999;display:none;background:#1b1a18;color:#f2efe9;font-family:inherit;overflow:hidden;user-select:none}
  #rv.on{display:block}
  #rv .deck{position:absolute;left:50%;top:46%;width:min(74vh,66vw);aspect-ratio:1;transform:translate(-54%,-50%)}
  #rv .disc{position:absolute;inset:0;width:100%;height:100%;border-radius:50%;cursor:pointer;will-change:transform}
  #rv .shade{position:absolute;inset:0;border-radius:50%;box-shadow:0 2.5vh 5vh rgba(0,0,0,.55);pointer-events:none}
  #rv svg.arm{position:absolute;left:-10%;top:-10%;width:150%;height:120%;overflow:visible;pointer-events:none;filter:drop-shadow(0 10px 7px rgba(0,0,0,.45))}
  #rv .info{position:absolute;left:32px;bottom:28px;max-width:46vw}
  #rv .song{font-size:26px;font-weight:700;line-height:1.2}
  #rv .who{font-size:16px;opacity:.75;margin-top:2px}
  #rv .from{font-size:13px;opacity:.7;margin-top:10px} #rv .from a{color:inherit;text-decoration:underline}
  #rv .btns{position:absolute;right:32px;bottom:28px;display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;max-width:46vw}
  #rv button{font:inherit;font-size:14px;font-weight:600;color:#f2efe9;background:rgba(255,255,255,.11);border:0;border-radius:6px;padding:9px 14px;cursor:pointer}
  #rv button:hover{background:rgba(255,255,255,.2)} #rv button:focus-visible,#rv input:focus-visible{outline:2px solid #f2efe9;outline-offset:2px}
  #rv button[hidden]{display:none}
  #rv .x{position:absolute;right:32px;top:24px}
  #rv.drop::after{content:"Drop a photo of the record";position:absolute;inset:16px;border:2px dashed #f2efe9;border-radius:10px;display:grid;place-items:center;font-size:24px;font-weight:700;background:rgba(0,0,0,.6)}
  #rv form{position:absolute;right:32px;bottom:82px;width:min(360px,80vw);background:#2b2926;border-radius:8px;padding:18px;display:none;font-size:14px;line-height:1.5}
  #rv form.on{display:block} #rv form a{color:inherit}
  #rv input[type=password]{width:100%;box-sizing:border-box;margin:10px 0;padding:9px;border-radius:5px;border:1px solid #6d6860;background:#1b1a18;color:inherit;font:inherit}
  .rv-mini{position:absolute!important;inset:0;width:100%;height:100%;border-radius:50%;z-index:3;pointer-events:none}
  .rv-host{position:relative} .rv-host img{opacity:0!important}
  @media(max-width:760px){#rv .deck{width:78vw;top:38%;transform:translate(-56%,-50%)}#rv .info{left:18px;right:18px;max-width:none;bottom:112px}#rv .btns{left:18px;right:18px;max-width:none;bottom:18px;justify-content:flex-start;gap:6px}#rv button{padding:8px 10px;font-size:13px}#rv .song{font-size:21px}#rv .x{right:18px;top:16px}#rv form{right:18px;bottom:130px}}`;
  document.head.append(css);
  const root = document.createElement("div"); root.id = "rv";
  root.innerHTML = `<div class="deck"><div class="shade"></div><canvas class="disc" width="${SIZE}" height="${SIZE}" role="button" aria-label="Play or pause"></canvas>
    <svg class="arm" viewBox="-120 -120 1500 1200"><g class="g">
      <rect x="-15" y="-104" width="30" height="62" rx="5" fill="#8d8a85"/><path d="M0 -50V610" stroke="#d8d6d2" stroke-width="11" stroke-linecap="round"/><path d="M-3 -40V600" stroke="#fff" stroke-width="2.5" opacity=".7"/>
      <path d="M-13 590h26l6 74q0 10-10 10h-18q-10 0-10-10z" fill="#2a2927"/><path d="M0 674v8" stroke="#eee" stroke-width="3"/></g>
      <g class="base"><circle r="52" fill="#3a3835"/><circle r="34" fill="#a9a6a0"/><circle r="17" fill="#d8d6d2"/></g></svg></div>
    <div class="info"><div class="song"></div><div class="who"></div><div class="from"></div></div>
    <form><b>Connect Discogs</b><br>Paste a free token from <a href="https://www.discogs.com/settings/developers">your Discogs developer settings</a>. It stays on this computer.
      <input type="password" autocomplete="off" aria-label="Discogs token"><button type="submit">Save token</button>
      <p style="opacity:.7;font-size:12px;margin:12px 0 0">This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs.</p></form>
    <div class="btns"><button data-a="next" hidden>Try another photo</button><button data-a="own">Use my own photo</button><button data-a="reset" hidden>Remove my photo</button><button data-a="crackle">Crackle off</button><button data-a="token">Discogs</button></div>
    <button class="x" data-a="close">Close</button><input type="file" accept="image/*" hidden>`;
  document.body.append(root);
  const $ = s => root.querySelector(s), disc = $(".disc"), dctx = disc.getContext("2d"), file = $("input[type=file]"), form = $("form");
  const arm = $(".g"), PIV = { x: 1085, y: 90 }, LEN = 682; // record is 900 wide, centre 450,450
  $(".base").setAttribute("transform", `translate(${PIV.x} ${PIV.y})`);

  let song = null, choices = [], pick = 0, note = "", job = 0, mini = null;
  const readSong = () => { const t = S.Player.data?.item || S.Player.data?.track; if (!t) return null; const m = t.metadata || {};
    const art = m.image_xlarge_url || m.image_large_url || m.image_url || "";
    return { title: m.title || t.name || "", artist: (m.artist_name || t.artists?.[0]?.name || ""), album: m.album_title || t.album?.name || "",
      id: m.album_uri || t.album?.uri || m.album_title || "", art: art.replace("spotify:image:", "https://i.scdn.co/image/") }; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function paint(src) { dctx.clearRect(0, 0, SIZE, SIZE); dctx.drawImage(src, 0, 0, SIZE, SIZE); if (mini) mini.getContext("2d").drawImage(disc, 0, 0, mini.width, mini.height); }
  function text() {
    $(".song").textContent = song?.title || "Nothing playing"; $(".who").textContent = song ? `${song.artist}, ${song.album}` : "";
    const c = choices[pick]; const link = c?.link && /^https:\/\/www\.discogs\.com\//.test(c.link) ? c.link : "https://www.discogs.com";
    $(".from").innerHTML = c?.own ? "Your photo" : c ? `Real record. <a href="${esc(link)}">Data provided by Discogs.</a>` : esc(note);
    $("[data-a=next]").hidden = choices.length < 2; $("[data-a=reset]").hidden = !c?.own;
  }
  async function showChoice() { const c = choices[pick]; if (!c) return; const mine = job, i = await loadImg(c.url); if (mine === job) { paint(i); text(); } }
  async function showCover(why) { const mine = job; note = why; let i = null; try { i = await loadImg(song.art, true); } catch { try { i = await loadImg(song.art); } catch {} }
    if (mine === job && !choices.length) { paint(coverDisc(i)); text(); } }

  async function update(force) {
    const s = readSong(); if (!s) { text(); return; }
    if (song && s.id === song.id && !force) { song = s; text(); return; }
    song = s; choices = []; pick = 0; const mine = ++job, alive = () => mine === job;
    const own = await load("own:" + s.id); if (!alive()) return;
    if (own) { choices = [{ url: own, own: true }]; return showChoice(); }
    const kept = await load("dg:" + s.id); if (!alive()) return;
    if (kept && Date.now() - kept.at < SIX_HOURS) { choices = kept.list; return choices.length ? showChoice() : showCover("No photo of this record found, so here's the cover."); }
    if (kept) drop("dg:" + s.id);
    if (!ls.get("token")) return showCover("Connect Discogs to find the real record, or use your own photo.");
    if (!root.classList.contains("on") && !mini) { song = null; return; } // don't search while hidden
    await showCover("Looking for the real record…"); if (!alive()) return;
    try {
      const list = await searchDiscogs(s, alive); if (!alive() || !list) return;
      choices = list; save("dg:" + s.id, { at: Date.now(), list });
      if (list.length) showChoice(); else { note = "No photo of this record found, so here's the cover."; text(); }
    } catch (e) { if (!alive()) return;
      note = { badtoken: "Discogs didn't accept that token. Paste a new one under Discogs.", busy: "Discogs is busy. Skip back to this song in a minute." }[e.message] || "Couldn't reach Discogs, so here's the cover."; text(); }
  }

  async function useOwn(f) {
    if (!f || !song || !f.type.startsWith("image/")) return; const mine = ++job, id = song.id, url = URL.createObjectURL(f);
    try { const img = await loadImg(url), d = findDisc(img);
      if (mine !== job) return;
      if (!d || !d.ok) { $(".from").textContent = "Couldn't find a whole record in that photo. Try one taken straight on, with the full disc showing."; return; }
      const cut = cutDisc(img, d).toDataURL("image/webp", 0.92); choices = [{ url: cut, own: true }]; pick = 0; save("own:" + id, cut); showChoice();
    } catch { $(".from").textContent = "Couldn't open that photo. Try a JPG or PNG."; } finally { URL.revokeObjectURL(url); }
  }

  // ---------- motion ----------
  let ang = 0, vel = 0, armPhi = null, last = performance.now();
  const D = Math.hypot(PIV.x - 450, PIV.y - 450), toC = Math.atan2(450 - PIV.y, 450 - PIV.x);
  const phiFor = r => Math.acos(Math.min(1, Math.max(-1, (D * D + LEN * LEN - r * r) / (2 * D * LEN))));
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (root.classList.contains("on") || mini) {
      const on = S.Player.isPlaying(); vel += ((on ? 200 : 0) - vel) * (1 - Math.exp(-dt / (on ? 0.35 : 0.6))); if (!on && vel < 0.4) vel = 0; // 200 degrees a second is 33 1/3 rpm
      ang = (ang + vel * dt) % 360; disc.style.transform = `rotate(${ang}deg)`; if (mini) mini.style.transform = `rotate(${ang}deg)`;
      const pr = Math.min(1, Math.max(0, S.Player.getProgressPercent?.() || 0)), goal = phiFor(on ? 450 * (0.95 - 0.53 * pr) : 650);
      armPhi = armPhi === null ? goal : armPhi + (goal - armPhi) * (1 - Math.exp(-dt / 0.28));
      arm.setAttribute("transform", `translate(${PIV.x} ${PIV.y}) rotate(${(toC - armPhi) * 180 / Math.PI - 90})`);
      crackle(on);
    }
    requestAnimationFrame(frame);
  }

  // soft crackle, made on the fly so there is no sound file
  let ac = null, gain = null, crackOn = ls.get("crackle") === "1";
  function crackle(on) { if (gain) gain.gain.setTargetAtTime(crackOn && on && root.classList.contains("on") ? 0.35 : 0, ac.currentTime, 0.15); }
  function startCrackle() { if (ac) return; ac = new AudioContext(); const n = ac.sampleRate * 7, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let lp = 0;
    for (let i = 0; i < n; i++) { lp += 0.05 * (Math.random() * 2 - 1 - lp); d[i] = lp * 0.05; }
    for (let k = 0; k < 85; k++) { const at = Math.floor(Math.random() * (n - 400)), a = Math.pow(Math.random(), 3) * 0.5 + 0.03; for (let i = 0; i < 200; i++) d[at + i] += a * Math.exp(-i / 22) * (Math.random() * 2 - 1); }
    const s = ac.createBufferSource(); s.buffer = b; s.loop = true; gain = ac.createGain(); gain.gain.value = 0; s.connect(gain).connect(ac.destination); s.start(); }
  const crackText = () => { $("[data-a=crackle]").textContent = crackOn ? "Crackle on" : "Crackle off"; };

  // ---------- record in the Now Playing panel ----------
  function mountMini() {
    const host = document.querySelector(".main-nowPlayingView-coverArtContainer");
    if (host && !host.querySelector(".rv-mini")) { host.classList.add("rv-host"); mini = document.createElement("canvas"); mini.className = "rv-mini"; mini.width = mini.height = 500; host.append(mini);
      mini.getContext("2d").drawImage(disc, 0, 0, 500, 500); update(!song); }
    else if (!host) mini = null;
  }

  // ---------- controls ----------
  const open = () => { root.classList.add("on"); if (crackOn) startCrackle(); update(!choices.length); };
  const close = () => { root.classList.remove("on"); form.classList.remove("on"); crackle(false); };
  const acts = { close, own: () => file.click(), token: () => { form.classList.toggle("on"); if (form.classList.contains("on")) form.querySelector("input").focus(); },
    next: () => { pick = (pick + 1) % choices.length; showChoice(); },
    reset: async () => { await drop("own:" + song.id); update(true); },
    crackle: () => { crackOn = !crackOn; ls.set("crackle", crackOn ? "1" : "0"); if (crackOn) startCrackle(); crackText(); } };
  root.addEventListener("click", e => { const a = e.target.closest("[data-a]"); if (a) acts[a.dataset.a](); });
  disc.addEventListener("click", () => S.Player.togglePlay());
  form.addEventListener("submit", e => { e.preventDefault(); const i = form.querySelector("input"); if (!i.value.trim()) return; ls.set("token", i.value.trim()); i.value = ""; form.classList.remove("on"); update(true); });
  file.addEventListener("change", () => { useOwn(file.files[0]); file.value = ""; });
  root.addEventListener("dragover", e => { e.preventDefault(); root.classList.add("drop"); });
  root.addEventListener("dragleave", e => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) root.classList.remove("drop"); });
  root.addEventListener("drop", e => { e.preventDefault(); root.classList.remove("drop"); useOwn(e.dataTransfer.files[0]); });
  document.addEventListener("paste", e => { if (!root.classList.contains("on")) return; const f = [...e.clipboardData.files].find(f => f.type.startsWith("image/")); if (f) { e.preventDefault(); useOwn(f); } });
  document.addEventListener("keydown", e => { if (e.altKey && e.code === "KeyR") { e.preventDefault(); root.classList.contains("on") ? close() : open(); }
    else if (e.key === "Escape" && root.classList.contains("on")) close(); });
  S.Player.addEventListener("songchange", () => update());
  try { new S.Topbar.Button("Real Vinyl", '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 0a8 8 0 100 16A8 8 0 008 0zm0 1.500a6.500 6.500 0 110 13 6.500 6.500 0 010-13zM8 5a3 3 0 100 6 3 3 0 000-6zm0 2.200a.8.8 0 110 1.600.8.8 0 010-1.600z"/></svg>', open); } catch {}
  setInterval(mountMini, 1000); crackText(); requestAnimationFrame(frame); update();
  window.__realVinyl = { findDisc, cutDisc, open, useOwn, save };
})();
