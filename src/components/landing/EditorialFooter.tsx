import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const CTA_TIMING = {
  inMs: 620,
  holdMs: 2400,
  outMs: 280,
  pauseMs: 260,
  scrambleTickMs: 36,
  particleCount: 72,
} as const;

const CTA_TOTAL_MS =
  CTA_TIMING.inMs + CTA_TIMING.holdMs + CTA_TIMING.outMs + CTA_TIMING.pauseMs;
const CTA_LINE_1 = ['M', 'A', 'R', 'I'] as const;
const CTA_LINE_2 = ['M', 'U', 'L', 'A', 'I'] as const;
const CTA_CHARS = [...CTA_LINE_1, ...CTA_LINE_2] as const;
// Strictly A-Z uppercase (no digits 0-9, no kana) to avoid numbers or fallback glitches
const CTA_SCRAMBLE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CTA_LETTER_STAGGER = [0, 38, 76, 114, 152, 190, 228, 266, 304] as const;
const CTA_LETTER_DIR_X = [-18, -6, 6, 18, -22, -11, 0, 11, 22] as const;
const CTA_LETTER_SPAN_MS = CTA_TIMING.inMs - 304;

interface CtaParticle {
  baseX: number; // normalized 0..1 across full section width
  baseY: number; // normalized 0..1 across full section height
  driftPhase: number;
  driftSpeed: number;
  size: number;
  isStreak: boolean;
  baseLen: number;
  baseAlpha: number;
  isCyan: boolean;
  outBoost: number;
}

