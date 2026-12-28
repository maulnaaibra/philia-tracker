import { readLandingTheme, subscribeLandingTheme, type LandingThemeTokens } from '../../lib/landingTheme';

// Kinetic typography motion graphic "MARI / MULAI GRATIS!" synced with Footer "Philia Tracker"
// Single master requestAnimationFrame loop (zero intro dot burst, zero blank startup delay,
// zero getImageData readbacks, single-pass render, cached gradients, dpr <= 1.5, true offscreen pause)
// dynamically synced to active theme tokens.

const DUR = 8.5; // total master loop duration (seconds)
const BTN_AT = 4.25; // CTA button entrance timestamp (seconds)
const HITS = [0.34, 2.36, 3.48, 4.05];

// Master timeline markers shared between CTA "MARI / MULAI GRATIS!" and Footer "Philia Tracker"
const CHAR_IN_STAGGER = 0.045; // 45ms per character (P -> r)
const CHAR_IN_DUR = 0.45; // 450ms per character
const FOOTER_IN_END = 1.25; // tagline settles cleanly after last char (~0.99s)
const FOOTER_OUT_START = 8.0; // quick staggered exit right before cycle restart
const CHAR_OUT_STAGGER = 0.015; // 15ms per character
const CHAR_OUT_DUR = 0.22; // 220ms per character (last finishes at 8.40s)
const FOOTER_OUT_END = 8.4; // max 100ms pause (<= 120ms) before next cycle at 8.50s
const SHEEN_START = 4.7; // CTA "MULAI GRATIS!" soft sheen

const ANTON = '"Philia Motion Anton", Impact, sans-serif';
const MONT = '"Philia Motion Mont", "Montserrat", "Plus Jakarta Sans", sans-serif';

interface MotionTheme {
  isDark: boolean;
  bg: string;
  bgRgb: string;
  deep: string;
  mid: string;
  wipeDark: string;
  wipeMid: string;
  wipeSoft: string;
  accent: string;
  accentRgb: string;
  secondaryRgb: string;
  cobaltRgb: string;
  accentSoft: string;
  accentDeep: string;
  inkText: string;
  inkRgb: string;
  softInk: string;
}

function toMotionTheme(lt: LandingThemeTokens): MotionTheme {
  return {
    isDark: lt.isDark,
    bg: lt.bgPage,
    bgRgb: lt.bgPageRgb,
    deep: lt.bgPage,
    mid: lt.bgPage,
    wipeDark: lt.bgPage,
    wipeMid: lt.bgSurface,
    wipeSoft: lt.bgElevated,
    accent: lt.accent,
    accentRgb: lt.accentRgb,
    secondaryRgb: lt.accentRgb,
    cobaltRgb: lt.accentRgb,
    accentSoft: lt.accentLight,
    accentDeep: lt.accentDeep,
    inkText: lt.textPrimary,
    inkRgb: lt.textPrimaryRgb,
    softInk: `rgba(${lt.textPrimaryRgb}, ${lt.isDark ? 0.7 : 0.45})`,
  };
}

export interface SyncedFooterElements {
  wordmark: HTMLElement | null;
  tagline: HTMLElement | null;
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

function solveCubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x: number
): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const sampleX = (t: number) =>
    ((1 - 3 * x2 + 3 * x1) * t + (3 * x2 - 6 * x1)) * t * t + 3 * x1 * t;
  const sampleDerivX = (t: number) =>
    (3 * (1 - 3 * x2 + 3 * x1) * t + 2 * (3 * x2 - 6 * x1)) * t + 3 * x1;
  const sampleY = (t: number) =>
    ((1 - 3 * y2 + 3 * y1) * t + (3 * y2 - 6 * y1)) * t * t + 3 * y1 * t;

  let lo = 0;
  let hi = 1;
  let t = x;

  for (let i = 0; i < 8; i += 1) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-5) return sampleY(t);
    if (err < 0) lo = t;
    else hi = t;
    const dx = sampleDerivX(t);
    if (Math.abs(dx) < 1e-6) {
      t = (lo + hi) * 0.5;
    } else {
      const next = t - err / dx;
      t = next > lo && next < hi ? next : (lo + hi) * 0.5;
    }
  }

  return sampleY(t);
}

