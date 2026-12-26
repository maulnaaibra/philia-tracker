import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const SYNC_TIMING = {
  inMs: 650,
  holdMs: 2400,
  outMs: 360,
  pauseMs: 240,
} as const;

const EASE_IN = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EASE_OUT = 'cubic-bezier(0.7, 0, 0.84, 0)';
const SYNC_TOTAL_MS =
  SYNC_TIMING.inMs + SYNC_TIMING.holdMs + SYNC_TIMING.outMs + SYNC_TIMING.pauseMs; // 3650ms

const CTA_LINE_1 = ['M', 'A', 'R', 'I'] as const;
const CTA_LINE_2 = ['M', 'U', 'L', 'A', 'I', '!'] as const;
const CTA_CHARS = [...CTA_LINE_1, ...CTA_LINE_2] as const;

const IN_STAGGER_MS = 32;
const IN_LETTER_SPAN_MS =
  SYNC_TIMING.inMs - (CTA_CHARS.length - 1) * IN_STAGGER_MS;
const OUT_STAGGER_MS = 16;
const OUT_LETTER_SPAN_MS =
  SYNC_TIMING.outMs - (CTA_CHARS.length - 1) * OUT_STAGGER_MS;

const PARTICLE_CONFIG = {
  desktopCount: 118,
  mobileCount: 68,
} as const;

const SHEEN_START_MS = 550;
const SHEEN_DURATION_MS = 750;
const SHEEN_END_MS = SHEEN_START_MS + SHEEN_DURATION_MS;

// Deterministic per-letter vectors: dx/dy ±18..±28px, rotIn ±6..±10deg, dxOut/dyOut ±8..±24px, rotOut ±5..±8deg
const CTA_LETTER_VECTORS = [
  { dx: -26, dy: 22, rotIn: -9, dxOut: -18, dyOut: -12, rotOut: -7 },  // M
  { dx: -18, dy: -24, rotIn: 8, dxOut: -8, dyOut: -16, rotOut: 6 },    // A
  { dx: 20, dy: 26, rotIn: -7, dxOut: 10, dyOut: -14, rotOut: -6 },    // R
  { dx: 26, dy: -20, rotIn: 10, dxOut: 18, dyOut: -10, rotOut: 8 },    // I
  { dx: -28, dy: 20, rotIn: -10, dxOut: -22, dyOut: 10, rotOut: -8 },  // M
  { dx: -20, dy: -22, rotIn: 7, dxOut: -12, dyOut: 14, rotOut: 5 },    // U
  { dx: 18, dy: 24, rotIn: -8, dxOut: 0, dyOut: 16, rotOut: -6 },      // L
  { dx: 22, dy: -26, rotIn: 9, dxOut: 10, dyOut: 14, rotOut: 7 },      // A
  { dx: 24, dy: 20, rotIn: -6, dxOut: 18, dyOut: 12, rotOut: -5 },     // I
  { dx: 28, dy: -22, rotIn: 10, dxOut: 24, dyOut: -8, rotOut: 8 },     // !
] as const;

type SyncPhase = 'in' | 'hold' | 'out' | 'pause';

interface CtaParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  twinklePhase: number;
  twinkleSpeed: number;
  wanderFreq: number;
  wanderAmp: number;
  size: number;
  baseAlpha: number;
  isCyan: boolean;
}

