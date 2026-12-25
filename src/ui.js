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
  silver: { arm: "@@arm-silver.webp@@", base: "@@base-silver.webp@@" },
  graphite: { arm: "@@arm-graphite.webp@@", base: "@@base-graphite.webp@@" },
  armShadow: "@@arm-shadow.webp@@",
  baseShadow: "@@base-shadow.webp@@",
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
  const foot = layer(RV_SPRITES.graphite.base, base);
  const shadow = layer(RV_SPRITES.armShadow, arm, pad);
  const metal = layer(RV_SPRITES.graphite.arm, arm);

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
    /* "graphite", "silver" or "off" */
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
  const found = bins
    .filter((b) => b.w > count * 0.002)
    .sort((a, b) => b.w - a.w)
    .map((b) => ({ w: b.w, l: b.l / b.w, c: b.c / b.w, h: ((Math.atan2(b.y, b.x) * 180) / Math.PI + 360) % 360 }));
  const css = (l, c, h) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${h.toFixed(1)})`;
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
.rv-tonearm[hidden], .rv-empty > :not(.rv-more) { display: none; }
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
  const ARM_LOOKS = ["graphite", "silver", "off"];
  let armLook = ARM_LOOKS.includes(store.get("arm")) ? store.get("arm") : "graphite";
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

  // Only a real record hides the cover. Without one the overlay holds just the options button.
  function dress(on) {
    if (!mounted) return;
    mounted.img.toggleAttribute("data-rv-cover", on);
    for (const f of mounted.frames) f.toggleAttribute("data-rv-frame", on);
  }

  function unmount() {
    if (!mounted) return;
    resizes.disconnect();
    closeMenu();
    overlay.remove();
    mounted.host.removeAttribute("data-rv-host");
    if (mounted.madeRelative) mounted.host.style.position = "";
    dress(false);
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
    host.setAttribute("data-rv-host", "");
    dress(engine.getState().source !== "none");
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
        "<p>This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.</p>";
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
    overlay.classList.toggle("rv-empty", source === "none");
    dress(source !== "none");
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