const easeInGraph = (x: number) => solveCubicBezier(0.16, 1, 0.3, 1, x);
const easeOutGraph = (x: number) => solveCubicBezier(0.7, 0, 0.84, 0, x);

interface TextStyle {
  sx?: number;
  sy?: number;
  rot?: number;
  skew?: number;
  stroke?: number;
}

export function initMariMulaiMotion(
  sectionRoot: HTMLElement | null,
  observeRoot: HTMLElement | null = sectionRoot,
  footerEls?: SyncedFooterElements
): () => void {
  if (!sectionRoot) return () => {};
  const cv = sectionRoot.querySelector<HTMLCanvasElement>('.mm-canvas');
  const cta = sectionRoot.querySelector<HTMLButtonElement>('.mm-cta');
  // Alpha-enabled so the CSS .mm-kanji-layer (z-0) breathes naturally behind the perspective grid & CTA text
  const g = cv?.getContext('2d') ?? null;
  if (!cv || !cta || !g) return () => {};

  const wordmarkEl = footerEls?.wordmark ?? null;
  const taglineEl = footerEls?.tagline ?? null;
  const charEls = wordmarkEl
    ? Array.from(wordmarkEl.querySelectorAll<HTMLElement>('.mm-footer-char'))
    : [];

  let W = 0;
  let H = 0;
  let U = 0;
  let dpr = 1;
  let NOW = 0;
  let FACE = ANTON;
  let disposed = false;
  let visible = false;
  let frame = 0;
  let resizeRaf = 0;
  let start = 0;
  let lastFooterPhase: 'in' | 'hold' | 'out' | 'pause' | null = null;
  const still = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Cached per-size gradients & offscreen soft glow stamp
  let backdropRadial: CanvasGradient | null = null;
  let gridFade: CanvasGradient | null = null;

  let THEME: MotionTheme = toMotionTheme(readLandingTheme());

  const lamp = document.createElement('canvas');
  lamp.width = 128;
  lamp.height = 128;
  const lg = lamp.getContext('2d');
  const rebuildLamp = () => {
    if (!lg) return;
    lg.clearRect(0, 0, 128, 128);
    (
      [
        [0.3, 0.3],
        [0.75, 0.6],
        [0.35, 0.85],
      ] as const
    ).forEach(([x, y]) => {
      const gr = lg.createRadialGradient(x * 128, y * 128, 0, x * 128, y * 128, 60);
      gr.addColorStop(0, `rgba(${THEME.accentRgb}, ${THEME.isDark ? 0.08 : 0.1})`);
      gr.addColorStop(0.55, `rgba(${THEME.accentRgb}, 0.03)`);
      gr.addColorStop(1, `rgba(${THEME.accentRgb}, 0)`);
      lg.fillStyle = gr;
      lg.fillRect(0, 0, 128, 128);
    });
  };
  rebuildLamp();

  const wordWidthCache = new Map<string, number>();

  const setFont = (s: number) => {
    g.font = `${s}px ${FACE}`;
    g.textBaseline = 'middle';
    g.textAlign = 'center';
  };

  const measureWordRatio = (word: string): number => {
    const key = `${FACE}:${word}`;
    const cached = wordWidthCache.get(key);
    if (cached !== undefined) return cached;
    setFont(100);
    const ratio = (g.measureText(word).width || 1) / 100;
    wordWidthCache.set(key, ratio);
    return ratio;
  };

  const fit = (txt: string, maxW: number, maxH: number) =>
    Math.min(maxW / measureWordRatio(txt), maxH);

  const rect = (x: number, y: number, w: number, h: number, c: string | CanvasGradient) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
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
    if (rot) g.rotate(rot);
    if (skew) g.transform(1, 0, skew, 1, 0, 0);
    if (sx !== 1 || sy !== 1) g.scale(sx, sy);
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
    if (rot) g.rotate(rot);
    if (scale !== 1) g.scale(scale, scale);
    g.translate(-W / 2, -H / 2);
    draw();
    g.restore();
  };

  // Analytical bounding-box dust emitter (zero getImageData() readback)
  const dust = (
    word: string,
    count: number,
    pose: (tt: number) => { x: number; y: number; s: number } | null,
    seed = 0
  ) => {
    const aspect = measureWordRatio(word);
    for (let i = 0; i < count; i++) {
      const n = i + seed;
      const lag = rnd(n + 1) * 0.14;
      const P = pose(NOW - lag);
      if (!P) continue;
      const edge = i % 4;
      const u = rnd(n + 2) - 0.5;
      const halfW = 0.5 * aspect * P.s;
      const halfH = 0.36 * P.s;
      const ox = edge < 2 ? u * 2 * halfW : edge === 2 ? -halfW : halfW;
      const oy = edge < 2 ? (edge === 0 ? -halfH : halfH) : u * 2 * halfH;

      const q = (NOW * (0.65 + rnd(n + 3) * 0.75) + rnd(n + 4)) % 1;
      const ang = Math.atan2(oy, ox) + (rnd(n + 5) - 0.5) * 1.4;
      const x = P.x + ox + Math.cos(ang) * q * 5.2 * U;
      const y = P.y + oy + Math.sin(ang) * q * 5.2 * U;
      const r = (0.18 + rnd(n + 6) * 0.28) * U * (1 - q * 0.55);

      g.globalAlpha = (1 - q) * 0.58;
      g.fillStyle = i % 3 === 0 ? THEME.softInk : THEME.accent;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  };

  const glow = (t: number) => {
    g.drawImage(
      lamp,
      -W * 0.15 + Math.sin(t * 0.7) * W * 0.1,
      -H * 0.15 + Math.cos(t * 0.55) * H * 0.1,
      W * 1.3,
      H * 1.3
    );
  };

  const bg = (_c: string, _oversized = false) => {
    const t = NOW;
    // Keep canvas transparent so CTA shares exact #07111c page background without seam
    g.clearRect(0, 0, W, H);
    glow(t);
    for (let i = 0; i < 10; i++) {
      const hitBoost = HITS.reduce(
        (acc, h) => acc + Math.max(0, 1 - Math.abs(t - h) * 5) * 0.08,
        0
      );
      const x = (i % 2 ? 0.02 + rnd(i) * 0.08 : 0.9 + rnd(i) * 0.08) * W;
      const y = H - ((rnd(i + 99) * H + t * (6 + rnd(i + 7) * 16) * U) % H);
      const s = (0.28 + rnd(i + 3) * 0.42 + hitBoost) * U;
      g.fillStyle =
        i % 3 === 0
          ? `rgba(${THEME.inkRgb}, ${(0.22 + rnd(i + 5) * 0.2).toFixed(3)})`
          : `rgba(${THEME.accentRgb}, ${(0.2 + rnd(i + 5) * 0.2).toFixed(3)})`;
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
    const r0 = lerp(18, 82, outExpo(p)) * U;
    const r1 = lerp(34, 90, outExpo(p)) * U;
    g.beginPath();
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      g.moveTo(ca * r0, sa * r0);
      g.lineTo(ca * r1, sa * r1);
    }
    g.stroke();
    g.restore();
  };

  const rays = (t: number, alpha: number) => {
    const R = Math.hypot(W, H);
    g.fillStyle = `rgba(${THEME.secondaryRgb}, ${alpha})`;
    g.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * 0.24;
      g.moveTo(W / 2, H / 2);
      g.arc(W / 2, H / 2, R, a, a + 0.18);
      g.closePath();
    }
    g.fill();
  };

  const ring2 = (
    x: number,
    y: number,
    r: number,
    width: number,
    alpha: number,
    dash: number,
    spin: number
  ) => {
    g.save();
    g.translate(x, y);
    if (spin) g.rotate(spin);
    g.strokeStyle = `rgba(${THEME.accentRgb}, ${alpha})`;
    g.lineWidth = width;
    if (dash) g.setLineDash([dash, dash]);
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  };

  const corners = (t: number, alpha = 0.2) => {
    const big = 30 * U;
    ring2(0, 0, big, 4.4 * U, alpha * 0.45, 0, 0);
    ring2(0, 0, big + 7 * U, 0.45 * U, alpha * 0.85, 2.5 * U, t * 0.3);
    ring2(W, H, big, 4.4 * U, alpha * 0.45, 0, 0);
    ring2(W, H, big + 7 * U, 0.45 * U, alpha * 0.85, 2.5 * U, -t * 0.3);
    g.strokeStyle = `rgba(${THEME.accentRgb}, ${alpha * 1.15})`;
    g.lineWidth = 0.52 * U;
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
    for (let i = 0; i < 5; i++) {
      const p = (i / 5 + t * 0.22) % 1;
      ring2(W / 2, H / 2, p * R, (1 + p * 3.4) * U, 0.11 * (1 - p), 0, 0);
    }
  };

  /* ---------- scenes (starts immediately on MARI at t = 0.00s, NO dot-burst intro) ---------- */
  const sceneMari = (t: number) => {
    // 0.00 - 1.20: MARI enters right from frame 1
    bg(THEME.mid);
    rays(t, 0.055);
    corners(t, 0.2);
    const s = fit('MARI', W * 0.84, H * 0.5);
    camera(1 + t * 0.07, 0, () => {
      for (let k = 1; k <= 2; k++) {
        const off = outExpo(prog(t, 0.22 + k * 0.05, 0.55)) * s * 0.98 * k;
        drawText('MARI', W / 2, H / 2 - off, s, `rgba(${THEME.accentRgb}, 0.42)`, { stroke: 0.34 * U });
        drawText('MARI', W / 2, H / 2 + off, s, `rgba(${THEME.accentRgb}, 0.42)`, { stroke: 0.34 * U });
      }
      rect(
        0,
        H / 2 - s * 0.6 * outExpo(prog(t, 0.05, 0.35)),
        W,
        s * 1.2 * outExpo(prog(t, 0.05, 0.35)),
        `rgba(${THEME.bgRgb}, ${THEME.isDark ? 0.5 : 0.65})`
      );
      dust(
        'MARI',
        18,
        (tt) =>
          tt < 0.05
            ? null
            : { x: W / 2, y: H / 2 + (1 - back(prog(tt, 0.05, 0.42))) * H * 0.55, s: s * (1 + tt * 0.07) },
        10
      );
      letters('MARI', s).forEach(({ ch, x }, i) => {
        const p = prog(t, i * 0.055, 0.38);
        if (p <= 0 && i > 0) return;
        // Start first letter immediately visible on frame 1 so there is zero blank frame
        const pv = Math.max(i === 0 ? 0.14 : 0, p);
        const e = back(pv);
        drawText(ch, W / 2 + x, H / 2 + (1 - e) * H * 0.68, s, THEME.inkText, {
          sy: 1 + (1 - pv) * 0.72,
          sx: 1 - (1 - pv) * 0.28,
        });
      });
    });
    burst(W / 2, H / 2, prog(t, 0.34, 0.45), `rgba(${THEME.accentRgb}, 0.7)`);
  };

  const sceneMulai = (t: number) => {
    // 1.20 - 2.10: deep navy band with sky blue border
    bg(THEME.bg, true);
    const s = fit('MULAI', W * 0.84, H * 0.45);
    camera(1.04, -0.06, () => {
      const rows = 5;
      const rh = H / 4;
      setFont(rh * 0.8);
      const gap = g.measureText('MULAI').width + 6 * U;
      for (let r = 0; r < rows; r++) {
        const dir = r % 2 ? 1 : -1;
        for (let k = -2; k <= 2; k++) {
          drawText(
            'MULAI',
            W / 2 + k * gap + dir * (t - 1.2) * W * 0.35,
            r * rh - rh * 0.25,
            rh * 0.8,
            `rgba(${THEME.secondaryRgb}, 0.2)`,
            { stroke: 0.26 * U }
          );
        }
      }
      const p = outExpo(prog(t, 1.22, 0.5));
      const x = lerp(-W * 0.8, W / 2, p) + (t - 1.5) * 3 * U;
      const bandW = lerp(0, W * 2.4, outExpo(prog(t, 1.18, 0.45)));
      rect(-W * 0.6, H / 2 - s * 0.66, bandW, s * 1.32, THEME.accentDeep);
      rect(-W * 0.6, H / 2 - s * 0.66, bandW, Math.max(2, 0.32 * U), `rgba(${THEME.accentRgb}, 0.62)`);
      rect(-W * 0.6, H / 2 + s * 0.66, bandW, Math.max(2, 0.32 * U), `rgba(${THEME.accentRgb}, 0.62)`);
      dust(
        'MULAI',
        18,
        (tt) =>
          tt < 1.22
            ? null
            : { x: lerp(-W * 0.8, W / 2, outExpo(prog(tt, 1.22, 0.5))) + (tt - 1.5) * 3 * U, y: H / 2, s },
        700
      );
      drawText('MULAI', x, H / 2, s, THEME.inkText, { skew: -(1 - p) * 0.8, sx: 1 + (1 - p) * 0.6 });
    });
  };

  const sceneGratis = (t: number) => {
    // 2.10 - 3.10: deep navy + calm layered blue echoes
    bg(THEME.deep, true);
    rays(-t, 0.04);
    ripples(t);
    corners(t, 0.18);
    const s = fit('GRATIS', W * 0.86, H * 0.45);
    const p = outExpo(prog(t, 2.1, 0.42));
    const shake = Math.sin(t * 90) * (1 - prog(t, 2.32, 0.3)) * prog(t, 2.3, 0.02) * 1.6 * U;
    const stackCols = [THEME.wipeSoft, THEME.accentDeep, THEME.bg, `rgba(${THEME.cobaltRgb}, 0.52)`];
    camera(1 + (t - 2.1) * 0.06, lerp(-0.25, -0.03, p), () => {
      dust(
        'GRATIS',
        20,
        (tt) => (tt < 2.12 ? null : { x: W / 2, y: H / 2, s: s * lerp(7, 1, outExpo(prog(tt, 2.1, 0.42))) }),
        1400
      );
      for (let k = 4; k >= 1; k--) {
        const off = outExpo(prog(t, 2.36, 0.55)) * k * s * 0.14;
        drawText('GRATIS', W / 2 + off * 0.35, H / 2 + off, s, stackCols[k - 1]);
      }
      drawText('GRATIS', W / 2 + shake, H / 2, s * lerp(7, 1, p), THEME.inkText);
    });
    burst(W / 2, H / 2, prog(t, 2.36, 0.5), `rgba(${THEME.accentRgb}, 0.65)`);
  };

  const getLayout = () => {
    FACE = MONT;
    const s2 = fit('MULAI GRATIS!', W * 0.8, H * 0.205);
    const s1 = fit('MARI', W * 0.58, s2 * 1.08);
    FACE = ANTON;
    const y2 = H * 0.48;
    return { s1, s2, y1: y2 - (s1 + s2) * 0.5, y2 };
  };

  const rebuildBackdropCaches = () => {
    if (W <= 0 || H <= 0) {
      backdropRadial = null;
      gridFade = null;
      return;
    }
    const gr = g.createRadialGradient(W / 2, H * 0.32, 0, W / 2, H * 0.42, Math.hypot(W, H) * 0.56);
    gr.addColorStop(0, `rgba(${THEME.accentRgb}, 0.10)`);
    gr.addColorStop(0.55, `rgba(${THEME.accentRgb}, 0.03)`);
    gr.addColorStop(1, `rgba(${THEME.accentRgb}, 0)`);
    backdropRadial = gr;

    const hy = H * 0.18;
    const fade = g.createLinearGradient(0, hy, 0, H);
    fade.addColorStop(0, `rgba(${THEME.accentRgb}, 0)`);
    fade.addColorStop(0.6, `rgba(${THEME.accentRgb}, 0.12)`);
    fade.addColorStop(1, `rgba(${THEME.accentRgb}, 0)`);
    gridFade = fade;
  };

  const backdrop = (t: number) => {
    // Transparent clear so CSS .mm-kanji-layer floats independently behind perspective grid & CTA text
    g.clearRect(0, 0, W, H);
    if (backdropRadial) {
      rect(0, 0, W, H, backdropRadial);
    }

    const hy = H * 0.18;
    g.lineWidth = Math.max(1, 0.11 * U);
    for (let i = 0; i < 12; i++) {
      const z = (i + ((t * 0.25) % 1)) / 12;
      const y = hy + z ** 1.9 * (H - hy);
      g.strokeStyle = `rgba(${THEME.accentRgb}, ${(z * 0.13).toFixed(3)})`;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    if (gridFade) {
      g.strokeStyle = gridFade;
      g.beginPath();
      for (let i = -13; i <= 13; i++) {
        g.moveTo(W / 2 + i * W * 0.022, hy);
        g.lineTo(W / 2 + i * W * 0.13, H);
      }
      g.stroke();
    }

    const starCount = W < 640 ? 18 : 28;
    for (let i = 0; i < starCount; i++) {
      g.globalAlpha = 0.16 + 0.34 * Math.abs(Math.sin(t * 1.2 + i));
      g.fillStyle = i % 2 === 0 ? THEME.softInk : THEME.accent;
      const s = (0.14 + rnd(i + 3) * 0.24) * U;
      g.fillRect(rnd(i + 1) * W, rnd(i + 2) * H, s, s);
    }
    g.globalAlpha = 1;
  };

  const sceneFinal = (t: number) => {
    backdrop(t);
    const { s1, s2, y1, y2 } = getLayout();
    FACE = MONT;
    camera(lerp(1.12, 1, outExpo(prog(t, 3.1, 1.25))), 0, () => {
      letters('MARI', s1).forEach(({ ch, x }, i) => {
        const p = prog(t, 3.14 + i * 0.07, 0.4);
        if (p <= 0) return;
        const e = outExpo(p);
        drawText(ch, W / 2 + x * lerp(2.2, 1, e), y1, s1 * lerp(3.5, 1, e), THEME.inkText, {
          rot: (1 - e) * (i % 2 ? 0.3 : -0.3),
        });
      });
      const p = outExpo(prog(t, 3.66, 0.55));
      if (t > 3.66) {
        drawText('MULAI GRATIS!', lerp(-W * 0.8, W / 2, p), y2, s2, THEME.accent, {
          skew: -(1 - p) * 0.9,
          sx: 1 + (1 - p) * 0.8,
        });
      }

      // Soft white sheen sweep across second line (synced with Footer "Tracker" sheen)
      const q = prog(t, SHEEN_START, 1.15);
      if (q > 0 && q < 1) {
        const x = lerp(-0.1 * W, 1.1 * W, inOut(q));
        const gr = g.createLinearGradient(x - 9 * U - W / 2, 0, x + 9 * U - W / 2, 0);
        gr.addColorStop(0, 'rgba(255, 255, 255, 0)');
        gr.addColorStop(0.5, 'rgba(255, 255, 255, 0.55)');
        gr.addColorStop(1, 'rgba(255, 255, 255, 0)');
        drawText('MULAI GRATIS!', W / 2, y2, s2, gr);
      }
    });
    FACE = ANTON;
  };

  /* ---------- slanted wipe transitions ---------- */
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

  const resetFooterStatic = () => {
    lastFooterPhase = null;
    for (let i = 0; i < charEls.length; i += 1) {
      const ch = charEls[i];
      ch.style.transform = 'translate3d(0, 0, 0) scale(1)';
      ch.style.opacity = '1';
    }
    if (taglineEl) {
      taglineEl.style.transform = 'translate3d(0, 0, 0)';
      taglineEl.style.opacity = '1';
    }
  };

  // Drive Footer "Philia Tracker" per character from the exact same master clock t
  // Pure GPU transform + opacity (zero filter: blur)
  const updateFooter = (t: number) => {
    if (charEls.length === 0 && !taglineEl) return;

    if (t < FOOTER_IN_END) {
      lastFooterPhase = 'in';
      for (let i = 0; i < charEls.length; i += 1) {
        const ch = charEls[i];
        const rawP = prog(t, i * CHAR_IN_STAGGER, CHAR_IN_DUR);
        // Ensure first letter P is immediately visible on frame 1 (never blank)
        const p = i === 0 ? Math.max(0.18, rawP) : rawP;
        if (p <= 0) {
          ch.style.transform = 'translate3d(0, 18px, 0) scale(0.92)';
          ch.style.opacity = '0';
        } else {
          const e = easeInGraph(p);
          const ty = 18 * (1 - e);
          const sc = 0.92 + 0.08 * e;
          ch.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
          ch.style.opacity = Math.min(1, e * 1.15).toFixed(3);
        }
      }
      if (taglineEl) {
        const eTag = easeInGraph(prog(t, 0.85, 0.4));
        taglineEl.style.transform = `translate3d(0, ${(8 * (1 - eTag)).toFixed(2)}px, 0)`;
        taglineEl.style.opacity = eTag.toFixed(3);
      }
      return;
    }

    if (t < FOOTER_OUT_START) {
      if (lastFooterPhase !== 'hold') {
        lastFooterPhase = 'hold';
        for (let i = 0; i < charEls.length; i += 1) {
          const ch = charEls[i];
          ch.style.transform = 'translate3d(0, 0, 0) scale(1)';
          ch.style.opacity = '1';
        }
        if (taglineEl) {
          taglineEl.style.transform = 'translate3d(0, 0, 0)';
          taglineEl.style.opacity = '1';
        }
      }
      return;
    }

    if (t < FOOTER_OUT_END) {
      lastFooterPhase = 'out';
      for (let i = 0; i < charEls.length; i += 1) {
        const ch = charEls[i];
        const p = prog(t, FOOTER_OUT_START + i * CHAR_OUT_STAGGER, CHAR_OUT_DUR);
        const e = easeOutGraph(p);
        const ty = -10 * e;
        const sc = 1 - 0.04 * e;
        ch.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
        ch.style.opacity = Math.max(0, 1 - e).toFixed(3);
      }
      if (taglineEl) {
        const eTag = easeOutGraph(prog(t, FOOTER_OUT_START, 0.34));
        taglineEl.style.transform = `translate3d(0, ${(-6 * eTag).toFixed(2)}px, 0)`;
        taglineEl.style.opacity = Math.max(0, 1 - eTag).toFixed(3);
      }
      return;
    }

    // PAUSE phase (8.26s - 8.50s)
    if (lastFooterPhase !== 'pause') {
      lastFooterPhase = 'pause';
      for (let i = 0; i < charEls.length; i += 1) {
        const ch = charEls[i];
        ch.style.transform = 'translate3d(0, 18px, 0) scale(0.92)';
        ch.style.opacity = '0';
      }
      if (taglineEl) {
        taglineEl.style.transform = 'translate3d(0, 8px, 0)';
        taglineEl.style.opacity = '0';
      }
    }
  };

  // Single-pass direct render onto canvas (zero blank intro frame)
  const render = (t: number) => {
    if (W <= 0 || H <= 0) return;
    NOW = t;
    g.setTransform(1, 0, 0, 1, 0, 0);

    if (t < 1.2) sceneMari(t);
    else if (t < 2.1) sceneMulai(t);
    else if (t < 3.1) sceneGratis(t);
    else sceneFinal(t);

    wipe(t, 1.2, [THEME.accentDeep, THEME.wipeSoft, THEME.wipeDark]);
    wipe(t, 3.1, [THEME.wipeMid, THEME.wipeDark, THEME.wipeSoft]);

    // Synced exit wipe during FOOTER_OUT_START..FOOTER_OUT_END, brief navy hold before looping to MARI
    if (t >= FOOTER_OUT_START) {
      const end = inOut(prog(t, FOOTER_OUT_START, FOOTER_OUT_END - FOOTER_OUT_START));
      if (end > 0) {
        rect(0, H * (1 - end), W, H * end, THEME.bg);
      }
    }
  };

  const syncSize = () => {
    const rw = sectionRoot.clientWidth;
    const rh = sectionRoot.clientHeight;
    if (rw <= 0 || rh <= 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = cv.width = Math.max(1, Math.round(rw * dpr));
    H = cv.height = Math.max(1, Math.round(rh * dpr));
    U = Math.min(W, H) / 100;
    rebuildBackdropCaches();
    const { s2, y2 } = getLayout();
    const topPx = Math.min(rh - 72, Math.max(16, (y2 + s2 * 0.98) / dpr));
    cta.style.top = `${topPx}px`;
    if (still) {
      render(5.6);
      cta.classList.add('mm-on');
      resetFooterStatic();
    } else if (!frame) {
      render(0.45);
    }
  };

  syncSize();
  const ro = new ResizeObserver(() => {
    window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(syncSize);
  });
  ro.observe(sectionRoot);

  const loop = (now: number) => {
    if (disposed || !visible) {
      frame = 0;
      return;
    }
    if (W > 0 && H > 0) {
      const t = Math.max(0, (now - start) / 1000) % DUR;
      render(t);
      cta.classList.toggle('mm-on', t >= BTN_AT && t < FOOTER_OUT_START);
      updateFooter(t);
    }
    frame = window.requestAnimationFrame(loop);
  };

  const stopLoop = () => {
    if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
    // Always restore visible static wordmark when paused/offscreen so footer never gets stuck at opacity: 0
    resetFooterStatic();
  };

  const startLoop = () => {
    if (still || disposed || !visible || frame) return;
    start = performance.now();
    render(0);
    updateFooter(0);
    cta.classList.remove('mm-on');
    frame = window.requestAnimationFrame(loop);
  };

  const io = new IntersectionObserver(
    ([entry]) => {
      const nowVisible = Boolean(entry?.isIntersecting);
      if (nowVisible && !visible) {
        visible = true;
        sectionRoot.classList.remove('mm-paused');
        if (still) {
          render(5.6);
          cta.classList.add('mm-on');
          resetFooterStatic();
        } else {
          startLoop();
        }
      } else if (!nowVisible && visible) {
        visible = false;
        sectionRoot.classList.add('mm-paused');
        stopLoop();
      }
    },
    { threshold: 0.04 }
  );
  io.observe(observeRoot ?? sectionRoot);

  // Initialize footer visible immediately so it never flashes blank on initial scroll
  resetFooterStatic();

  Promise.all([
    document.fonts.load(`100px ${ANTON}`),
    document.fonts.load(`100px ${MONT}`),
  ])
    .catch(() => {})
    .finally(() => {
      if (disposed) return;
      wordWidthCache.clear();
      syncSize();
    });

  const unsubTheme = subscribeLandingTheme((nextTheme) => {
    THEME = toMotionTheme(nextTheme);
    rebuildLamp();
    rebuildBackdropCaches();
    if (still) {
      render(5.6);
    } else if (!frame && visible) {
      render(0.45);
    }
  });

  if (still) {
    sectionRoot.classList.add('mm-paused');
    render(5.6);
    cta.classList.add('mm-on');
    resetFooterStatic();
  }

  return function dispose() {
    disposed = true;
    unsubTheme();
    stopLoop();
    window.cancelAnimationFrame(resizeRaf);
    ro.disconnect();
    io.disconnect();
    resetFooterStatic();
  };
}
