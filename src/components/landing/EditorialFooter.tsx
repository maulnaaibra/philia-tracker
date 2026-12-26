import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const CTA_TIMING = {
  inMs: 600,
  letterStaggerMs: 45,
  holdMs: 2200,
  outMs: 300,
  pauseMs: 220,
  scrambleTickMs: 36,
  desktopParticles: 108,
  mobileParticles: 64,
} as const;

type WordmarkPhase = 'in' | 'shimmer' | 'out' | 'reset';

const WORDMARK_TIMING = {
  inAndSolidHoldMs: 1150, // 0..600ms entrance + 550ms pure solid #38bdf8 hold
  shimmerHoldMs: 1450,    // 750ms shimmer sweep + 700ms back in solid #38bdf8
  outMs: 520,             // smooth exit
  resetMs: 260,           // brief clean reset before repeat
} as const;

const CTA_TOTAL_MS =
  CTA_TIMING.inMs + CTA_TIMING.holdMs + CTA_TIMING.outMs + CTA_TIMING.pauseMs;
const CTA_LINE_1 = ['M', 'A', 'R', 'I'] as const;
const CTA_LINE_2 = ['M', 'U', 'L', 'A', 'I'] as const;
const CTA_CHARS = [...CTA_LINE_1, ...CTA_LINE_2] as const;
// Strictly A-Z uppercase (no digits 0-9, no kana) to avoid numbers or fallback glitches
const CTA_SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CTA_LETTER_SPAN_MS =
  CTA_TIMING.inMs - (CTA_CHARS.length - 1) * CTA_TIMING.letterStaggerMs;
const CTA_OUT_STAGGER_MS = 10;
const CTA_OUT_SPAN_MS =
  CTA_TIMING.outMs - (CTA_CHARS.length - 1) * CTA_OUT_STAGGER_MS;

interface CtaParticle {
  x: number; // continuous normalized 0..1 position
  y: number; // continuous normalized 0..1 position
  vx: number; // normalized velocity/sec
  vy: number;
  twinklePhase: number;
  twinkleSpeed: number;
  wanderFreq: number;
  wanderAmp: number;
  size: number; // diameter in CSS px (1..2.5px)
  baseAlpha: number;
  isCyan: boolean;
}

