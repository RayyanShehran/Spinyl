  // ---------- a makeshift record, for albums without a photo of a real one ----------
  // Designed from the album's own cover and drawn at full size, so it is always sharp. The menu says that it is made up.
  // Runs in a worker, so it only uses what it is given.

  /* The cover's colors by area, and how busy it is. */
  function readCover(cover) {
    const n = 72, c = new OffscreenCanvas(n, n), x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high"; x.drawImage(cover, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data, px = [];
    for (let i = 0; i < d.length; i += 4) px.push([d[i], d[i + 1], d[i + 2]]);
    const gap = (a, b) => Math.hypot((a[0] - b[0]) * 0.6, (a[1] - b[1]) * 0.8, (a[2] - b[2]) * 0.5);
    // Six groups of similar pixels, each started as far as possible from the others
    const mid = [px[(n * n) >> 1]];
    while (mid.length < 6) { let far = -1, at = null; for (const p of px) { const g = Math.min(...mid.map(m => gap(m, p))); if (g > far) { far = g; at = p; } } mid.push(at); }
    let groups = [];
    for (let round = 0; round < 8; round++) {
      groups = mid.map(() => [0, 0, 0, 0]);
      for (const p of px) { let best = 0, g = 1e9; mid.forEach((m, k) => { const v = gap(m, p); if (v < g) { g = v; best = k; } }); const s = groups[best]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
      groups.forEach((s, k) => { if (s[3]) mid[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    }
    let edges = 0; for (let j = 1; j < n; j++) for (let i = 1; i < n; i++) if (gap(px[j * n + i], px[j * n + i - 1]) + gap(px[j * n + i], px[(j - 1) * n + i]) > 45) edges++;
    const spread = c => Math.max(...c) - Math.min(...c), light = c => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    const found = mid.map((rgb, k) => ({ rgb, area: groups[k][3] / px.length })).filter(c => c.area > 0.012);
    // The vinyl itself: the color that stands out most for the area it covers
    const base = [...found].sort((a, b) => (spread(b.rgb) + 0.25 * light(b.rgb) + 12) * b.area ** 0.45 - (spread(a.rgb) + 0.25 * light(a.rgb) + 12) * a.area ** 0.45)[0].rgb;
    const inks = []; // up to three more, each different from all before
    const rest = found.map(c => c.rgb).filter(c => c !== base);
    while (inks.length < 3 && rest.length) {
      rest.sort((a, b) => Math.min(...[base, ...inks].map(c => gap(c, b))) - Math.min(...[base, ...inks].map(c => gap(c, a))));
      const next = rest.shift(); if (Math.min(...[base, ...inks].map(c => gap(c, next))) < 22) break; inks.push(next);
    }
    // A cover in a single color: a lighter and a darker shade of it
    if (!inks.length) inks.push(light(base) > 110 ? base.map(v => v * 0.35) : base.map(v => 255 - (255 - v) * 0.35));
    const pigment = c => { const y = light(c), s = spread(c) < 14 ? 1 : 1.18; return c.map(v => Math.min(250, Math.max(10, y + (v - y) * s))); };
    return { base: pigment(base), inks: inks.map(pigment), busy: edges / px.length };
  }

  function pressCover(cover, look, design, seed, size) {
    const c = new OffscreenCanvas(size, size), x = c.getContext("2d", { willReadFrequently: true }), R = size / 2, { base, inks } = look;
    let state = seed >>> 0 || 1; const rnd = () => { state = Math.imul(state ^ (state >>> 15), state | 1); state ^= state + Math.imul(state ^ (state >>> 7), state | 61); return ((state ^= state >>> 14) >>> 0) / 4294967296; };
    const css = (p, a = 1) => `rgb(${p.map(v => Math.round(v)).join(" ")} / ${a})`, light = p => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];
    // Smooth noise
    const P = new Uint8Array(512), G = new Float32Array(256); for (let i = 0; i < 256; i++) { P[i] = i; G[i] = rnd(); }
    for (let i = 255; i > 0; i--) { const j = rnd() * (i + 1) | 0; [P[i], P[j]] = [P[j], P[i]]; } for (let i = 0; i < 256; i++) P[i + 256] = P[i];
    const noise = (a, b) => { const i = Math.floor(a), j = Math.floor(b); let u = a - i, v = b - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const m = i & 255, k = j & 255, q = P[m], w = P[m + 1];
      return (G[P[q + k]] * (1 - u) + G[P[w + k]] * u) * (1 - v) + (G[P[q + k + 1]] * (1 - u) + G[P[w + k + 1]] * u) * v; };
    const fbm = (a, b, n) => { let s = 0, w = 0.5, t = 0; for (let k = 0; k < n; k++) { s += w * noise(a, b); t += w; a = a * 2.03 + 17.1; b = b * 2.03 + 9.7; w *= 0.5; } return s / t; };
    const step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

    if (design === "picture disc") { x.imageSmoothingQuality = "high"; x.drawImage(cover, 0, 0, size, size); }
    else if (design === "splatter") {
      x.fillStyle = css(base); x.fillRect(0, 0, size, size);
      // Pellets melt in the press and are pushed outwards, so the drops become streaks towards the edge
      inks.forEach((ink, k) => {
        const many = [230, 150, 90][k];
        for (let i = 0; i < many; i++) {
          const a = rnd() * 2 * Math.PI, far = 0.3 + 0.72 * Math.sqrt(rnd()), big = rnd() ** 3.2, wide = R * (0.0035 + 0.02 * big), long = wide * (1.4 + 7 * rnd() * far * far);
          x.save(); x.translate(R, R); x.rotate(a); x.fillStyle = css(ink, 0.82 + 0.18 * rnd()); x.beginPath();
          const at = R * far, m = 14, up = [], down = []; // a drop with an uneven outline, thick in front and thin behind
          for (let s = 0; s <= m; s++) { const t = s / m, w = wide * Math.sin(Math.PI * t ** 0.62) * (0.75 + 0.5 * rnd()), px = at + (t - 0.5) * 2 * long; up.push([px, -w]); down.unshift([px, w]); }
          const line = [...up, ...down]; x.moveTo((line[0][0] + line.at(-1)[0]) / 2, 0);
          for (let s = 0; s < line.length; s++) { const q = line[s], r = line[(s + 1) % line.length]; x.quadraticCurveTo(q[0], q[1], (q[0] + r[0]) / 2, (q[1] + r[1]) / 2); }
          x.fill();
          for (let s = rnd() * 5 | 0; s > 0; s--) { x.beginPath(); x.arc(at + long * (1.1 + rnd() * 1.5), (rnd() - 0.5) * wide * 5, wide * (0.08 + 0.2 * rnd()), 0, 7); x.fill(); }
          x.restore();
        }
      });
    }
    const im = x.getImageData(0, 0, size, size), o = im.data, marbled = design === "marbled", flat = design === "picture disc" ? 0.6 : 1;
    const gaps = []; for (let r = 0.9; r > 0.46; r -= 0.075 + 0.05 * rnd()) gaps.push(r); // between the songs
    const rings = new Float32Array(R + 2 | 0); for (let i = 0; i < rings.length; i++) rings[i] = (rnd() - 0.5) * 0.05 + (noise(i * 0.09, 3) - 0.5) * 0.07;
    const pale = light(base) > 150;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const dx = (i + 0.5 - R) / R, dy = (j + 0.5 - R) / R, r = Math.hypot(dx, dy), k = (j * size + i) * 4; if (r > 1.003) { o[k + 3] = 0; continue; }
      if (r < 0.33) continue; // under the label
      let p0 = o[k], p1 = o[k + 1], p2 = o[k + 2];
      if (marbled) {
        // Swirls that are dragged round and outwards by the press
        const turn = 0.9 * (1 - r), ct = Math.cos(turn), st = Math.sin(turn), u = (dx * ct - dy * st) * 1.7 + 5, v = (dx * st + dy * ct) * 1.7 + 5;
        const a = fbm(u, v, 4), b = fbm(u + 7.3, v + 2.9, 4), s = u + 2.6 * (a - 0.5), t = v + 2.6 * (b - 0.5);
        const cloud = 0.88 + 0.24 * fbm(s * 1.6 + 3, t * 1.6 + 8, 4); p0 = base[0] * cloud; p1 = base[1] * cloud; p2 = base[2] * cloud;
        for (let q = 0; q < inks.length; q++) {
          const f = fbm(s * 1.25 + 31 * q + 11, t * 1.25 + 13 * q, 5), vein = 1 - Math.abs(2 * f - 1), body = step(0.55 + 0.04 * q, 0.7 + 0.03 * q, f);
          const m = Math.min(0.96, 0.9 * body + 0.75 * step(0.93, 0.995, vein) * step(0.4, 0.6, fbm(s * 0.9 + 50 + q * 9, t * 0.9, 2))), ink = inks[q];
          p0 += (ink[0] - p0) * m; p1 += (ink[1] - p1) * m; p2 += (ink[2] - p2) * m;
        }
      }
      // Grooves: fine rings that catch a little light, dark lines between the songs, a smooth rim and run-out
      const at = r * R, w = at | 0, f = at - w, grooved = step(0.385, 0.4, r) * (1 - step(0.968, 0.975, r));
      let shade = 1 + (rings[w] * (1 - f) + rings[w + 1] * f) * grooved * flat;
      for (const g of gaps) { const e = Math.abs(r - g) * R; if (e < 3) shade -= (0.13 - 0.043 * e) * flat; }
      shade -= 0.1 * step(0.985, 1, r) + 0.07 * (1 - step(0, 1.6, Math.abs(r - 0.972) * R)) + 0.08 * (1 - step(0.33, 0.352, r));
      // Light on the grooves, in two soft fans
      const ang = Math.atan2(dy, dx), fan = Math.max(0, Math.cos(2 * (ang + 0.75))) ** 10 * grooved * (0.6 + 8 * Math.abs(rings[w])), shine = (pale ? 16 : 24) * fan * flat;
      o[k] = p0 * shade + shine; o[k + 1] = p1 * shade + shine; o[k + 2] = p2 * shade + shine; o[k + 3] = 255 * Math.min(1, Math.max(0, (1.002 - r) * R));
    }
    x.putImageData(im, 0, 0);
    if (design !== "picture disc") { // the label carries the cover
      x.save(); x.beginPath(); x.arc(R, R, R * 0.33, 0, 7); x.clip(); x.imageSmoothingQuality = "high"; const w = R * 0.67; x.drawImage(cover, R - w / 2, R - w / 2, w, w); x.restore();
      x.lineWidth = size / 700; x.strokeStyle = "rgb(0 0 0 / .35)"; x.beginPath(); x.arc(R, R, R * 0.33, 0, 7); x.stroke();
    }
    // The pressed ring around the hole, and the hole
    x.lineWidth = size / 800; x.strokeStyle = "rgb(0 0 0 / .16)"; x.beginPath(); x.arc(R, R, R * 0.11, 0, 7); x.stroke(); x.strokeStyle = "rgb(255 255 255 / .18)"; x.beginPath(); x.arc(R, R, R * 0.1125, 0, 7); x.stroke();
    x.fillStyle = "#0b0b0b"; x.beginPath(); x.arc(R, R, R * 0.024, 0, 7); x.fill(); x.strokeStyle = "rgb(255 255 255 / .3)"; x.stroke();
    return c;
  }

  let presser = null;
  function press(cover, design, seed) {
    presser ||= new Worker(URL.createObjectURL(new Blob([`${readCover};${pressCover};
      onmessage=async({data:{cover,design,seed,size},ports:[to]})=>{try{const c=pressCover(cover,readCover(cover),design,seed,size);to.postMessage(await c.convertToBlob({type:"image/webp",quality:.94}))}catch(e){to.postMessage(null)}}`], { type: "text/javascript" })));
    return new Promise((res, rej) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = ({ data }) => { port1.close(); data ? res(asText(data)) : rej(new Error("design")); }; presser.onerror = rej;
      presser.postMessage({ cover, design, seed, size: FULL }, [port2]); });
  }
  // The three designs for an album, the one that suits it best first. The same album always gets the same ones.
  let designed = null; // of the album that plays
  async function designsFor(song) {
    if (designed?.id === song.id) return designed.designs;
    const img = song.art && await rvLoadFirst([song.art.replace("ab67616d00001e02", "ab67616d0000b273"), song.art]); // the large one if there is one
     if (!img) return null;
    const cover = await createImageBitmap(img), { base } = readCover(cover), seed = [...song.id].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
    // Vinyl in a dull color looks dull, so there the picture itself goes on the record
    const dull = Math.max(...base) - Math.min(...base) < 60, colored = seed & 4 ? ["marbled", "splatter"] : ["splatter", "marbled"];
    const designs = (dull ? ["picture disc", ...colored] : [...colored, "picture disc"]).map(made => ({ made, px: FULL, press: () => press(cover, made, seed) }));
    designed = { id: song.id, designs }; return designs;
  }
