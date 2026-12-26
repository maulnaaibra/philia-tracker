// Kinetic typography motion graphic "MARI / MULAI GRATIS!"
// Optimized for 60fps startup (zero getImageData readbacks, single-pass render, cached gradients,
// batched grid strokes, dpr <= 1.5, staggered startup, true offscreen rAF pause)
// and locked to Philia Tracker deep-navy + pure sky-blue palette (#050d17–#071322, #38bdf8/#0ea5e9/#0284c7).

const DUR = 9; // loop duration (seconds)
const BTN_AT = 4.85; // CTA entrance timestamp (seconds)
const STARTUP_DELAY_MS = 100; // let scroll settle before starting 60fps loop
const HITS = [0.82, 2.86, 3.98, 4.55];

const ANTON = '"Philia Motion Anton", Impact, sans-serif';
const MONT = '"Philia Motion Mont", "Montserrat", "Plus Jakarta Sans", sans-serif';

const THEME = {
  bg: '#07111c',
  deep: '#050d17',
  mid: '#081526',
  wipeDark: '#050d17',
  wipeMid: '#0a1b32',
  wipeSoft: '#0e2545',
  accent: '#38bdf8',
  accentRgb: '56, 189, 248',
  secondaryRgb: '14, 165, 233',
  cobaltRgb: '2, 132, 199',
  accentSoft: '#7dd3fc',
  accentDeep: '#0a2240',
  inkText: '#ffffff',
  softWhite: 'rgba(255, 255, 255, 0.7)',
} as const;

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
  const g = cv?.getContext('2d', { alpha: false }) ?? null;
  if (!cv || !cta || !g) return () => {};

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
  let startupTimer = 0;
  let start = 0;
  const still = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Cached per-size gradients & offscreen soft glow stamp
  let backdropRadial: CanvasGradient | null = null;
  let gridFade: CanvasGradient | null = null;

  const lamp = document.createElement('canvas');
  lamp.width = 128;
  lamp.height = 128;
  const lg = lamp.getContext('2d');
  if (lg) {
    (
      [
        [0.3, 0.3],
        [0.75, 0.6],
        [0.35, 0.85],
      ] as const
    ).forEach(([x, y]) => {
      const gr = lg.createRadialGradient(x * 128, y * 128, 0, x * 128, y * 128, 60);
      gr.addColorStop(0, `rgba(${THEME.secondaryRgb}, 0.11)`);
      gr.addColorStop(0.55, `rgba(${THEME.cobaltRgb}, 0.04)`);
      gr.addColorStop(1, `rgba(${THEME.cobaltRgb}, 0)`);
      lg.fillStyle = gr;
      lg.fillRect(0, 0, 128, 128);
    });
  }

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

  // Analytical bounding-box dust emitter (replaces expensive getImageData() GPU readback)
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
      // Place particle along word perimeter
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
      g.fillStyle = i % 3 === 0 ? THEME.softWhite : THEME.accent;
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

  const bg = (c: string, oversized = false) => {
    const t = NOW;
    if (oversized) {
      rect(-W * 0.25, -H * 0.25, W * 1.5, H * 1.5, c);
    } else {
      rect(0, 0, W, H, c);
    }
    glow(t);
    // Subtle drifting edge dots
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
          ? `rgba(255, 255, 255, ${(0.22 + rnd(i + 5) * 0.2).toFixed(3)})`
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

  /* ---------- scenes ---------- */
  const intro = (t: number) => {
    // 0.0 - 0.5: lightweight solid expanding rings (no 4x bg() redraws per frame)
    rect(0, 0, W, H, THEME.deep);
    const R = Math.hypot(W, H) * 0.6;
    (
      [
        [THEME.wipeSoft, 0],
        [THEME.bg, 0.07],
        [THEME.mid, 0.14],
      ] as const
    ).forEach(([c, d]) => {
      const r = R * inOut(prog(t, d, 0.36));
      if (r <= 0) return;
      g.fillStyle = c;
      g.beginPath();
      g.arc(W / 2, H / 2, r, 0, Math.PI * 2);
      g.fill();
    });
    glow(t);
    for (let i = 0; i < 24; i++) {
      const a = rnd(i + 40) * Math.PI * 2;
      const r = R * inOut(prog(t, rnd(i + 41) * 0.14, 0.36)) + (rnd(i + 42) - 0.3) * 12 * U;
      g.fillStyle = i % 3 === 0 ? THEME.softWhite : `rgba(${THEME.accentRgb}, 0.58)`;
      g.beginPath();
      g.arc(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, (0.28 + rnd(i + 43) * 0.65) * U, 0, Math.PI * 2);
      g.fill();
    }
  };

  const sceneMari = (t: number) => {
    // 0.5 - 1.7: deep navy-cobalt background
    bg(THEME.mid);
    rays(t, 0.055);
    corners(t, 0.2);
    const s = fit('MARI', W * 0.84, H * 0.5);
    camera(1 + (t - 0.5) * 0.07, 0, () => {
      for (let k = 1; k <= 2; k++) {
        const off = outExpo(prog(t, 0.72 + k * 0.05, 0.6)) * s * 0.98 * k;
        drawText('MARI', W / 2, H / 2 - off, s, `rgba(${THEME.accentRgb}, 0.42)`, { stroke: 0.34 * U });
        drawText('MARI', W / 2, H / 2 + off, s, `rgba(${THEME.accentRgb}, 0.42)`, { stroke: 0.34 * U });
      }
      rect(
        0,
        H / 2 - s * 0.6 * outExpo(prog(t, 0.6, 0.35)),
        W,
        s * 1.2 * outExpo(prog(t, 0.6, 0.35)),
        'rgba(5, 13, 23, 0.48)'
      );
      dust(
        'MARI',
        18,
        (tt) =>
          tt < 0.55
            ? null
            : { x: W / 2, y: H / 2 + (1 - back(prog(tt, 0.55, 0.45))) * H * 0.6, s: s * (1 + (tt - 0.5) * 0.07) },
        10
      );
      letters('MARI', s).forEach(({ ch, x }, i) => {
        const p = prog(t, 0.48 + i * 0.065, 0.38);
        if (p <= 0) return;
        const e = back(p);
        drawText(ch, W / 2 + x, H / 2 + (1 - e) * H * 0.75, s, THEME.inkText, {
          sy: 1 + (1 - p) * 0.85,
          sx: 1 - (1 - p) * 0.32,
        });
      });
    });
    burst(W / 2, H / 2, prog(t, 0.82, 0.45), `rgba(${THEME.accentRgb}, 0.7)`);
  };

  const sceneMulai = (t: number) => {
    // 1.7 - 2.6: deep navy band with sky blue border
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
            W / 2 + k * gap + dir * (t - 1.7) * W * 0.35,
            r * rh - rh * 0.25,
            rh * 0.8,
            `rgba(${THEME.secondaryRgb}, 0.2)`,
            { stroke: 0.26 * U }
          );
        }
      }
      const p = outExpo(prog(t, 1.72, 0.5));
      const x = lerp(-W * 0.8, W / 2, p) + (t - 2.0) * 3 * U;
      const bandW = lerp(0, W * 2.4, outExpo(prog(t, 1.68, 0.45)));
      rect(-W * 0.6, H / 2 - s * 0.66, bandW, s * 1.32, THEME.accentDeep);
      rect(-W * 0.6, H / 2 - s * 0.66, bandW, Math.max(2, 0.32 * U), `rgba(${THEME.accentRgb}, 0.62)`);
      rect(-W * 0.6, H / 2 + s * 0.66, bandW, Math.max(2, 0.32 * U), `rgba(${THEME.accentRgb}, 0.62)`);
      dust(
        'MULAI',
        18,
        (tt) =>
          tt < 1.72
            ? null
            : { x: lerp(-W * 0.8, W / 2, outExpo(prog(tt, 1.72, 0.5))) + (tt - 2.0) * 3 * U, y: H / 2, s },
        700
      );
      drawText('MULAI', x, H / 2, s, THEME.inkText, { skew: -(1 - p) * 0.8, sx: 1 + (1 - p) * 0.6 });
    });
  };

  const sceneGratis = (t: number) => {
    // 2.6 - 3.6: deep navy + calm layered blue echoes
    bg(THEME.deep, true);
    rays(-t, 0.04);
    ripples(t);
    corners(t, 0.18);
    const s = fit('GRATIS', W * 0.86, H * 0.45);
    const p = outExpo(prog(t, 2.6, 0.42));
    const shake = Math.sin(t * 90) * (1 - prog(t, 2.82, 0.3)) * prog(t, 2.8, 0.02) * 1.6 * U;
    const stackCols = [THEME.wipeSoft, THEME.accentDeep, THEME.bg, `rgba(${THEME.cobaltRgb}, 0.52)`];
    camera(1 + (t - 2.6) * 0.06, lerp(-0.25, -0.03, p), () => {
      dust(
        'GRATIS',
        20,
        (tt) => (tt < 2.62 ? null : { x: W / 2, y: H / 2, s: s * lerp(7, 1, outExpo(prog(tt, 2.6, 0.42))) }),
        1400
      );
      for (let k = 4; k >= 1; k--) {
        const off = outExpo(prog(t, 2.86, 0.55)) * k * s * 0.14;
        drawText('GRATIS', W / 2 + off * 0.35, H / 2 + off, s, stackCols[k - 1]);
      }
      drawText('GRATIS', W / 2 + shake, H / 2, s * lerp(7, 1, p), THEME.inkText);
    });
    burst(W / 2, H / 2, prog(t, 2.86, 0.5), `rgba(${THEME.accentRgb}, 0.65)`);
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
    gr.addColorStop(0, `rgba(${THEME.secondaryRgb}, 0.11)`);
    gr.addColorStop(0.55, `rgba(${THEME.cobaltRgb}, 0.04)`);
    gr.addColorStop(1, `rgba(${THEME.cobaltRgb}, 0)`);
    backdropRadial = gr;

    const hy = H * 0.18;
    const fade = g.createLinearGradient(0, hy, 0, H);
    fade.addColorStop(0, `rgba(${THEME.accentRgb}, 0)`);
    fade.addColorStop(0.6, `rgba(${THEME.secondaryRgb}, 0.2)`);
    fade.addColorStop(1, `rgba(${THEME.cobaltRgb}, 0)`);
    gridFade = fade;
  };

  const backdrop = (t: number) => {
    rect(0, 0, W, H, THEME.bg);
    if (backdropRadial) {
      rect(0, 0, W, H, backdropRadial);
    }

    // Perspective grid (batched vertical lines = 1 stroke() call)
    const hy = H * 0.18;
    g.lineWidth = Math.max(1, 0.11 * U);
    for (let i = 0; i < 12; i++) {
      const z = (i + ((t * 0.25) % 1)) / 12;
      const y = hy + z ** 1.9 * (H - hy);
      g.strokeStyle = `rgba(${THEME.accentRgb}, ${(z * 0.2).toFixed(3)})`;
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

    // Lightweight stars (alternating soft white & sky blue)
    const starCount = W < 640 ? 18 : 28;
    for (let i = 0; i < starCount; i++) {
      g.globalAlpha = 0.16 + 0.34 * Math.abs(Math.sin(t * 1.2 + i));
      g.fillStyle = i % 2 === 0 ? THEME.softWhite : THEME.accent;
      const s = (0.14 + rnd(i + 3) * 0.24) * U;
      g.fillRect(rnd(i + 1) * W, rnd(i + 2) * H, s, s);
    }
    g.globalAlpha = 1;

    // Floating faint Japanese kanji
    g.fillStyle = `rgba(${THEME.accentRgb}, 0.14)`;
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
        drawText(ch, W / 2 + x * lerp(2.2, 1, e), y1, s1 * lerp(3.5, 1, e), THEME.inkText, {
          rot: (1 - e) * (i % 2 ? 0.3 : -0.3),
        });
      });
      const p = outExpo(prog(t, 4.18, 0.55));
      if (t > 4.18) {
        drawText('MULAI GRATIS!', lerp(-W * 0.8, W / 2, p), y2, s2, THEME.accent, {
          skew: -(1 - p) * 0.9,
          sx: 1 + (1 - p) * 0.8,
        });
      }

      // Soft white sheen sweep across second line
      const q = prog(t, 5.2, 1.3);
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

  /* ---------- slanted wipe transitions (calm deep-navy layers) ---------- */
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

  // Single-pass direct render onto canvas (no double-pass offscreen buf copy)
  const render = (t: number) => {
    if (W <= 0 || H <= 0) return;
    NOW = t;
    g.setTransform(1, 0, 0, 1, 0, 0);

    if (t < 0.5) intro(t);
    else if (t < 1.7) sceneMari(t);
    else if (t < 2.6) sceneMulai(t);
    else if (t < 3.6) sceneGratis(t);
    else sceneFinal(t);

    wipe(t, 1.7, [THEME.accentDeep, THEME.wipeSoft, THEME.wipeDark]);
    wipe(t, 3.6, [THEME.wipeMid, THEME.wipeDark, THEME.wipeSoft]);

    const end = inOut(prog(t, DUR - 0.4, 0.4));
    if (end > 0) {
      rect(0, H * (1 - end), W, H * end, THEME.deep);
    }
  };

  const syncSize = () => {
    const rw = root.clientWidth;
    const rh = root.clientHeight;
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
      render(7);
      cta.classList.add('mm-on');
    } else if (!frame) {
      render(0);
    }
  };

  syncSize();
  const ro = new ResizeObserver(() => {
    window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(syncSize);
  });
  ro.observe(root);

  const loop = (now: number) => {
    if (disposed || !visible) {
      frame = 0;
      return;
    }
    if (W > 0 && H > 0) {
      const t = Math.max(0, (now - start) / 1000) % DUR;
      render(t);
      cta.classList.toggle('mm-on', t >= BTN_AT && t < DUR - 0.3);
    }
    frame = window.requestAnimationFrame(loop);
  };

  const stopLoop = () => {
    if (startupTimer) {
      window.clearTimeout(startupTimer);
      startupTimer = 0;
    }
    if (frame) {
      window.cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const scheduleStart = () => {
    if (still || disposed || !visible || frame || startupTimer) return;
    startupTimer = window.setTimeout(() => {
      startupTimer = 0;
      if (disposed || !visible || frame) return;
      start = performance.now();
      frame = window.requestAnimationFrame(loop);
    }, STARTUP_DELAY_MS);
  };

  const io = new IntersectionObserver(
    ([entry]) => {
      const nowVisible = Boolean(entry?.isIntersecting);
      if (nowVisible && !visible) {
        visible = true;
        if (still) {
          render(7);
          cta.classList.add('mm-on');
        } else {
          scheduleStart();
        }
      } else if (!nowVisible && visible) {
        visible = false;
        stopLoop();
      }
    },
    { threshold: 0.08 }
  );
  io.observe(root);

  // Preload subsetted fonts asynchronously without blocking initial frame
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

  if (still) {
    render(7);
    cta.classList.add('mm-on');
  }

  return function dispose() {
    disposed = true;
    stopLoop();
    window.cancelAnimationFrame(resizeRaf);
    ro.disconnect();
    io.disconnect();
  };
}
