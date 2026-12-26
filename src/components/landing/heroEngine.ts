import { PILLS } from './heroPills';

const CYCLE = 11; // detik per putaran orbit
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const prog = (t: number, start: number, dur: number) => clamp((t - start) / dur);
const outExpo = (x: number) => (x === 1 ? 1 : 1 - 2 ** (-9 * x));
const inOut = (x: number) => x * x * x * (x * (6 * x - 15) + 10);

interface HeroThemePalette {
  accent: string;
  accentRgb: string;
  accentLight: string;
  bgGlowAlpha: number;
}

function readHeroTheme(root: HTMLElement): HeroThemePalette {
  const cs = window.getComputedStyle(root);
  const accent = cs.getPropertyValue('--ph-accent').trim() || '#38bdf8';
  const rawRgb = cs.getPropertyValue('--ph-accent-rgb').trim();
  const rgbParts = rawRgb
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  const accentRgb =
    rgbParts.length === 3 ? rgbParts.join(', ') : '56, 189, 248';
  const accentLight =
    cs.getPropertyValue('--ph-accent-light').trim() || '#7dd3fc';
  const parsedGlow = Number.parseFloat(
    cs.getPropertyValue('--ph-bg-glow-alpha').trim()
  );
  const bgGlowAlpha = Number.isFinite(parsedGlow) ? parsedGlow : 0.22;

  return { accent, accentRgb, accentLight, bgGlowAlpha };
}