function createCtaParticles(count: number): CtaParticle[] {
  const cols = Math.max(6, Math.round(Math.sqrt(count * 1.5)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const list: CtaParticle[] = [];

  for (let i = 0; i < count; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const s1 = ((i * 73 + 17) % 97) / 97;
    const s2 = ((i * 41 + 29) % 89) / 89;
    const s3 = ((i * 59 + 11) % 83) / 83;
    const angle = s1 * Math.PI * 2;
    const speed = 0.008 + s2 * 0.015;

    list.push({
      x: Math.min(0.98, Math.max(0.02, (col + 0.5 + (s1 - 0.5) * 0.78) / cols)),
      y: Math.min(0.97, Math.max(0.03, (row + 0.5 + (s2 - 0.5) * 0.78) / rows)),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * 0.75 - 0.003,
      twinklePhase: s2 * Math.PI * 2,
      twinkleSpeed: 0.85 + s3 * 1.35,
      wanderFreq: 0.45 + s1 * 0.7,
      wanderAmp: 0.002 + s3 * 0.0035,
      size: i % 5 === 0 ? 1.5 : 2 + s3 * 2,
      baseAlpha: 0.35 + s2 * 0.5,
      isCyan: i % 3 !== 0,
    });
  }
  return list;
}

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

function useSyncedBrandLoop(
  active: boolean,
  reducedMotion: boolean,
  onFrame: (phase: SyncPhase, phaseElapsedMs: number) => void,
  onReset: () => void
) {
  const onFrameRef = useRef(onFrame);
  const onResetRef = useRef(onReset);

  useEffect(() => {
    onFrameRef.current = onFrame;
    onResetRef.current = onReset;
  });

  useEffect(() => {
    if (!active || reducedMotion) {
      onResetRef.current();
      return;
    }

    const holdEnd = SYNC_TIMING.inMs + SYNC_TIMING.holdMs;
    const outEnd = holdEnd + SYNC_TIMING.outMs;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTime) % SYNC_TOTAL_MS;

      if (elapsed < SYNC_TIMING.inMs) {
        onFrameRef.current('in', elapsed);
      } else if (elapsed < holdEnd) {
        onFrameRef.current('hold', elapsed - SYNC_TIMING.inMs);
      } else if (elapsed < outEnd) {
        onFrameRef.current('out', elapsed - holdEnd);
      } else {
        onFrameRef.current('pause', elapsed - outEnd);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      onResetRef.current();
    };
  }, [active, reducedMotion]);
}

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const brandRegionRef = useRef<HTMLDivElement>(null);
  const ctaSectionRef = useRef<HTMLElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);

  const letterElsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const wordmarkElRef = useRef<HTMLDivElement>(null);
  const taglineElRef = useRef<HTMLParagraphElement>(null);
  const trackerSheenRef = useRef<HTMLSpanElement>(null);
  const lastAppliedPhaseRef = useRef<SyncPhase | null>(null);

  const [brandInView, setBrandInView] = useState(false);
  const [ctaRevealed, setCtaRevealed] = useState(false);
  const [isMobileCta, setIsMobileCta] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Single IntersectionObserver driving both CTA "MARI MULAI!" and Footer "Philia Tracker"
  useEffect(() => {
    const el = brandRegionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        setBrandInView(visible);
        if (visible) setCtaRevealed(true);
      },
      { threshold: 0.02 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const resetBrandVisuals = () => {
    lastAppliedPhaseRef.current = null;
    for (let i = 0; i < CTA_CHARS.length; i += 1) {
      const span = letterElsRef.current[i];
      if (!span) continue;
      span.style.transform = 'translate3d(0, 0, 0) scale(1) rotate(0deg)';
      span.style.opacity = '1';
      span.style.filter = 'none';
    }
    if (wordmarkElRef.current) {
      wordmarkElRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
      wordmarkElRef.current.style.opacity = '1';
      wordmarkElRef.current.style.filter = 'none';
    }
    if (taglineElRef.current) {
      taglineElRef.current.style.transform = 'translate3d(0, 0, 0)';
      taglineElRef.current.style.opacity = '1';
      taglineElRef.current.style.filter = 'none';
    }
    if (trackerSheenRef.current) {
      trackerSheenRef.current.style.opacity = '0';
    }
  };

  const renderBrandFrame = (phase: SyncPhase, phaseElapsedMs: number) => {
    if (phase === 'in') {
      lastAppliedPhaseRef.current = 'in';

      for (let i = 0; i < CTA_CHARS.length; i += 1) {
        const span = letterElsRef.current[i];
        if (!span) continue;
        const v = CTA_LETTER_VECTORS[i];
        const localT = Math.min(
          Math.max((phaseElapsedMs - i * IN_STAGGER_MS) / IN_LETTER_SPAN_MS, 0),
          1
        );
        const e = easeInGraph(localT);
        const sc = 0.28 + 0.72 * e;
        const tx = v.dx * (1 - e);
        const ty = v.dy * (1 - e);
        const rot = v.rotIn * (1 - e);
        const op = localT <= 0 ? 0 : Math.min(1, e * 1.15);
        const blur = 4 * (1 - e);

        span.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
        span.style.opacity = op.toFixed(3);
        span.style.filter = blur > 0.08 ? `blur(${blur.toFixed(2)}px)` : 'none';
      }

      if (wordmarkElRef.current) {
        const t = Math.min(Math.max(phaseElapsedMs / SYNC_TIMING.inMs, 0), 1);
        const e = easeInGraph(t);
        const sc = 0.85 + 0.15 * e;
        const ty = 12 * (1 - e);
        const op = Math.min(1, e * 1.1);
        wordmarkElRef.current.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
        wordmarkElRef.current.style.opacity = op.toFixed(3);
        wordmarkElRef.current.style.filter = 'none';
      }

      if (taglineElRef.current) {
        const tTag = Math.min(
          Math.max((phaseElapsedMs - 90) / (SYNC_TIMING.inMs - 90), 0),
          1
        );
        const eTag = easeInGraph(tTag);
        taglineElRef.current.style.transform = `translate3d(0, ${(10 * (1 - eTag)).toFixed(2)}px, 0)`;
        taglineElRef.current.style.opacity = eTag.toFixed(3);
        taglineElRef.current.style.filter = 'none';
      }

      if (trackerSheenRef.current) {
        trackerSheenRef.current.style.opacity = '0';
      }
      return;
    }

    if (phase === 'hold') {
      if (lastAppliedPhaseRef.current !== 'hold') {
        lastAppliedPhaseRef.current = 'hold';
        for (let i = 0; i < CTA_CHARS.length; i += 1) {
          const span = letterElsRef.current[i];
          if (!span) continue;
          span.style.transform = 'translate3d(0, 0, 0) scale(1) rotate(0deg)';
          span.style.opacity = '1';
          span.style.filter = 'none';
        }
        if (wordmarkElRef.current) {
          wordmarkElRef.current.style.transform = 'translate3d(0, 0, 0) scale(1)';
          wordmarkElRef.current.style.opacity = '1';
          wordmarkElRef.current.style.filter = 'none';
        }
        if (taglineElRef.current) {
          taglineElRef.current.style.transform = 'translate3d(0, 0, 0)';
          taglineElRef.current.style.opacity = '1';
          taglineElRef.current.style.filter = 'none';
        }
      }

      if (trackerSheenRef.current) {
        if (phaseElapsedMs >= SHEEN_START_MS && phaseElapsedMs <= SHEEN_END_MS) {
          const s = (phaseElapsedMs - SHEEN_START_MS) / SHEEN_DURATION_MS;
          trackerSheenRef.current.style.backgroundPosition = `${((1 - s) * 100).toFixed(2)}% 50%`;
          trackerSheenRef.current.style.opacity = Math.sin(s * Math.PI).toFixed(3);
        } else if (trackerSheenRef.current.style.opacity !== '0') {
          trackerSheenRef.current.style.opacity = '0';
        }
      }
      return;
    }

    if (phase === 'out') {
      lastAppliedPhaseRef.current = 'out';

      for (let i = 0; i < CTA_CHARS.length; i += 1) {
        const span = letterElsRef.current[i];
        if (!span) continue;
        const v = CTA_LETTER_VECTORS[i];
        const localOut = Math.min(
          Math.max((phaseElapsedMs - i * OUT_STAGGER_MS) / OUT_LETTER_SPAN_MS, 0),
          1
        );
        const e = easeOutGraph(localOut);
        const sc = 1 + 0.65 * e;
        const tx = v.dxOut * e;
        const ty = v.dyOut * e;
        const rot = v.rotOut * e;
        const op = Math.max(0, 1 - e);
        const blur = 8 * e;

        span.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)}) rotate(${rot.toFixed(2)}deg)`;
        span.style.opacity = op.toFixed(3);
        span.style.filter = blur > 0.08 ? `blur(${blur.toFixed(2)}px)` : 'none';
      }

      const t = Math.min(Math.max(phaseElapsedMs / SYNC_TIMING.outMs, 0), 1);
      const e = easeOutGraph(t);
      const wmOp = Math.max(0, 1 - e);

      if (wordmarkElRef.current) {
        const sc = 1 + 0.18 * e;
        const blur = 5 * e;
        wordmarkElRef.current.style.transform = `translate3d(0, 0, 0) scale(${sc.toFixed(4)})`;
        wordmarkElRef.current.style.opacity = wmOp.toFixed(3);
        wordmarkElRef.current.style.filter =
          blur > 0.08 ? `blur(${blur.toFixed(2)}px)` : 'none';
      }

      if (taglineElRef.current) {
        const blur = 4 * e;
        taglineElRef.current.style.transform = `translate3d(0, ${(6 * e).toFixed(2)}px, 0)`;
        taglineElRef.current.style.opacity = wmOp.toFixed(3);
        taglineElRef.current.style.filter =
          blur > 0.08 ? `blur(${blur.toFixed(2)}px)` : 'none';
      }

      if (trackerSheenRef.current) {
        trackerSheenRef.current.style.opacity = '0';
      }
      return;
    }

    // phase === 'pause'
    if (lastAppliedPhaseRef.current !== 'pause') {
      lastAppliedPhaseRef.current = 'pause';
      for (let i = 0; i < CTA_CHARS.length; i += 1) {
        const span = letterElsRef.current[i];
        if (!span) continue;
        span.style.transform = 'translate3d(0, 0, 0) scale(0.28) rotate(0deg)';
        span.style.opacity = '0';
        span.style.filter = 'none';
      }
      if (wordmarkElRef.current) {
        wordmarkElRef.current.style.transform = 'translate3d(0, 12px, 0) scale(0.85)';
        wordmarkElRef.current.style.opacity = '0';
        wordmarkElRef.current.style.filter = 'none';
      }
      if (taglineElRef.current) {
        taglineElRef.current.style.transform = 'translate3d(0, 10px, 0)';
        taglineElRef.current.style.opacity = '0';
        taglineElRef.current.style.filter = 'none';
      }
      if (trackerSheenRef.current) {
        trackerSheenRef.current.style.opacity = '0';
      }
    }
  };

  useSyncedBrandLoop(brandInView, reducedMotion, renderBrandFrame, resetBrandVisuals);

  // Keep particle canvas sized cleanly via ResizeObserver (dpr capped at 1.5, avoids loop notifications)
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    const section = ctaSectionRef.current;
    if (!canvas || !section) return;

    let rafResizeId = 0;

    const applySize = () => {
      const rect = section.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== nextW) canvas.width = nextW;
      if (canvas.height !== nextH) canvas.height = nextH;
      const mobile = rect.width < 640;
      setIsMobileCta((prev) => (prev === mobile ? prev : mobile));
    };

    applySize();
    const ro = new ResizeObserver(() => {
      window.cancelAnimationFrame(rafResizeId);
      rafResizeId = window.requestAnimationFrame(applySize);
    });
    ro.observe(section);
    return () => {
      window.cancelAnimationFrame(rafResizeId);
      ro.disconnect();
    };
  }, []);

  // Independent ambient particle canvas (118 desktop / 68 mobile, 1.5px depth + 2–4px main, decoupled from text loop)
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;
    if (!canvas || !ctx) return;

    if (!brandInView || reducedMotion) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const count = isMobileCta
      ? PARTICLE_CONFIG.mobileCount
      : PARTICLE_CONFIG.desktopCount;
    const particles = createCtaParticles(count);
    let prevNow = performance.now();
    let rafId = 0;

    const edgeFade = (v: number) => {
      const margin = 0.08;
      if (v < margin) return Math.max(0, v / margin);
      if (v > 1 - margin) return Math.max(0, (1 - v) / margin);
      return 1;
    };

    const tick = (now: number) => {
      const dt = Math.min(Math.max((now - prevNow) / 1000, 0), 0.05);
      prevNow = now;
      const sec = now * 0.001;

      const w = canvas.width;
      const h = canvas.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < particles.length; i += 1) {
        const pt = particles[i];
        pt.x += (pt.vx + Math.sin(sec * pt.wanderFreq + pt.twinklePhase) * pt.wanderAmp) * dt;
        pt.y += (pt.vy + Math.cos(sec * pt.wanderFreq * 0.8 + pt.twinklePhase) * pt.wanderAmp) * dt;

        if (pt.x < -0.02) pt.x = 1.02;
        else if (pt.x > 1.02) pt.x = -0.02;
        if (pt.y < -0.02) pt.y = 1.02;
        else if (pt.y > 1.02) pt.y = -0.02;

        const fade =
          edgeFade(Math.min(1, Math.max(0, pt.x))) *
          edgeFade(Math.min(1, Math.max(0, pt.y)));
        const twinkle = 0.72 + 0.28 * Math.sin(sec * pt.twinkleSpeed + pt.twinklePhase);
        const alpha = pt.baseAlpha * twinkle * fade;
        if (alpha <= 0.01) continue;

        const px = pt.x * w;
        const py = pt.y * h;
        const r = pt.size * 0.5 * dpr;

        ctx.fillStyle = pt.isCyan
          ? `rgba(56, 189, 248, ${alpha.toFixed(3)})`
          : `rgba(248, 250, 252, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    tick(performance.now());
    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [brandInView, isMobileCta, reducedMotion]);

  const animState = brandInView && !reducedMotion ? 'running' : 'paused';

  return (
    <div ref={brandRegionRef} className="w-full">
      {/* Clean Dark Navy Final CTA: anti-flicker GPU perspective grid + dense ambient particles */}
      <section
        ref={ctaSectionRef}
        data-ease-in={EASE_IN}
        data-ease-out={EASE_OUT}
        className="relative w-full bg-[#07111c] text-white py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
      >
        <div
          aria-hidden="true"
          style={{
            maskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 28%, black 60%, black 85%, transparent 100%)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.45) 28%, black 60%, black 85%, transparent 100%)',
          }}
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        >
          {/* GPU-only 3D perspective grid (no background-position animation, no static hairline moiré) */}
          <div
            style={{
              perspective: '480px',
              maskImage:
                'radial-gradient(ellipse 96% 94% at 50% 62%, black 50%, rgba(0,0,0,0.45) 82%, transparent 100%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 96% 94% at 50% 62%, black 50%, rgba(0,0,0,0.45) 82%, transparent 100%)',
            }}
            className="absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div
              style={{
                transform: 'rotateX(60deg) translate3d(0, -8%, 0)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
              className="w-[210%] h-[240%] origin-center"
            >
              <div
                style={{
                  animationPlayState: animState,
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  backgroundImage:
                    'linear-gradient(to right, rgba(56, 189, 248, 0.14) 0px, rgba(56, 189, 248, 0.14) 1.35px, transparent 1.85px), linear-gradient(to bottom, rgba(56, 189, 248, 0.14) 0px, rgba(56, 189, 248, 0.14) 1.35px, transparent 1.85px)',
                  backgroundSize: '64px 64px',
                }}
                className="editorial-anim-grid-glide w-full h-[calc(100%+64px)] -mt-[64px] will-change-transform"
              />
            </div>
          </div>
        </div>

        {/* Independent ambient particle canvas (118 desktop / 68 mobile) layered above 3D grid & outside CSS mask */}
        <canvas
          ref={particleCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] w-full h-full"
        />

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2
            aria-label="MARI MULAI!"
            className="font-cta-montserrat uppercase font-extrabold leading-[0.95] tracking-[-0.02em] text-[clamp(3.6rem,13vw,8.25rem)] select-none flex flex-col items-center gap-1 sm:gap-2"
          >
            <span aria-hidden="true" className="block">
              <span className="inline-flex justify-center">
                {CTA_LINE_1.map((ch, i) => (
                  <span
                    key={`1-${i}`}
                    className="inline-flex justify-center py-[0.04em] px-[0.015em]"
                  >
                    <span className="relative inline-grid place-items-center">
                      <span aria-hidden="true" className="invisible select-none">
                        {ch}
                      </span>
                      <span
                        ref={(el) => {
                          letterElsRef.current[i] = el;
                        }}
                        className="absolute inset-0 flex items-center justify-center text-white will-change-[transform,opacity,filter]"
                      >
                        {ch}
                      </span>
                    </span>
                  </span>
                ))}
              </span>
            </span>
            <span aria-hidden="true" className="block">
              <span className="inline-flex justify-center">
                {CTA_LINE_2.map((ch, i) => (
                  <span
                    key={`2-${i}`}
                    className="inline-flex justify-center py-[0.04em] px-[0.015em]"
                  >
                    <span className="relative inline-grid place-items-center">
                      <span aria-hidden="true" className="invisible select-none">
                        {ch}
                      </span>
                      <span
                        ref={(el) => {
                          letterElsRef.current[CTA_LINE_1.length + i] = el;
                        }}
                        className="absolute inset-0 flex items-center justify-center text-[#38bdf8] will-change-[transform,opacity,filter]"
                      >
                        {ch}
                      </span>
                    </span>
                  </span>
                ))}
              </span>
            </span>
          </h2>

          <div
            className={`pt-2 inline-flex relative items-center justify-center ${
              ctaRevealed ? 'editorial-anim-cta-btn-enter' : 'opacity-0'
            }`}
          >
            <span
              aria-hidden="true"
              style={{ animationPlayState: animState }}
              className="editorial-anim-cta-btn-halo pointer-events-none absolute -inset-1.5 rounded-full border border-sky-400/50 will-change-transform"
            />
            <button
              type="button"
              onClick={onOpenDashboard}
              className="relative overflow-hidden rounded-full bg-sky-400 hover:bg-sky-300 text-[#07111c] px-8 sm:px-10 py-4 text-sm sm:text-base font-semibold inline-flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300"
            >
              {ctaRevealed && (
                <span
                  aria-hidden="true"
                  className="editorial-anim-cta-shimmer-once pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                />
              )}
              <span className="relative z-10">Ke Dashboard Anda</span>
              <ArrowRight className="relative z-10 w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* Dark Navy Footer synced to the same master loop */}
      <footer
        data-editorial-footer="true"
        className="w-full overflow-hidden bg-[#07111c] text-white border-t border-sky-400/10 pt-16 sm:pt-20 pb-12 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-7">
          <div className="space-y-3">
            <div
              ref={wordmarkElRef}
              className="inline-flex items-baseline justify-center gap-2.5 whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none will-change-[transform,opacity,filter]"
            >
              <span className="text-white inline-block">Philia</span>
              <span className="relative inline-block">
                <span className="text-[#38bdf8] inline-block">Tracker</span>
                <span
                  ref={trackerSheenRef}
                  aria-hidden="true"
                  style={{ opacity: 0 }}
                  className="editorial-tracker-sheen-overlay pointer-events-none select-none absolute inset-0"
                >
                  Tracker
                </span>
              </span>
            </div>
            <p
              ref={taglineElRef}
              className="text-slate-400 text-sm sm:text-base font-medium will-change-[transform,opacity,filter]"
            >
              ruang immersion bahasa Jepang — konsisten tiap hari
            </p>
          </div>

          <nav
            aria-label="Navigasi footer"
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 pt-3 text-xs sm:text-sm font-medium text-slate-400"
          >
            <a href="#tur-3d" className="hover:text-sky-300 transition-colors">
              Tur 3D
            </a>
            <a href="#fitur" className="hover:text-sky-300 transition-colors">
              Fitur
            </a>
            <a href="#preview" className="hover:text-sky-300 transition-colors">
              Preview
            </a>
            <a href="#kalkulator" className="hover:text-sky-300 transition-colors">
              Kalkulator JLPT
            </a>
            <a href="#komunitas" className="hover:text-sky-300 transition-colors">
              Komunitas
            </a>
            <Link to="/login" className="hover:text-sky-300 transition-colors">
              Masuk / Daftar
            </Link>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="hover:text-sky-300 transition-colors cursor-pointer"
            >
              Dashboard
            </button>
          </nav>

          <p className="text-[11px] font-medium text-slate-500 pt-2">
            philiatracker.my.id
          </p>
        </div>
      </footer>
    </div>
  );
}
