// Kinetic typography motion graphic "MARI / MULAI GRATIS!" — adapted from motion-tenang-source.zip
// Palette tuned to Dark Navy + calm Sky/Cyan theme variables (no blinding full-screen white/neon flashes).

const SHUTTER = 1 / 60; // 180-degree motion blur width at 30fps
const DUR = 9; // loop duration (seconds)
const BTN_AT = 4.85; // time when CTA button enters (seconds)
const HITS = [0.82, 2.86, 3.98, 4.55];

const ANTON = '"Philia Motion Anton", Impact, sans-serif';
const MONT = '"Philia Motion Mont", "Montserrat", "Plus Jakarta Sans", sans-serif';

interface MotionTheme {
  bg: string;
  deep: string;
  mid: string;
  wipeDark: string;
  wipeMid: string;
  wipeSoft: string;
  accent: string;
  accentRgb: string;
  accentSoft: string;
  accentDeep: string;
  inkText: string;
  isLight: boolean;
}

function parseColorToRgb(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((ch) => ch + ch)
            .join('')
        : hex;
    if (full.length === 6 && /^[0-9a-f]{6}$/i.test(full)) {
      const r = Number.parseInt(full.slice(0, 2), 16);
      const g = Number.parseInt(full.slice(2, 4), 16);
      const b = Number.parseInt(full.slice(4, 6), 16);
      return `${r}, ${g}, ${b}`;
    }
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return `${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}`;
  }
  const parts = trimmed
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean);
  if (parts.length === 3 && parts.every((n) => /^\d+$/.test(n))) {
    return parts.join(', ');
  }
  return fallback;
}

function readMotionTheme(root: HTMLElement): MotionTheme {
  const cs = window.getComputedStyle(root);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  const accent = v('--mm-accent', isLight ? '#0284c7' : '#38bdf8');
  return {
    bg: v('--mm-bg', isLight ? '#f0f6fc' : '#07111c'),
    deep: v('--mm-surface-deep', isLight ? '#dcebf8' : '#091d30'),
    mid: v('--mm-surface-mid', isLight ? '#c5dff5' : '#0d2a44'),
    wipeDark: v('--mm-wipe-dark', isLight ? '#d7e7f6' : '#071422'),
    wipeMid: v('--mm-wipe-mid', isLight ? '#b3d5f2' : '#0f3250'),
    wipeSoft: v('--mm-wipe-soft', isLight ? '#8fc2ed' : '#173f61'),
    accent,
    accentRgb: parseColorToRgb(v('--mm-accent-rgb', ''), isLight ? '2, 132, 199' : '56, 189, 248'),
    accentSoft: v('--mm-accent-soft', isLight ? '#38bdf8' : '#7dd3fc'),
    accentDeep: v('--mm-accent-deep', isLight ? '#bae6fd' : '#0b4a6e'),
    inkText: v('--mm-ink-text', isLight ? '#0f172a' : '#e8f1fa'),
    isLight,
  };
}

/* ---------- easing ---------- */
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const prog = (t: number, a: number, d: number) => clamp((t - a) / d);
const outExpo = (p: number) => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
const inOut = (p: number) => (p < 0.5 ? 16 * p ** 5 : 1 - Math.pow(-2 * p + 2, 5) / 2);
const back = (p: number) => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

interface TextStyle {
  sx?: number;
  sy?: number;
  rot?: number;
  skew?: number;
  stroke?: number;
}

const KANJI_MARKS: ReadonlyArray<readonly [string, number, number, number]> = [
  ['語', 0.067, 0.14, 5.8],
  ['聞', 0.052, 0.38, 4.1],
  ['字', 0.069, 0.56, 5.9],
  ['本', 0.074, 0.72, 6.8],
  ['読', 0.87, 0.18, 6.3],
  ['漢', 0.926, 0.36, 6.5],
  ['学', 0.952, 0.56, 5.8],
  ['夢', 0.865, 0.72, 5.8],
];

