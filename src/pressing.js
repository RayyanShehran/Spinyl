/* ------------------------------------------------------------------ pressing
 * The record shown when there is no photo of the real one: marbled, slightly
 * see-through vinyl in the cover's colors, with the cover as its label. The same
 * album always gives the same marbling.
 */
function rvNoise(seed) {
  let s = 2166136261;
  for (const ch of String(seed)) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  const random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const N = 32;
  const grid = Float32Array.from({ length: N * N * N }, random);
  const smooth = (t) => t * t * (3 - 2 * t);
  /* smooth 3D value noise, 0..1 */
  const noise = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi);
    const x0 = xi & 31, x1 = (xi + 1) & 31, y0 = (yi & 31) * N, y1 = ((yi + 1) & 31) * N;
    const z0 = (zi & 31) * N * N, z1 = ((zi + 1) & 31) * N * N;
    const a = grid[z0 + y0 + x0] + (grid[z0 + y0 + x1] - grid[z0 + y0 + x0]) * u;
    const b = grid[z0 + y1 + x0] + (grid[z0 + y1 + x1] - grid[z0 + y1 + x0]) * u;
    const c = grid[z1 + y0 + x0] + (grid[z1 + y0 + x1] - grid[z1 + y0 + x0]) * u;
    const d = grid[z1 + y1 + x0] + (grid[z1 + y1 + x1] - grid[z1 + y1 + x0]) * u;
    const e = a + (b - a) * v;
    return e + (c + (d - c) * v - e) * w;
  };
  return { noise, random };
}

/* Vinyl colors for a cover: a milky base and up to three pigments, as [r, g, b]. */
function rvPigments(img) {
  const c = document.createElement("canvas");
  c.width = c.height = 48;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0, 48, 48);
  const { hues, light } = rvHues(x.getImageData(0, 0, 48, 48).data);
  const rgb = (l, ch, h) => {
    x.fillStyle = `oklch(${l} ${ch} ${h})`;
    x.fillRect(0, 0, 1, 1);
    return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };
  const apart = (a, b) => Math.abs(((a.h - b.h + 540) % 360) - 180);
  const picked = [];
  for (const h of hues) if (picked.length < 3 && h.w > hues[0].w * 0.06 && picked.every((p) => apart(p, h) > 32)) picked.push(h);
  if (!picked.length) {
    // A black and white cover gets smoky grey vinyl.
    return { base: rgb(0.5 + light * 0.3, 0.004, 80), pigments: [rgb(0.2, 0.004, 260), rgb(0.42, 0.006, 260)] };
  }
  return {
    base: rgb(0.74, Math.min(0.04, picked[0].c * 0.35), picked[0].h),
    pigments: picked.map((p) => rgb(Math.min(0.6, Math.max(0.42, p.l * 0.9)), Math.min(0.2, Math.max(0.135, p.c * 1.2)), p.h)),
  };
}