function createCtaParticles(count: number): CtaParticle[] {
  // Stratified 9x8 grid so all 72 particles cover the full section evenly without bare corners
  const cols = 9;
  const rows = Math.max(1, Math.ceil(count / cols));
  const list: CtaParticle[] = [];

  for (let i = 0; i < count; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const s1 = ((i * 73 + 17) % 97) / 97;
    const s2 = ((i * 41 + 29) % 89) / 89;
    const s3 = ((i * 59 + 11) % 83) / 83;

    const jitterX = (s1 - 0.5) * 0.72;
    const jitterY = (s2 - 0.5) * 0.72;
    const baseX = Math.min(0.98, Math.max(0.02, (col + 0.5 + jitterX) / cols));
    const baseY = Math.min(0.97, Math.max(0.03, (row + 0.5 + jitterY) / rows));

    list.push({
      baseX,
      baseY,
      driftPhase: s2 * Math.PI * 2,
      driftSpeed: 0.65 + s1 * 0.95,
      size: 1 + (i % 3),
      isStreak: i % 3 === 0,
      baseLen: 6 + (i % 4) * 2.5,
      baseAlpha: 0.24 + s3 * 0.44,
      isCyan: i % 4 !== 0,
      outBoost: 0.7 + s1 * 0.9,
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
  const line1Ref = useRef<HTMLSpanElement>(null);
  const line2Ref = useRef<HTMLSpanElement>(null);
  const letterElsRef = useRef<Array<HTMLSpanElement | null>>([]);

  const [ctaInView, setCtaInView] = useState(false);
  const [ctaRevealed, setCtaRevealed] = useState(false);
  const [footerInView, setFooterInView] = useState(false);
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
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(section);
    return () => ro.disconnect();
  }, []);

  // Unified rAF loop: per-letter scale-in (0.35->1) + hold + A-Z scramble-out + pause + 72 particles
  useEffect(() => {
    const line1 = line1Ref.current;
    const line2 = line2Ref.current;
    const canvas = particleCanvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;

    const clearParticles = () => {
      if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    const resetText = () => {
      if (line1) {
        line1.style.transform = 'scale3d(1, 1, 1) translate3d(0, 0, 0)';
        line1.style.opacity = '1';
      }
      if (line2) {
        line2.style.transform = 'scale3d(1, 1, 1) translate3d(0, 0, 0)';
        line2.style.opacity = '1';
      }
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
      clearParticles();
      return;
    }

    const particles = createCtaParticles(CTA_TIMING.particleCount);
    const holdEnd = CTA_TIMING.inMs + CTA_TIMING.holdMs;
    const outEnd = holdEnd + CTA_TIMING.outMs;
    const startTime = performance.now();
    let rafId = 0;
    let holdApplied = false;
    let pauseApplied = false;
    let lastScrambleAt = 0;

    const drawParticles = (
      elapsed: number,
      phase: 'in' | 'hold' | 'out' | 'pause',
      progress: number
    ) => {
      if (!canvas || !ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const cx = w * 0.5;
      const cy = h * 0.48;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const sec = elapsed * 0.001;

      ctx.clearRect(0, 0, w, h);

      for (let i = 0; i < particles.length; i += 1) {
        const pt = particles[i];
        let x = pt.baseX * w;
        let y = pt.baseY * h;
        const dx = x - cx;
        const dy = y - cy;
        let alpha = pt.baseAlpha;
        let streakScale = 1;

        if (phase === 'in') {
          const e = easeInGraph(progress);
          // Subtle inward pull toward text center as letters pop in
          x = cx + dx * (1.18 - 0.18 * e);
          y = cy + dy * (1.14 - 0.14 * e) + (1 - e) * 14 * dpr;
          alpha *= 0.25 + 0.75 * e;
          streakScale = 1 + (1 - e) * 0.65;
        } else if (phase === 'hold') {
          x += Math.sin(sec * pt.driftSpeed + pt.driftPhase) * 11 * dpr;
          y += Math.cos(sec * pt.driftSpeed * 0.85 + pt.driftPhase) * 8 * dpr;
          alpha *= 0.76 + 0.24 * Math.sin(sec * 2.0 + pt.driftPhase);
        } else if (phase === 'out') {
          const e = easeOutGraph(progress);
          const spread = 1 + e * pt.outBoost * 0.55;
          x = cx + dx * spread + (dx >= 0 ? 1 : -1) * e * 34 * dpr * pt.outBoost;
          y = cy + dy * spread - e * 26 * dpr * pt.outBoost;
          alpha *= Math.max(0, 1 - e * 1.05);
          streakScale = 1 + e * 2.6;
        } else {
          // Quiet ambient reset during pauseMs
          alpha *= 0.18 * (1 - progress);
        }

        if (alpha <= 0.01) continue;

        ctx.fillStyle = pt.isCyan
          ? `rgba(56, 189, 248, ${alpha.toFixed(3)})`
          : `rgba(255, 255, 255, ${(alpha * 0.72).toFixed(3)})`;

        if (pt.isStreak) {
          const len = pt.baseLen * dpr * streakScale;
          const thickness = Math.max(1, pt.size * 0.52 * dpr);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(phase === 'out' ? Math.atan2(dy - 20, dx) : 0);
          ctx.fillRect(-len * 0.5, -thickness * 0.5, len, thickness);
          ctx.restore();
        } else {
          const r = pt.size * 0.62 * dpr;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      const elapsed = (now - startTime) % CTA_TOTAL_MS;

      if (elapsed < CTA_TIMING.inMs) {
        holdApplied = false;
        pauseApplied = false;
        if (line1) {
          line1.style.transform = 'scale3d(1, 1, 1) translate3d(0, 0, 0)';
          line1.style.opacity = '1';
        }
        if (line2) {
          line2.style.transform = 'scale3d(1, 1, 1) translate3d(0, 0, 0)';
          line2.style.opacity = '1';
        }
        for (let i = 0; i < CTA_CHARS.length; i += 1) {
          const span = letterElsRef.current[i];
          if (!span) continue;
          if (span.textContent !== CTA_CHARS[i]) span.textContent = CTA_CHARS[i];
          const localT = Math.min(
            Math.max((elapsed - CTA_LETTER_STAGGER[i]) / CTA_LETTER_SPAN_MS, 0),
            1
          );
          const e = easeInGraph(localT);
          const sc = 0.35 + 0.65 * e;
          const tx = CTA_LETTER_DIR_X[i] * (1 - e);
          const ty = 18 * (1 - e);
          span.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
          span.style.opacity = String(Math.min(1, localT * 1.55));
        }
        drawParticles(elapsed, 'in', elapsed / CTA_TIMING.inMs);
      } else if (elapsed < holdEnd) {
        if (!holdApplied) {
          resetText();
          holdApplied = true;
        }
        drawParticles(elapsed, 'hold', (elapsed - CTA_TIMING.inMs) / CTA_TIMING.holdMs);
      } else if (elapsed < outEnd) {
        holdApplied = false;
        const p = Math.min((elapsed - holdEnd) / CTA_TIMING.outMs, 1);
        const e = easeOutGraph(p);

        if (now - lastScrambleAt >= CTA_TIMING.scrambleTickMs) {
          lastScrambleAt = now;
          for (let i = 0; i < CTA_CHARS.length; i += 1) {
            const span = letterElsRef.current[i];
            if (!span) continue;
            const gIdx = Math.floor(Math.random() * CTA_SCRAMBLE_CHARS.length);
            span.textContent = CTA_SCRAMBLE_CHARS[gIdx];
          }
        }

        const sx = (1 + 0.24 * e).toFixed(4);
        const sy = (1 + 0.12 * e).toFixed(4);
        const ty = (-8 * e).toFixed(2);
        const op = String(Math.max(0, 1 - e));
        if (line1) {
          line1.style.transform = `scale3d(${sx}, ${sy}, 1) translate3d(0, ${ty}%, 0)`;
          line1.style.opacity = op;
        }
        if (line2) {
          line2.style.transform = `scale3d(${sx}, ${sy}, 1) translate3d(0, ${ty}%, 0)`;
          line2.style.opacity = op;
        }
        drawParticles(elapsed, 'out', p);
      } else {
        if (!pauseApplied) {
          pauseApplied = true;
          if (line1) line1.style.opacity = '0';
          if (line2) line2.style.opacity = '0';
          for (let i = 0; i < CTA_CHARS.length; i += 1) {
            const span = letterElsRef.current[i];
            if (!span) continue;
            span.textContent = CTA_CHARS[i];
            span.style.transform = `translate3d(${CTA_LETTER_DIR_X[i]}px, 18px, 0) scale(0.35)`;
            span.style.opacity = '0';
          }
        }
        drawParticles(elapsed, 'pause', (elapsed - outEnd) / CTA_TIMING.pauseMs);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      resetText();
      clearParticles();
    };
  }, [ctaInView, reducedMotion]);

  const animState = ctaInView ? 'running' : 'paused';
  const footerAnimState = footerInView ? 'running' : 'paused';

  return (
    <>
      {/* Dark Navy Final CTA with full-section perspective grid & 72 reactive particles */}
      <section
        ref={ctaSectionRef}
        className="relative w-full bg-[#07111c] text-white py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
      >
        {/* Full-section subtle horizontal + radial hairlines so no edges feel bare */}
        <div
          aria-hidden="true"
          style={{
            backgroundImage:
              'linear-gradient(to bottom, rgba(56, 189, 248, 0.06) 1px, transparent 1px), radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.08) 0%, transparent 72%)',
            backgroundSize: '100% 64px, 100% 100%',
          }}
          className="pointer-events-none absolute inset-0"
        />

        {/* Wide soft-masked 3D perspective grid + subtle scanline (covers full section) */}
        <div
          aria-hidden="true"
          style={{
            maskImage:
              'radial-gradient(ellipse 98% 96% at 50% 50%, black 52%, rgba(0,0,0,0.42) 82%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 98% 96% at 50% 50%, black 52%, rgba(0,0,0,0.42) 82%, transparent 100%)',
          }}
          className="pointer-events-none absolute inset-0 overflow-hidden"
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

        {/* Full-section 72-particle canvas synced to MARI MULAI speed graph */}
        <canvas
          ref={particleCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full"
        />

        {/* Ambient pulse glow behind MULAI (synced with 3.56s loop) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div
            style={{ animationPlayState: animState }}
            className="editorial-anim-cta-glow w-[380px] sm:w-[600px] h-[230px] sm:h-[310px] translate-y-4 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22)_0%,rgba(14,165,233,0.09)_48%,transparent_74%)] will-change-[transform,opacity]"
          />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2
            aria-label="MARI MULAI"
            className="font-cta-montserrat uppercase leading-[1.02] tracking-[0.04em] text-[clamp(3.15rem,11.5vw,6.85rem)] select-none flex flex-col items-center gap-1.5 sm:gap-2"
          >
            <span aria-hidden="true" className="block">
              <span
                ref={line1Ref}
                className="inline-flex justify-center gap-[0.04em] will-change-[transform,opacity]"
              >
                {CTA_LINE_1.map((ch, i) => (
                  <span
                    key={`1-${i}`}
                    className="inline-flex justify-center py-[0.04em]"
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
              <span
                ref={line2Ref}
                className="inline-flex justify-center gap-[0.04em] will-change-[transform,opacity]"
              >
                {CTA_LINE_2.map((ch, i) => (
                  <span
                    key={`2-${i}`}
                    className="inline-flex justify-center py-[0.04em]"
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
          <div className="space-y-3">
            <div className="inline-flex items-baseline justify-center gap-2.5 whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none">
              <span
                style={{ animationDelay: '0ms', animationPlayState: footerAnimState }}
                className="editorial-anim-footer-philia inline-block text-white will-change-[transform,opacity]"
              >
                Philia
              </span>
              <span
                style={{ animationDelay: '200ms', animationPlayState: footerAnimState }}
                className="editorial-anim-footer-tracker relative inline-block text-sky-400 will-change-[clip-path,opacity]"
              >
                <span>Tracker</span>
                <span
                  aria-hidden="true"
                  style={{ animationPlayState: footerAnimState }}
                  className="editorial-anim-tracker-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent mix-blend-overlay will-change-transform"
                />
              </span>
            </div>
            <p
              style={{ animationPlayState: footerAnimState }}
              className="editorial-anim-footer-tagline text-sm sm:text-base font-medium text-slate-400 will-change-[transform,opacity]"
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