interface PillState {
  el: HTMLDivElement;
  x: number;
  y: number;
  mx: number;
  my: number;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

export function initHero(
  root: HTMLElement | null,
  logoUrl: string
): () => void {
  if (!root) return () => {};

  const stage = root.querySelector<HTMLElement>('.ph-stage');
  const orbit = root.querySelector<HTMLElement>('.ph-orbit');
  const canvas = stage?.querySelector<HTMLCanvasElement>('canvas') ?? null;
  const ctx = canvas?.getContext('2d') ?? null;
  const logo = stage?.querySelector<HTMLElement>('.ph-logo') ?? null;
  const logoImg = logo?.querySelector<HTMLImageElement>('img') ?? null;

  if (!stage || !orbit || !canvas || !ctx || !logo || !logoImg) {
    return () => {};
  }

  // Ensure zero duplicate nodes on StrictMode remounts
  stage.querySelectorAll('.ph-pill').forEach((node) => node.remove());
  root.querySelectorAll('.ph-bg').forEach((node) => node.remove());

  logoImg.src = logoUrl;
  logo.style.setProperty('--logo', `url("${logoUrl}")`);

  let theme = readHeroTheme(root);

  const pills: PillState[] = PILLS.map(([name, x, y, icon]) => {
    const el = document.createElement('div');
    el.className = 'ph-pill';
    el.innerHTML = `${icon}<span>${name}</span>`;
    stage.append(el);
    return { el, x, y, mx: 0, my: 0 };
  });

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = canvas.height = 760 * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  let fit = 1;
  const resize = new ResizeObserver(() => {
    fit = Math.min(1.05, orbit.clientWidth / 690);
    stage.style.transform = `scale(${fit})`;
  });
  resize.observe(orbit);

  // Cincin gelombang suara: radius dimodulasi dua sinus yang terus bergerak
  function wave(
    radius: number,
    amp: number,
    freq: number,
    speed: number,
    alpha: number,
    t: number
  ) {
    if (!ctx) return;
    ctx.beginPath();
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const envelope = 0.55 + 0.45 * Math.sin(a * 3 - t * speed * 0.6);
      const r =
        radius +
        amp * envelope * Math.sin(a * freq + t * speed) +
        amp * 0.35 * Math.sin(a * (freq * 2 + 1) - t * speed * 1.7);
      const px = 380 + r * Math.cos(a);
      const py = 380 + r * Math.sin(a);
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.strokeStyle = `rgba(${theme.accentRgb},${alpha})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // tarikan kursor
  let mouse: { x: number; y: number } | null = null;
  const move = (e: PointerEvent) => {
    const r = stage.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    mouse = {
      x: ((e.clientX - r.left) / r.width) * 760 - 380,
      y: ((e.clientY - r.top) / r.height) * 760 - 380,
    };
  };
  const out = () => {
    mouse = null;
  };
  orbit.addEventListener('pointermove', move);
  orbit.addEventListener('pointerleave', out);

  // input kamera: aim = target, cam = posisi sekarang
  const aim = { x: 0, y: 0, z: 1 };
  const cam = { x: 0, y: 0, z: 1 };
  const limit = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const events = new AbortController();

  const look = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    aim.x = limit(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    aim.y = limit(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
  };
  root.addEventListener('pointermove', look, { signal: events.signal });
  root.addEventListener(
    'pointerleave',
    () => {
      aim.x = aim.y = 0;
      aim.z = 1;
    },
    { signal: events.signal }
  );

  // scroll di atas orbit = zoom; di batas zoom, halaman kembali bisa di-scroll
  orbit.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      const next = limit(aim.z - e.deltaY * 0.0012, 0.8, 1.45);
      if (next !== aim.z) e.preventDefault();
      aim.z = next;
    },
    { passive: false, signal: events.signal }
  );

  // cubit dua jari = zoom (satu jari tetap bebas scroll vertikal halaman)
  let pinch = 0;
  orbit.addEventListener(
    'touchmove',
    (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (pinch) aim.z = limit(aim.z * (d / pinch), 0.8, 1.45);
      pinch = d;
    },
    { passive: false, signal: events.signal }
  );
  orbit.addEventListener(
    'touchend',
    () => {
      pinch = 0;
    },
    { signal: events.signal }
  );

  // miringkan HP (giroskop)
  let base: { b: number; g: number } | null = null;
  const tilt = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    base = base || { b: e.beta, g: e.gamma };
    aim.x = limit((e.gamma - base.g) / 25, -1, 1);
    aim.y = limit((e.beta - base.b) / 25, -1, 1);
  };
  const DO = window.DeviceOrientationEvent as
    | (typeof DeviceOrientationEvent & DeviceOrientationEventWithPermission)
    | undefined;
  if (DO && typeof DO.requestPermission === 'function') {
    // iPhone: izin sensor harus diminta lewat ketukan
    orbit.addEventListener(
      'click',
      () => {
        DO.requestPermission?.()
          .then((r) => {
            if (r === 'granted') {
              window.addEventListener('deviceorientation', tilt, {
                signal: events.signal,
              });
            }
          })
          .catch(() => {});
      },
      { once: true, signal: events.signal }
    );
  } else {
    window.addEventListener('deviceorientation', tilt, {
      signal: events.signal,
    });
  }

  const spring = (x: number) =>
    x <= 0 ? 0 : x >= 1.4 ? 1 : 1 - Math.exp(-5.2 * x) * Math.cos(10 * x);
  const GAP = 0.45; // jeda antar tarikan

  // tali karet dari logo ke tombol
  function tether(px: number, py: number, pull: number, t: number, i: number) {
    if (!ctx) return;
    const len = Math.hypot(px, py);
    if (len < 70) return;
    const ux = px / len;
    const uy = py / len;
    const bend = Math.sin(t * 2.4 + i) * 10 + Math.sin(t * 22) * 70 * pull;
    const sx = 380 + ux * 66;
    const sy = 380 + uy * 66;
    const ex = 380 + px;
    const ey = 380 + py;
    const cx = (sx + ex) / 2 - uy * bend;
    const cy = (sy + ey) / 2 + ux * bend;
    const hot = Math.min(1, Math.abs(pull) * 5);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.strokeStyle = `rgba(${theme.accentRgb},${0.2 + 0.7 * hot})`;
    ctx.lineWidth = 1 + 3.5 * hot;
    ctx.stroke();
    // butiran energi yang mengalir sepanjang tali
    const u = (t * 0.7 + i * 0.13) % 1;
    const v = 1 - u;
    ctx.beginPath();
    ctx.arc(
      v * v * sx + 2 * v * u * cx + u * u * ex,
      v * v * sy + 2 * v * u * cy + u * u * ey,
      2 + 2 * hot,
      0,
      Math.PI * 2
    );
    ctx.fillStyle = theme.accentLight;
    ctx.fill();
  }

  function draw(t: number) {
    if (!ctx || !stage || !logo) return;
    ctx.clearRect(0, 0, 760, 760);
    const beat = 0.75 + 0.25 * Math.sin(t * 5) * Math.sin(t * 1.7);
    // batang equalizer mengelilingi logo
    ctx.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const h =
        4 +
        22 *
          beat *
          Math.abs(Math.sin(i * 0.42 + t * 3) * Math.sin(i * 0.15 - t * 2));
      ctx.beginPath();
      ctx.moveTo(380 + 94 * Math.cos(a), 380 + 94 * Math.sin(a));
      ctx.lineTo(380 + (94 + h) * Math.cos(a), 380 + (94 + h) * Math.sin(a));
      ctx.strokeStyle = `rgba(${theme.accentRgb},0.7)`;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    wave(148, 7 * beat, 9, 3.2, 0.55, t);
    wave(196, 9 * beat, 7, -2.6, 0.34, t);
    wave(252, 11 * beat, 11, 2.2, 0.22, t);
    wave(318, 13 * beat, 8, -1.8, 0.14, t);
    // riak yang memancar keluar
    for (let k = 0; k < 3; k++) {
      const p = (t / 3 + k / 3) % 1;
      wave(100 + p * 270, 4, 6, 2, 0.4 * (1 - p) * clamp(p * 6), t);
    }

    const c = t % CYCLE;
    const leave = inOut(prog(c, 10.1, 0.8));
    const enter = prog(c, 0, 1.2);
    logo.style.opacity = String(clamp(enter * 2) * (1 - leave));
    const scale =
      (0.5 + 0.5 * outExpo(enter)) * (1 - 0.3 * leave) * (1 + 0.035 * beat);
    logo.style.transform = `translate(-50%,-50%) scale(${scale})`;

    // kamera 3D mengikuti input, dihaluskan
    cam.x += (aim.x - cam.x) * 0.07;
    cam.y += (aim.y - cam.y) * 0.07;
    cam.z += (aim.z - cam.z) * 0.09;
    stage.style.transform = `scale(${fit}) perspective(1100px) scale(${cam.z}) rotateX(${-cam.y * 24}deg) rotateY(${cam.x * 30}deg)`;
    logo.style.transform = `translate3d(-50%,-50%,90px) scale(${scale})`;

    pills.forEach((pill, i) => {
      const { el, x, y } = pill;
      const start = 0.9 + i * 0.28;
      const p = spring(prog(c, start, 1.4) * 1.4); // melesat lalu membal
      const q = prog(c, 8.8 + i * 0.07, 0.75);
      const back = q * q * (2.7 * q - 1.7); // ancang-ancang keluar, lalu tersedot
      // tarik bergiliran: ditarik ke logo, dilepas, bergetar
      const u = (t - i * GAP) % (pills.length * GAP);
      let pull = 0;
      if (u >= 0 && u < 0.45) pull = 0.24 * inOut(u / 0.45);
      else if (u >= 0.45 && u < 1.8) {
        pull =
          0.24 *
          Math.exp(-4.5 * (u - 0.45)) *
          Math.cos(15 * (u - 0.45));
      }
      if (c < start + 1.4 || c > 8.6) pull = 0;
      const k = p * (1 - back);
      const swirl = (1 - Math.min(1, k)) * -0.9;
      let px = (x * Math.cos(swirl) - y * Math.sin(swirl)) * k * (1 - pull);
      let py =
        (x * Math.sin(swirl) + y * Math.cos(swirl)) * k * (1 - pull) +
        Math.sin(t * 1.4 + i * 0.7) * 5 * k;
      let tx = 0;
      let ty = 0;
      if (mouse) {
        const near = clamp(1 - Math.hypot(mouse.x - px, mouse.y - py) / 150);
        tx = (mouse.x - px) * near * 0.55;
        ty = (mouse.y - py) * near * 0.55;
      }
      pill.mx = pill.mx * 0.85 + tx * 0.15;
      pill.my = pill.my * 0.85 + ty * 0.15;
      px += pill.mx * k;
      py += pill.my * k;
      const alpha = clamp(k * 2.5);
      ctx.globalAlpha = alpha;
      tether(px, py, pull, t, i);
      ctx.globalAlpha = 1;
      // melar searah tarikan
      const stretch = Math.max(-0.14, Math.min(0.2, pull * 0.7 + (p - 1) * 0.5));
      const angle = Math.atan2(py, px);
      el.style.opacity = String(alpha);
      const depth = (20 + (i % 3) * 30) * clamp(k); // kedalaman berbeda = parallax
      el.style.transform = `translate(-50%,-50%) translate3d(${px}px,${py}px,${depth}px) rotate(${angle}rad) scale(${1 + stretch},${1 - stretch * 0.6}) rotate(${-angle}rad) scale(${0.4 + 0.6 * clamp(k)})`;
    });
  }

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0;
  let time = 0;
  let last: number | null = null;
  let visible = true;

  const tick = (now: number) => {
    if (last !== null && visible) time += Math.min(0.05, (now - last) / 1000);
    last = now;
    if (visible) draw(time);
    frame = requestAnimationFrame(tick);
  };
  const watch = new IntersectionObserver(([e]) => {
    visible = Boolean(e?.isIntersecting);
  });
  watch.observe(orbit);
  if (reducedMotion) draw(6);
  else frame = requestAnimationFrame(tick);

  const bg = initBackground(root, () => theme);

  const refreshTheme = () => {
    theme = readHeroTheme(root);
    if (reducedMotion) {
      draw(6);
      bg.redraw();
    } else if (!visible) {
      bg.redraw();
    }
  };

  window.addEventListener('immersiontrack:appearance-changed', refreshTheme, {
    signal: events.signal,
  });
  const themeObserver = new MutationObserver(refreshTheme);
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [
      'style',
      'data-theme',
      'data-bg-preset',
      'data-custom-accent',
      'data-custom-bg',
      'data-custom-card',
      'data-custom-text',
    ],
  });

  return function dispose() {
    bg.dispose();
    cancelAnimationFrame(frame);
    resize.disconnect();
    watch.disconnect();
    themeObserver.disconnect();
    events.abort();
    orbit.removeEventListener('pointermove', move);
    orbit.removeEventListener('pointerleave', out);
    pills.forEach(({ el }) => el.remove());
    ctx.clearRect(0, 0, 760, 760);
  };
}

// latar seluruh hero: gelombang suara + huruf Jepang yang melayang pelan
function initBackground(
  root: HTMLElement,
  getTheme: () => HeroThemePalette
): { redraw: () => void; dispose: () => void } {
  const cv = document.createElement('canvas');
  cv.className = 'ph-bg';
  cv.setAttribute('aria-hidden', 'true');
  root.prepend(cv);
  const g = cv.getContext('2d');
  if (!g) {
    cv.remove();
    return { redraw: () => {}, dispose: () => {} };
  }

  let w = 0;
  let h = 0;
  let mx = 0;
  let sx = 0;
  let frame = 0;
  let lastNow = 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const size = new ResizeObserver(() => {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    w = root.clientWidth;
    h = root.clientHeight;
    cv.width = Math.max(1, Math.round(w * d));
    cv.height = Math.max(1, Math.round(h * d));
    g.setTransform(d, 0, 0, d, 0, 0);
    if (still) paint(0);
  });
  size.observe(root);

  const move = (e: PointerEvent) => {
    mx = e.clientX / Math.max(1, window.innerWidth) - 0.5;
  };
  root.addEventListener('pointermove', move);

  const glyphs = [...'あいうえお読聞話書語本音夢学愛'];
  const marks = glyphs.map((c, i) => ({
    c,
    x: (i * 0.618) % 1,
    y: (i * 0.377) % 1,
    z: 0.4 + (i % 4) * 0.2,
  }));

  function paint(now: number) {
    if (!g) return;
    lastNow = now;
    const theme = getTheme();
    const t = now / 1000;
    sx += (mx - sx) * 0.05;
    g.clearRect(0, 0, w, h);
    if (w <= 0 || h <= 0) return;

    const glow = g.createRadialGradient(
      w * 0.12,
      h * 0.85,
      0,
      w * 0.12,
      h * 0.85,
      w * 0.45
    );
    glow.addColorStop(0, `rgba(${theme.accentRgb},${theme.bgGlowAlpha})`);
    glow.addColorStop(1, `rgba(${theme.accentRgb},0)`);
    g.fillStyle = glow;
    g.fillRect(0, 0, w, h);

    g.textAlign = 'center';
    g.fillStyle = theme.accent;
    for (const m of marks) {
      const y = (((m.y - t * 0.012 * m.z) % 1) + 1) % 1;
      g.globalAlpha = 0.13 * m.z * Math.sin(y * Math.PI);
      g.font = `${18 + 30 * m.z}px sans-serif`;
      g.fillText(m.c, m.x * w + sx * 60 * m.z, y * h);
    }
    g.globalAlpha = 1;

    for (let k = 0; k < 7; k++) {
      g.beginPath();
      for (let x = 0; x <= w + 8; x += 8) {
        const env = Math.sin((x / w) * Math.PI);
        const y =
          h * 0.86 +
          k * 11 +
          env *
            (28 * Math.sin(x * 0.008 + t * 1.1 + k * 0.5) +
              10 * Math.sin(x * 0.023 - t * 1.8 + k));
        if (x) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.strokeStyle = `rgba(${theme.accentRgb},${0.24 - k * 0.027})`;
      g.lineWidth = 1.2;
      g.stroke();
    }

    if (!still) frame = requestAnimationFrame(paint);
  }

  frame = requestAnimationFrame(paint);

  return {
    redraw: () => paint(still ? 0 : lastNow),
    dispose: () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      root.removeEventListener('pointermove', move);
      cv.remove();
    },
  };
}