function rvPressing(img, seed, SIZE) {
  const { base, pigments } = rvPigments(img); // throws if the cover's pixels can't be read
  const { noise, random } = rvNoise(seed);
  const R = SIZE / 2;

  // The marbling is soft, so half size is plenty for it.
  const M = SIZE >> 1;
  const marble = document.createElement("canvas");
  marble.width = marble.height = M;
  const mx = marble.getContext("2d");
  const pixels = mx.createImageData(M, M);
  const p = pixels.data;
  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ramp = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const u = (i + 0.5) / M * 2 - 1, v = (j + 0.5) / M * 2 - 1, r = Math.hypot(u, v);
    if (r > 1.01 || r < 0.32) continue;
    // Vinyl is pressed outwards from the middle, which drags the colors into
    // spokes: the pattern changes quickly around the disc and slowly along it.
    const wx = noise(u * 2.2 + 3, v * 2.2, 1.5) - 0.5, wy = noise(u * 2.2, v * 2.2 + 7, 8.5) - 0.5;
    const turn = (noise(u * 1.3, v * 1.3, 20) - 0.5) * 1.1 + wx * 0.5;
    const ct = Math.cos(turn), st = Math.sin(turn), nx = u / r, ny = v / r;
    const dx = nx * ct - ny * st, dy = nx * st + ny * ct, along = r * 1.7 + wy * 1.6;
    let cr = base[0], cg = base[1], cb = base[2];
    // cloudiness of the clear vinyl
    const cloud = 0.8 + 0.34 * noise(u * 3 + wx * 3, v * 3 + wy * 3, 4);
    cr *= cloud; cg *= cloud; cb *= cloud;
    pigments.forEach((ink, k) => {
      const z = 40 * k + along;
      const wide = noise(dx * 2.6 + 9 * k, dy * 2.6, z);
      const streak = noise(dx * 9 + wx * 5, dy * 9 + 5 * k, z * 1.5 + 3);
      const fine = noise(dx * 24 + wy * 6, dy * 24 + 3 * k, z * 2.4 + 6);
      const smoke = noise(u * 26 + wx * 20, v * 26 + wy * 20, 5 * k + along * 3);
      const body = ramp(wide * 0.52 + streak * 0.3 + (fine * 0.6 + smoke * 0.4) * 0.18, 0.46, 0.76) * (0.35 + 0.35 * fine + 0.35 * smoke);
      const vein = (1 - ramp(Math.abs(streak * 0.7 + fine * 0.3 - 0.5), 0, 0.11)) * ramp(wide, 0.38, 0.62) * (0.15 + 0.6 * smoke);
      const a = clamp(body + vein) * (k ? 0.84 : 0.8);
      cr += (ink[0] - cr) * a; cg += (ink[1] - cg) * a; cb += (ink[2] - cb) * a;
    });
    // white wisps
    const w1 = noise(dx * 6 + wx * 9, dy * 6 + wy * 9, along * 2 + 60), w2 = noise(dx * 17 + 4, dy * 17, along * 3 + 70);
    const w3 = noise(u * 34 + wx * 30, v * 34 + wy * 30, 77);
    const wisp = (1 - ramp(Math.abs(w1 - 0.5 + (w3 - 0.5) * 0.09), 0, 0.075)) * ramp(w2, 0.4, 0.75) * (0.15 + 0.75 * w3);
    cr += (246 - cr) * wisp; cg += (244 - cg) * wisp; cb += (240 - cb) * wisp;
    const k = (j * M + i) * 4, grain = 0.95 + 0.1 * noise(u * 60, v * 60, 11);
    p[k] = cr * grain; p[k + 1] = cg * grain; p[k + 2] = cb * grain; p[k + 3] = 255;
  }
  mx.putImageData(pixels, 0, 0);

  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  x.save();
  x.beginPath(); x.arc(R, R, R - 1, 0, 7); x.clip();
  x.drawImage(marble, 0, 0, SIZE, SIZE);

  // Grooves: fine rings, quieter and louder like music, with a gap between songs
  const ring = (r, width, style) => { x.strokeStyle = style; x.lineWidth = width; x.beginPath(); x.arc(R, R, r, 0, 7); x.stroke(); };
  const songs = 4 + Math.floor(random() * 3), gaps = [];
  for (let k = 1; k < songs; k++) gaps.push(0.43 + (0.53 * (k + (random() - 0.5) * 0.5)) / songs);
  for (let r = 0.415; r < 0.972; r += 2.1 / R) {
    if (gaps.some((g) => Math.abs(g - r) < 0.0045)) continue;
    const loud = 0.45 + 0.55 * noise(r * 60, 2, 90);
    ring(r * R, 1, `rgb(20 12 16 / ${(0.05 + 0.10 * loud * random()).toFixed(3)})`);
    ring(r * R + 1, 0.8, `rgb(255 255 255 / ${(0.02 + 0.06 * loud * random()).toFixed(3)})`);
  }
  for (const g of gaps) { ring(g * R, R * 0.008, "rgb(255 255 255 / .07)"); ring(g * R - R * 0.005, 1, "rgb(20 12 16 / .22)"); }
  // the thicker, darker middle and outer edge
  const shade = x.createRadialGradient(R, R, R * 0.33, R, R, R);
  for (const [at, a] of [[0, 0.42], [0.045, 0.34], [0.1, 0.1], [0.3, 0], [0.86, 0], [0.955, 0.1], [0.975, 0.02], [1, 0.45]]) shade.addColorStop(at, `rgb(24 14 20 / ${a})`);
  x.fillStyle = shade; x.fillRect(0, 0, SIZE, SIZE);
  ring(R * 0.985, 2, "rgb(255 255 255 / .16)");
  x.restore();

  // Label: the cover, printed on paper and pressed in
  const l = R * 0.335;
  x.save();
  x.shadowColor = "rgb(0 0 0 / .55)"; x.shadowBlur = R * 0.018;
  x.fillStyle = "#1a1718"; x.beginPath(); x.arc(R, R, l + 1, 0, 7); x.fill();
  x.restore();
  x.save();
  x.beginPath(); x.arc(R, R, l, 0, 7); x.clip();
  const s = Math.max((2 * l) / img.width, (2 * l) / img.height);
  x.drawImage(img, R - (img.width * s) / 2, R - (img.height * s) / 2, img.width * s, img.height * s);
  x.fillStyle = "rgb(214 200 180 / .10)"; x.fillRect(0, 0, SIZE, SIZE);
  const paper = x.createRadialGradient(R, R, l * 0.8, R, R, l);
  paper.addColorStop(0, "rgb(0 0 0 / 0)"); paper.addColorStop(1, "rgb(0 0 0 / .28)");
  x.fillStyle = paper; x.fillRect(0, 0, SIZE, SIZE);
  ring(l * 0.44, 2, "rgb(0 0 0 / .20)"); ring(l * 0.44 + 2, 1.2, "rgb(255 255 255 / .16)");
  x.restore();
  x.fillStyle = "#0b0b0c"; x.beginPath(); x.arc(R, R, R * 0.024, 0, 7); x.fill();
  ring(R * 0.025, 1.6, "rgb(255 255 255 / .28)");
  return c;
}