export function initMariMulaiMotion(root: HTMLElement | null): () => void {
  if (!root) return () => {};
  const cv = root.querySelector<HTMLCanvasElement>('.mm-canvas');
  const cta = root.querySelector<HTMLButtonElement>('.mm-cta');
  const out = cv?.getContext('2d') ?? null;
  if (!cv || !cta || !out) return () => {};

  const buf = document.createElement('canvas');
  const g = buf.getContext('2d');
  if (!g) return () => {};

  let W = 0;
  let H = 0;
  let U = 0;
  let dpr = 1;
  let NOW = 0;
  let FACE = ANTON;
  let theme = readMotionTheme(root);
  let disposed = false;
  let visible = false;
  let frame = 0;
  let start = 0;
  const still = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Offscreen radial glow stamp built once per theme refresh
  const lamp = document.createElement('canvas');
  lamp.width = 128;
  lamp.height = 128;
  const lg = lamp.getContext('2d');

  const rebuildLamp = () => {
    if (!lg) return;
    lg.clearRect(0, 0, 128, 128);
    const alpha = theme.isLight ? 0.12 : 0.14;
    (
      [
        [0.3, 0.3],
        [0.75, 0.6],
        [0.35, 0.85],
      ] as const
    ).forEach(([x, y]) => {
      const gr = lg.createRadialGradient(x * 128, y * 128, 0, x * 128, y * 128, 60);
      gr.addColorStop(0, `rgba(${theme.accentRgb},${alpha})`);
      gr.addColorStop(1, `rgba(${theme.accentRgb},0)`);
      lg.fillStyle = gr;
      lg.fillRect(0, 0, 128, 128);
    });
  };
  rebuildLamp();

  const rect = (x: number, y: number, w: number, h: number, c: string | CanvasGradient) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };

  const setFont = (s: number) => {
    g.font = `${s}px ${FACE}`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
  };

  const fit = (txt: string, maxW: number, maxH: number) => {
    setFont(100);
    const mw = g.measureText(txt).width || 1;
    return Math.min((maxW / mw) * 100, maxH);
  };

  const drawText = (
    txt: string,
    x: number,
    y: number,
    size: number,
    color: string | CanvasGradient,
    { sx = 1, sy = 1, rot = 0, skew = 0, stroke = 0 }: TextStyle = {}
  ) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.transform(1, 0, skew, 1, 0, 0);
    g.scale(sx, sy);
    setFont(size);
    if (stroke) {
      g.lineWidth = stroke;
      g.strokeStyle = color;
      g.strokeText(txt, 0, 0);
    } else {
      g.fillStyle = color;
      g.fillText(txt, 0, 0);
    }
    g.restore();
  };

  const letters = (word: string, size: number) => {
    setFont(size);
    const total = g.measureText(word).width;
    return [...word].map((ch, i) => ({
      ch,
      x: -total / 2 + g.measureText(word.slice(0, i)).width + g.measureText(ch).width / 2,
    }));
  };

  const camera = (scale: number, rot: number, draw: () => void) => {
    g.save();
    g.translate(W / 2, H / 2);
    g.rotate(rot);
    g.scale(scale, scale);
    g.translate(-W / 2, -H / 2);
    draw();
    g.restore();
  };

  const pointCache: Record<string, Array<[number, number]>> = {};
  const points = (word: string) => {
    if (pointCache[word]) return pointCache[word];
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    if (!x) return (pointCache[word] = []);
    x.font = `200px ${ANTON}`;
    c.width = Math.max(40, Math.ceil(x.measureText(word).width) + 20);
    c.height = 300;
    x.font = `200px ${ANTON}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(word, c.width / 2, 150);
    const a = x.getImageData(0, 0, c.width, c.height).data;
    const on = (i: number, k: number) => a[(k * c.width + i) * 4 + 3] > 128;
    const pts: Array<[number, number]> = [];
    for (let k = 4; k < 296; k += 4) {
      for (let i = 4; i < c.width - 4; i += 4) {
        if (on(i, k) && !(on(i - 4, k) && on(i + 4, k) && on(i, k - 4) && on(i, k + 4))) {
          pts.push([(i - c.width / 2) / 200, (k - 150) / 200]);
        }
      }
    }
    return (pointCache[word] = pts);
  };

  const dust = (
    word: string,
    count: number,
    pose: (tt: number) => { x: number; y: number; s: number } | null,
    color: string,
    seed = 0
  ) => {
    const pts = points(word);
    if (pts.length === 0) return;
    for (let i = 0; i < count * 0.08; i++) {
      const n = i + seed;
      const lag = rnd(n + 1) * 0.16;
      const P = pose(NOW - lag);
      if (!P) continue;
      const [px, py] = pts[Math.floor(rnd(n + 2) * pts.length)];
      const q = (NOW * (0.6 + rnd(n + 3) * 0.8) + rnd(n + 4)) % 1;
      const ang = Math.atan2(py, px) + (rnd(n + 5) - 0.5) * 2.4;
      const x = P.x + px * P.s + Math.cos(ang) * q * 6 * U;
      const y = P.y + py * P.s + Math.sin(ang) * q * 6 * U;
      const r = (0.18 + rnd(n + 6) * 0.3) * U * (1 - q * 0.6);
      g.globalAlpha = (1 - q) * 0.6;
      g.fillStyle = color;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  };

  const glow = (t: number) => {
    g.drawImage(
      lamp,
      -W * 0.15 + Math.sin(t * 0.7) * W * 0.12,
      -H * 0.15 + Math.cos(t * 0.55) * H * 0.12,
      W * 1.3,
      H * 1.3
    );
  };

  const bg = (c: string) => {
    const t = NOW;
    rect(-W, -H, W * 3, H * 3, c);
    glow(t);
    // Subtle drifting edge dots
    for (let i = 0; i < 10; i++) {
      const hitBoost = HITS.reduce((acc, h) => acc + Math.max(0, 1 - Math.abs(t - h) * 5) * 0.08, 0);
      const x = (i % 2 ? 0.02 + rnd(i) * 0.08 : 0.9 + rnd(i) * 0.08) * W;
      const y = H - ((rnd(i + 99) * H + t * (6 + rnd(i + 7) * 16) * U) % H);
      const s = (0.28 + rnd(i + 3) * 0.42 + hitBoost) * U;
      g.fillStyle = `rgba(${theme.accentRgb},${0.18 + rnd(i + 5) * 0.22})`;
      g.beginPath();
      g.arc(x, y, s / 2, 0, Math.PI * 2);
      g.fill();
    }
  };

  const burst = (x: number, y: number, p: number, color: string) => {
    if (p <= 0 || p >= 1) return;
    g.save();
    g.translate(x, y);
    g.strokeStyle = color;
    g.lineWidth = 1.9 * U * (1 - p);
    g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      g.rotate(Math.PI / 7);
      g.beginPath();
      g.moveTo(lerp(18, 82, outExpo(p)) * U, 0);
      g.lineTo(lerp(34, 90, outExpo(p)) * U, 0);
      g.stroke();
    }
    g.restore();
  };

  const rays = (t: number, alpha: number) => {
    const R = Math.hypot(W, H);
    g.fillStyle = `rgba(${theme.accentRgb},${alpha})`;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 6.283 + t * 0.25;
      g.beginPath();
      g.moveTo(W / 2, H / 2);
      g.arc(W / 2, H / 2, R, a, a + 0.17);
      g.fill();
    }
  };

  const ring2 = (x: number, y: number, r: number, width: number, alpha: number, dash: number, spin: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(spin);
    g.strokeStyle = `rgba(${theme.accentRgb},${alpha})`;
    g.lineWidth = width;
    g.setLineDash(dash ? [dash, dash] : []);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  };

  const corners = (t: number, alpha = 0.2) => {
    const big = 30 * U;
    ring2(0, 0, big, 4.6 * U, alpha * 0.5, 0, 0);
    ring2(0, 0, big + 7 * U, 0.45 * U, alpha * 0.9, 2.5 * U, t * 0.3);
    ring2(W, H, big, 4.6 * U, alpha * 0.5, 0, 0);
    ring2(W, H, big + 7 * U, 0.45 * U, alpha * 0.9, 2.5 * U, -t * 0.3);
    g.strokeStyle = `rgba(${theme.accentRgb},${alpha * 1.25})`;
    g.lineWidth = 0.55 * U;
    (
      [
        [0.88, 0.12],
        [0.1, 0.86],
        [0.8, 0.2],
        [0.18, 0.78],
      ] as const
    ).forEach(([px, py], i) => {
      g.save();
      g.translate(W * px, H * py + Math.sin(t * 2 + i) * U);
      g.rotate(t * 0.8 + i);
      g.beginPath();
      g.moveTo(-1.8 * U, 0);
      g.lineTo(1.8 * U, 0);
      g.moveTo(0, -1.8 * U);
      g.lineTo(0, 1.8 * U);
      g.stroke();
      g.restore();
    });
  };

  const ripples = (t: number) => {
    const R = Math.hypot(W, H) / 2;
    for (let i = 0; i < 6; i++) {
      const p = (i / 6 + t * 0.22) % 1;
      ring2(W / 2, H / 2, p * R, (1 + p * 3.6) * U, 0.12 * (1 - p), 0, 0);
    }
  };

  /* ---------- scenes ---------- */
  const intro = (t: number) => {
    // 0.0 - 0.5: calm expanding concentric rings (no harsh white flash)
    bg(theme.deep);
    const R = Math.hypot(W, H) * 0.6;
    (
      [
        [theme.wipeSoft, 0],
        [theme.bg, 0.07],
        [theme.mid, 0.14],
      ] as const
    ).forEach(([c, d]) => {
      const r = R * inOut(prog(t, d, 0.36));
      if (r <= 0) return;
      g.save();
      g.beginPath();
      g.arc(W / 2, H / 2, r, 0, Math.PI * 2);
      g.clip();
      bg(c);
      g.restore();
    });
    for (let i = 0; i < 36; i++) {
      const a = rnd(i + 40) * 6.283;
      const r = R * inOut(prog(t, rnd(i + 41) * 0.14, 0.36)) + (rnd(i + 42) - 0.3) * 14 * U;
      g.fillStyle = i % 3 ? `rgba(${theme.accentRgb},0.55)` : theme.accent;
      g.beginPath();
      g.arc(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, (0.28 + rnd(i + 43) * 0.72) * U, 0, Math.PI * 2);
      g.fill();
    }
  };

  const sceneMari = (t: number) => {
    // 0.5 - 1.7: toned deep navy-slate background instead of bright sky blue
    bg(theme.mid);
    rays(t, theme.isLight ? 0.05 : 0.06);
    corners(t, 0.22);
    const s = fit('MARI', W * 0.84, H * 0.5);
    camera(1 + (t - 0.5) * 0.07, 0, () => {
      for (let k = 1; k <= 3; k++) {
        const off = outExpo(prog(t, 0.72 + k * 0.05, 0.6)) * s * 0.98 * k;
        drawText('MARI', W / 2, H / 2 - off, s, `rgba(${theme.accentRgb},0.48)`, { stroke: 0.36 * U });
        drawText('MARI', W / 2, H / 2 + off, s, `rgba(${theme.accentRgb},0.48)`, { stroke: 0.36 * U });
      }
      rect(
        0,
        H / 2 - s * 0.6 * outExpo(prog(t, 0.6, 0.35)),
        W,
        s * 1.2 * outExpo(prog(t, 0.6, 0.35)),
        theme.isLight ? 'rgba(2,132,199,0.12)' : 'rgba(7,17,28,0.45)'
      );
      dust(
        'MARI',
        300,
        (tt) =>
          tt < 0.55
            ? null
            : { x: W / 2, y: H / 2 + (1 - back(prog(tt, 0.55, 0.45))) * H * 0.6, s: s * (1 + (tt - 0.5) * 0.07) },
        theme.accentSoft
      );
      letters('MARI', s).forEach(({ ch, x }, i) => {
        const p = prog(t, 0.48 + i * 0.065, 0.38);
        if (p <= 0) return;
        const e = back(p);
        drawText(ch, W / 2 + x, H / 2 + (1 - e) * H * 0.75, s, theme.inkText, {
          sy: 1 + (1 - p) * 0.9,
          sx: 1 - (1 - p) * 0.35,
        });
      });
    });
    burst(W / 2, H / 2, prog(t, 0.82, 0.45), `rgba(${theme.accentRgb},0.75)`);
  };

  const sceneMulai = (t: number) => {
    // 1.7 - 2.6: deep band with crisp accent outline (no blinding full-width cyan block)
    bg(theme.bg);
    const s = fit('MULAI', W * 0.84, H * 0.45);
    camera(1.04, -0.06, () => {
      const rows = 7;
      const rh = H / 5;
      for (let r = 0; r < rows; r++) {
        const dir = r % 2 ? 1 : -1;
        setFont(rh * 0.82);
        const gap = g.measureText('MULAI').width + 6 * U;
        for (let k = -3; k <= 3; k++) {
          drawText('MULAI', W / 2 + k * gap + dir * (t - 1.7) * W * 0.35, r * rh - rh / 2, rh * 0.82, `rgba(${theme.accentRgb},0.22)`, {
            stroke: 0.28 * U,
          });
        }
      }
      const p = outExpo(prog(t, 1.72, 0.5));
      const x = lerp(-W * 0.8, W / 2, p) + (t - 2.0) * 3 * U;
      const bandW = lerp(0, W * 3, outExpo(prog(t, 1.68, 0.45)));
      rect(-W, H / 2 - s * 0.66, bandW, s * 1.32, theme.accentDeep);
      rect(-W, H / 2 - s * 0.66, bandW, Math.max(2, 0.32 * U), `rgba(${theme.accentRgb},0.6)`);
      rect(-W, H / 2 + s * 0.66, bandW, Math.max(2, 0.32 * U), `rgba(${theme.accentRgb},0.6)`);
      dust(
        'MULAI',
        300,
        (tt) =>
          tt < 1.72
            ? null
            : { x: lerp(-W * 0.8, W / 2, outExpo(prog(tt, 1.72, 0.5))) + (tt - 2.0) * 3 * U, y: H / 2, s },
        theme.accentSoft,
        700
      );
      drawText('MULAI', x, H / 2, s, theme.inkText, { skew: -(1 - p) * 0.8, sx: 1 + (1 - p) * 0.6 });
    });
  };

  const sceneGratis = (t: number) => {
    // 2.6 - 3.6: deep ocean navy + calm layered echoes
    bg(theme.deep);
    rays(-t, 0.045);
    ripples(t);
    corners(t, 0.2);
    const s = fit('GRATIS', W * 0.86, H * 0.45);
    const p = outExpo(prog(t, 2.6, 0.42));
    const shake = Math.sin(t * 90) * (1 - prog(t, 2.82, 0.3)) * prog(t, 2.8, 0.02) * 1.6 * U;
    const stackCols = [theme.wipeSoft, theme.accentDeep, theme.bg, `rgba(${theme.accentRgb},0.5)`];
    camera(1 + (t - 2.6) * 0.06, lerp(-0.25, -0.03, p), () => {
      dust(
        'GRATIS',
        340,
        (tt) => (tt < 2.62 ? null : { x: W / 2, y: H / 2, s: s * lerp(7, 1, outExpo(prog(tt, 2.6, 0.42))) }),
        theme.accentSoft,
        1400
      );
      for (let k = 4; k >= 1; k--) {
        const off = outExpo(prog(t, 2.86, 0.55)) * k * s * 0.14;
        drawText('GRATIS', W / 2 + off * 0.35, H / 2 + off, s, stackCols[k - 1]);
      }
      drawText('GRATIS', W / 2 + shake, H / 2, s * lerp(7, 1, p), theme.inkText);
    });
    burst(W / 2, H / 2, prog(t, 2.86, 0.5), `rgba(${theme.accentRgb},0.7)`);
  };

  const getLayout = () => {
    FACE = MONT;
    const s2 = fit('MULAI GRATIS!', W * 0.8, H * 0.205);
    const s1 = fit('MARI', W * 0.58, s2 * 1.08);
    FACE = ANTON;
    const y2 = H * 0.48;
    return { s1, s2, y1: y2 - (s1 + s2) * 0.5, y2 };
  };

  const backdrop = (t: number) => {
    rect(0, 0, W, H, theme.bg);
    const gr = g.createRadialGradient(W / 2, H * 0.32, 0, W / 2, H * 0.42, Math.hypot(W, H) * 0.58);
    gr.addColorStop(0, `rgba(${theme.accentRgb},${theme.isLight ? 0.12 : 0.13})`);
    gr.addColorStop(1, `rgba(${theme.accentRgb},0)`);
    rect(0, 0, W, H, gr);

    // Subtle animated perspective grid
    const hy = H * 0.18;
    g.lineWidth = Math.max(1, 0.11 * U);
    for (let i = 0; i < 12; i++) {
      const z = (i + ((t * 0.25) % 1)) / 12;
      const y = hy + z ** 1.9 * (H - hy);
      g.strokeStyle = `rgba(${theme.accentRgb},${z * 0.22})`;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    const fade = g.createLinearGradient(0, hy, 0, H);
    fade.addColorStop(0, `rgba(${theme.accentRgb},0)`);
    fade.addColorStop(0.6, `rgba(${theme.accentRgb},0.21)`);
    fade.addColorStop(1, `rgba(${theme.accentRgb},0)`);
    g.strokeStyle = fade;
    for (let i = -13; i <= 13; i++) {
      g.beginPath();
      g.moveTo(W / 2 + i * W * 0.022, hy);
      g.lineTo(W / 2 + i * W * 0.13, H);
      g.stroke();
    }

    // Soft twinkling stars
    g.fillStyle = theme.accentSoft;
    for (let i = 0; i < 36; i++) {
      g.globalAlpha = 0.14 + 0.3 * Math.abs(Math.sin(t * 1.2 + i));
      const s = (0.14 + rnd(i + 3) * 0.24) * U;
      g.fillRect(rnd(i + 1) * W, rnd(i + 2) * H, s, s);
    }
    g.globalAlpha = 1;

    // Floating faint Japanese kanji
    g.fillStyle = `rgba(${theme.accentRgb},${theme.isLight ? 0.18 : 0.14})`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    KANJI_MARKS.forEach(([ch, x, y, size], i) => {
      g.font = `700 ${size * U}px "Noto Sans JP", "Yu Gothic", "Hiragino Sans", sans-serif`;
      g.fillText(ch, x * W, y * H + Math.sin(t * 0.8 + i) * 1.2 * U);
    });
  };

  const sceneFinal = (t: number) => {
    backdrop(t);
    const { s1, s2, y1, y2 } = getLayout();
    FACE = MONT;
    camera(lerp(1.12, 1, outExpo(prog(t, 3.6, 1.3))), 0, () => {
      letters('MARI', s1).forEach(({ ch, x }, i) => {
        const p = prog(t, 3.66 + i * 0.07, 0.4);
        if (p <= 0) return;
        const e = outExpo(p);
        drawText(ch, W / 2 + x * lerp(2.2, 1, e), y1, s1 * lerp(3.5, 1, e), theme.inkText, {
          rot: (1 - e) * (i % 2 ? 0.3 : -0.3),
        });
      });
      const p = outExpo(prog(t, 4.18, 0.55));
      if (t > 4.18) {
        drawText('MULAI GRATIS!', lerp(-W * 0.8, W / 2, p), y2, s2, theme.accent, {
          skew: -(1 - p) * 0.9,
          sx: 1 + (1 - p) * 0.8,
        });
      }

      // Soft sheen sweep across second line (muted alpha so not glaring)
      const q = prog(t, 5.2, 1.3);
      if (q > 0 && q < 1) {
        setFont(s2);
        const x = lerp(-0.1 * W, 1.1 * W, inOut(q));
        const gr = g.createLinearGradient(x - 9 * U - W / 2, 0, x + 9 * U - W / 2, 0);
        gr.addColorStop(0, `rgba(${theme.accentRgb},0)`);
        gr.addColorStop(0.5, theme.isLight ? 'rgba(255,255,255,0.6)' : 'rgba(224,242,254,0.6)');
        gr.addColorStop(1, `rgba(${theme.accentRgb},0)`);
        drawText('MULAI GRATIS!', W / 2, y2, s2, gr);
      }
    });
    FACE = ANTON;
  };

  /* ---------- slanted wipe transitions (calm theme layers) ---------- */
  const wipe = (t: number, at: number, colors: readonly [string, string, string]) => {
    colors.forEach((c, i) => {
      const p = prog(t, at - 0.24 + i * 0.045, 0.48);
      if (p <= 0 || p >= 1) return;
      const x = lerp(-W * 1.9, W * 1.4, inOut(p));
      const k = H * 0.35;
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(x + k, 0);
      g.lineTo(x + W * 1.5 + k, 0);
      g.lineTo(x + W * 1.5, H);
      g.lineTo(x, H);
      g.fill();
    });
  };

  const scene = (t: number) => {
    NOW = t;
    if (t < 0.5) intro(t);
    else if (t < 1.7) sceneMari(t);
    else if (t < 2.6) sceneMulai(t);
    else if (t < 3.6) sceneGratis(t);
    else sceneFinal(t);

    wipe(t, 1.7, [theme.accentDeep, theme.wipeSoft, theme.wipeDark]);
    wipe(t, 3.6, [theme.wipeMid, theme.wipeDark, theme.wipeSoft]);

    const end = inOut(prog(t, DUR - 0.4, 0.4));
    if (end > 0) {
      g.save();
      g.beginPath();
      g.rect(0, H * (1 - end), W, H * end);
      g.clip();
      bg(theme.deep);
      g.restore();
    }
  };

  const render = (t: number, samples = 2) => {
    if (W <= 0 || H <= 0) return;
    for (let i = 0; i < samples; i++) {
      const ts = Math.max(0, t - (SHUTTER * i) / samples);
      g.setTransform(1, 0, 0, 1, 0, 0);
      scene(ts);
      out.globalAlpha = 1 / (i + 1);
      out.drawImage(buf, 0, 0);
    }
    out.globalAlpha = 1;
  };

  const syncSize = () => {
    const rw = root.clientWidth;
    const rh = root.clientHeight;
    if (rw <= 0 || rh <= 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    W = cv.width = buf.width = Math.max(1, Math.round(rw * dpr));
    H = cv.height = buf.height = Math.max(1, Math.round(rh * dpr));
    U = Math.min(W, H) / 100;
    const { s2, y2 } = getLayout();
    const topPx = Math.min(rh - 72, Math.max(16, (y2 + s2 * 0.98) / dpr));
    cta.style.top = `${topPx}px`;
    if (still) {
      render(7, 1);
      cta.classList.add('mm-on');
    }
  };

  syncSize();
  const ro = new ResizeObserver(syncSize);
  ro.observe(root);

  const loop = (now: number) => {
    if (disposed) return;
    if (visible && W > 0 && H > 0) {
      const t = still ? 7 : Math.max(0, (now - start) / 1000) % DUR;
      render(t, t < 4.8 ? 2 : 1);
      cta.classList.toggle('mm-on', t >= BTN_AT && t < DUR - 0.3);
    }
    if (!still) frame = window.requestAnimationFrame(loop);
  };

  const io = new IntersectionObserver(
    ([entry]) => {
      const nowVisible = Boolean(entry?.isIntersecting);
      if (nowVisible && !visible) {
        visible = true;
        // Start loop cleanly when entering view
        start = performance.now() - (still ? 8000 : 0);
        if (still) {
          render(7, 1);
          cta.classList.add('mm-on');
        }
      } else {
        visible = nowVisible;
      }
    },
    { threshold: 0.08 }
  );
  io.observe(root);

  const refreshTheme = () => {
    theme = readMotionTheme(root);
    rebuildLamp();
    if (still && W > 0 && H > 0) render(7, 1);
  };
  window.addEventListener('immersiontrack:appearance-changed', refreshTheme);
  const mo = new MutationObserver(refreshTheme);
  mo.observe(document.documentElement, {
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

  // Load subsetted fonts then ensure crisp first paint / layout
  Promise.all([
    document.fonts.load(`100px ${ANTON}`),
    document.fonts.load(`100px ${MONT}`),
  ])
    .catch(() => {})
    .finally(() => {
      if (disposed) return;
      syncSize();
      if (still) {
        render(7, 1);
        cta.classList.add('mm-on');
      }
    });

  start = performance.now() - (still ? 8000 : 0);
  if (still) {
    render(7, 1);
    cta.classList.add('mm-on');
  } else {
    frame = window.requestAnimationFrame(loop);
  }

  return function dispose() {
    disposed = true;
    window.cancelAnimationFrame(frame);
    ro.disconnect();
    io.disconnect();
    mo.disconnect();
    window.removeEventListener('immersiontrack:appearance-changed', refreshTheme);
  };
}