function createCtaParticles(count: number): CtaParticle[] {
  // Uniform stratified initial spread across the full section with seamless edge wrap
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
    const speed = 0.008 + s2 * 0.016;

    list.push({
      x: Math.min(0.98, Math.max(0.02, (col + 0.5 + (s1 - 0.5) * 0.72) / cols)),
      y: Math.min(0.97, Math.max(0.03, (row + 0.5 + (s2 - 0.5) * 0.72) / rows)),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed * 0.75 - 0.004,
      twinklePhase: s2 * Math.PI * 2,
      twinkleSpeed: 0.9 + s3 * 1.4,
      wanderFreq: 0.45 + s1 * 0.75,
      wanderAmp: 0.002 + s3 * 0.004,
      size: 1 + s3 * 1.5,
      baseAlpha: 0.24 + s2 * 0.46,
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

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const ctaSectionRef = useRef<HTMLElement>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const letterElsRef = useRef<Array<HTMLSpanElement | null>>([]);

  const [ctaInView, setCtaInView] = useState(false);
  const [ctaRevealed, setCtaRevealed] = useState(false);
  const [isMobileCta, setIsMobileCta] = useState(false);
  const [footerInView, setFooterInView] = useState(false);
  const [wordmarkPhase, setWordmarkPhase] = useState<WordmarkPhase>('in');
  const [wordmarkCycle, setWordmarkCycle] = useState(0);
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

  useEffect(() => {
    const el = ctaSectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        setCtaInView(visible);
        if (visible) setCtaRevealed(true);
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = footerRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setFooterInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Continuous Footer Wordmark loop: In (solid blue) -> Shimmer sweep -> Out -> Reset -> Repeat
  useEffect(() => {
    if (!footerInView || reducedMotion) return;

    const t1 = window.setTimeout(() => {
      setWordmarkPhase('shimmer');
    }, WORDMARK_TIMING.inAndSolidHoldMs);

    const t2 = window.setTimeout(() => {
      setWordmarkPhase('out');
    }, WORDMARK_TIMING.inAndSolidHoldMs + WORDMARK_TIMING.shimmerHoldMs);

    const t3 = window.setTimeout(() => {
      setWordmarkPhase('reset');
    }, WORDMARK_TIMING.inAndSolidHoldMs + WORDMARK_TIMING.shimmerHoldMs + WORDMARK_TIMING.outMs);

    const t4 = window.setTimeout(() => {
      setWordmarkPhase('in');
      setWordmarkCycle((c) => c + 1);
    }, WORDMARK_TIMING.inAndSolidHoldMs + WORDMARK_TIMING.shimmerHoldMs + WORDMARK_TIMING.outMs + WORDMARK_TIMING.resetMs);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
    };
  }, [footerInView, reducedMotion, wordmarkCycle]);

  // Keep particle canvas sized cleanly via ResizeObserver (dpr capped at 1.5)
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    const section = ctaSectionRef.current;
    if (!canvas || !section) return;

    const resize = () => {
      const rect = section.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      setIsMobileCta(rect.width < 640);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(section);
    return () => ro.disconnect();
  }, []);

  // Independent continuous ambient particle canvas (108 desktop / 64 mobile, decoupled from text loop)
  useEffect(() => {
    const canvas = particleCanvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;
    if (!canvas || !ctx) return;

    if (!ctaInView || reducedMotion) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const count = isMobileCta
      ? CTA_TIMING.mobileParticles
      : CTA_TIMING.desktopParticles;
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
      const dt = Math.min((now - prevNow) / 1000, 0.05);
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

        // Seamless edge wrap (never resets/snaps on text scramble)
        if (pt.x < -0.02) pt.x = 1.02;
        else if (pt.x > 1.02) pt.x = -0.02;
        if (pt.y < -0.02) pt.y = 1.02;
        else if (pt.y > 1.02) pt.y = -0.02;

        const fade =
          edgeFade(Math.min(1, Math.max(0, pt.x))) *
          edgeFade(Math.min(1, Math.max(0, pt.y)));
        const twinkle = 0.58 + 0.42 * Math.sin(sec * pt.twinkleSpeed + pt.twinklePhase);
        const alpha = pt.baseAlpha * twinkle * fade;
        if (alpha <= 0.01) continue;

        const px = pt.x * w;
        const py = pt.y * h;
        const r = pt.size * 0.5 * dpr;

        ctx.fillStyle = pt.isCyan
          ? `rgba(56, 189, 248, ${alpha.toFixed(3)})`
          : `rgba(255, 255, 255, ${(alpha * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [ctaInView, isMobileCta, reducedMotion]);

  // Text-only rAF loop: per-letter zoom-in (600ms) + hold (2200ms) + zoom-out & stretch A-Z scramble (300ms) + pause (220ms)
  useEffect(() => {
    const resetText = () => {
      for (let i = 0; i < CTA_CHARS.length; i += 1) {
        const span = letterElsRef.current[i];
        if (!span) continue;
        span.textContent = CTA_CHARS[i];
        span.style.transform = 'translate3d(0, 0, 0) scale(1)';
        span.style.opacity = '1';
      }
    };

    if (!ctaInView || reducedMotion) {
      resetText();
      return;
    }

    const holdEnd = CTA_TIMING.inMs + CTA_TIMING.holdMs;
    const outEnd = holdEnd + CTA_TIMING.outMs;
    const startTime = performance.now();
    let rafId = 0;
    let holdApplied = false;
    let pauseApplied = false;
    let lastScrambleAt = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTime) % CTA_TOTAL_MS;

      if (elapsed < CTA_TIMING.inMs) {
        holdApplied = false;
        pauseApplied = false;
        for (let i = 0; i < CTA_CHARS.length; i += 1) {
          const span = letterElsRef.current[i];
          if (!span) continue;
          if (span.textContent !== CTA_CHARS[i]) span.textContent = CTA_CHARS[i];
          const localT = Math.min(
            Math.max((elapsed - i * CTA_TIMING.letterStaggerMs) / CTA_LETTER_SPAN_MS, 0),
            1
          );
          const e = easeInGraph(localT);
          const overshoot = Math.sin(localT * Math.PI) * 0.06 * (1 - localT * 0.25);
          const sc = 0.25 + 0.75 * e + overshoot;
          const ty = 16 * (1 - e);
          const op = Math.min(1, localT * 2.1);
          span.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
          span.style.opacity = op.toFixed(3);
        }
      } else if (elapsed < holdEnd) {
        if (!holdApplied) {
          resetText();
          holdApplied = true;
        }
      } else if (elapsed < outEnd) {
        holdApplied = false;
        if (now - lastScrambleAt >= CTA_TIMING.scrambleTickMs) {
          lastScrambleAt = now;
          for (let i = 0; i < CTA_CHARS.length; i += 1) {
            const span = letterElsRef.current[i];
            if (!span) continue;
            const gIdx = Math.floor(Math.random() * CTA_SCRAMBLE_CHARS.length);
            span.textContent = CTA_SCRAMBLE_CHARS[gIdx];
          }
        }

        for (let i = 0; i < CTA_CHARS.length; i += 1) {
          const span = letterElsRef.current[i];
          if (!span) continue;
          const localOut = Math.min(
            Math.max((elapsed - holdEnd - i * CTA_OUT_STAGGER_MS) / CTA_OUT_SPAN_MS, 0),
            1
          );
          const e = easeOutGraph(localOut);
          const sx = 1 + 0.26 * e;
          const sy = 1 + 0.18 * e;
          const ty = -10 * e;
          const op = Math.max(0, 1 - e);
          span.style.transform = `translate3d(0, ${ty.toFixed(2)}px, 0) scale3d(${sx.toFixed(4)}, ${sy.toFixed(4)}, 1)`;
          span.style.opacity = op.toFixed(3);
        }
      } else if (!pauseApplied) {
        pauseApplied = true;
        for (let i = 0; i < CTA_CHARS.length; i += 1) {
          const span = letterElsRef.current[i];
          if (!span) continue;
          span.textContent = CTA_CHARS[i];
          span.style.transform = 'translate3d(0, 16px, 0) scale(0.25)';
          span.style.opacity = '0';
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      resetText();
    };
  }, [ctaInView, reducedMotion]);

  const animState = ctaInView ? 'running' : 'paused';
  const wordmarkLoopActive = footerInView && !reducedMotion;

  const philiaClass = !wordmarkLoopActive
    ? 'text-white opacity-100'
    : wordmarkPhase === 'in'
      ? 'editorial-wordmark-philia-in text-white'
      : wordmarkPhase === 'shimmer'
        ? 'text-white opacity-100'
        : wordmarkPhase === 'out'
          ? 'editorial-wordmark-philia-out text-white'
          : 'text-white opacity-0';

  const trackerWrapClass = !wordmarkLoopActive
    ? 'opacity-100'
    : wordmarkPhase === 'in'
      ? 'editorial-wordmark-tracker-in'
      : wordmarkPhase === 'shimmer'
        ? 'opacity-100'
        : wordmarkPhase === 'out'
          ? 'editorial-wordmark-tracker-out'
          : 'opacity-0';

  const trackerInnerClass =
    wordmarkLoopActive && wordmarkPhase === 'shimmer'
      ? 'editorial-tracker-shimmer-once inline-block'
      : 'text-sky-400 inline-block';

  const taglineClass = !wordmarkLoopActive
    ? 'text-slate-400 opacity-100'
    : wordmarkPhase === 'in'
      ? 'editorial-wordmark-tagline-in text-slate-400'
      : wordmarkPhase === 'shimmer'
        ? 'text-slate-400 opacity-100'
        : wordmarkPhase === 'out'
          ? 'editorial-wordmark-tagline-out text-slate-400'
          : 'text-slate-400 opacity-0';

  return (
    <>
      {/* Clean Dark Navy Final CTA: pure perspective grid + dense ambient particles (no green/teal glow behind text) */}
      <section
        ref={ctaSectionRef}
        className="relative w-full bg-[#07111c] text-white py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
      >
        {/* Seamless vertical edge fade wrapping grid + scanline + ambient particle canvas */}
        <div
          aria-hidden="true"
          style={{
            maskImage:
              'linear-gradient(to bottom, transparent, black 18%, black 82%, transparent)',
            WebkitMaskImage:
              'linear-gradient(to bottom, transparent, black 18%, black 82%, transparent)',
          }}
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {/* Subtle horizontal hairlines across full section */}
          <div
            style={{
              backgroundImage:
                'linear-gradient(to bottom, rgba(56, 189, 248, 0.05) 1px, transparent 1px)',
              backgroundSize: '100% 64px',
            }}
            className="absolute inset-0"
          />

          {/* Wide soft-masked 3D perspective grid + subtle scanline */}
          <div
            style={{
              maskImage:
                'radial-gradient(ellipse 98% 96% at 50% 50%, black 52%, rgba(0,0,0,0.42) 82%, transparent 100%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 98% 96% at 50% 50%, black 52%, rgba(0,0,0,0.42) 82%, transparent 100%)',
            }}
            className="absolute inset-0 overflow-hidden"
          >
            <div
              style={{ perspective: '420px' }}
              className="absolute inset-0 flex items-center justify-center"
            >
              <div
                style={{ transform: 'rotateX(62deg) translateY(-10%)' }}
                className="w-[210%] h-[240%] origin-center"
              >
                <div
                  style={{
                    animationPlayState: animState,
                    backgroundImage:
                      'linear-gradient(to right, rgba(56, 189, 248, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 189, 248, 0.16) 1px, transparent 1px)',
                    backgroundSize: '56px 56px',
                  }}
                  className="editorial-anim-grid-glide w-full h-[calc(100%+56px)] -mt-[56px] will-change-transform"
                />
              </div>
            </div>

            {/* Subtle horizontal scanline sweep */}
            <div
              style={{ animationPlayState: animState }}
              className="editorial-anim-cta-scanline absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/30 to-transparent will-change-[transform,opacity]"
            />
          </div>

          {/* Independent ambient particle canvas (108 desktop / 64 mobile) */}
          <canvas
            ref={particleCanvasRef}
            className="absolute inset-0 w-full h-full"
          />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2
            aria-label="MARI MULAI"
            className="font-cta-montserrat uppercase font-extrabold leading-[0.98] tracking-[-0.02em] text-[clamp(3.1rem,12vw,6.75rem)] select-none flex flex-col items-center gap-1 sm:gap-1.5"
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
                        className="absolute inset-0 flex items-center justify-center text-white will-change-[transform,opacity]"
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
                        className="absolute inset-0 flex items-center justify-center text-sky-400 will-change-[transform,opacity]"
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

      {/* Dark Navy Footer */}
      <footer
        ref={footerRef}
        data-editorial-footer="true"
        className="w-full bg-[#07111c] text-white border-t border-sky-400/10 pt-16 sm:pt-20 pb-12 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-7">
          <div
            key={wordmarkLoopActive ? `wm-${wordmarkCycle}` : 'wm-static'}
            className="space-y-3"
          >
            <div className="inline-flex items-baseline justify-center gap-2.5 whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none">
              <span
                className={`${philiaClass} inline-block will-change-[transform,opacity]`}
              >
                Philia
              </span>
              <span
                className={`${trackerWrapClass} inline-block will-change-[transform,clip-path,opacity]`}
              >
                <span className={trackerInnerClass}>
                  Tracker
                </span>
              </span>
            </div>
            <p
              className={`${taglineClass} text-sm sm:text-base font-medium will-change-[transform,opacity]`}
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
    </>
  );
}
