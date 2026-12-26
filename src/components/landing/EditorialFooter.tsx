import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

const CTA_LINE_1 = ['M', 'A', 'R', 'I'] as const;
const CTA_LINE_2 = ['M', 'U', 'L', 'A', 'I'] as const;
const CTA_CHARS = [...CTA_LINE_1, ...CTA_LINE_2] as const;
const SCRAMBLE_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789アイウエオ';
const LETTER_DELAYS = [0, 35, 70, 105, 140, 175, 210, 245, 280] as const;
const CYCLE_MS = 4150;
const CTA_DUST_DOTS = [
  { top: '22%', left: '16%', size: 'w-1 h-1', delay: '0s', opacity: 'bg-sky-300/45' },
  { top: '34%', right: '18%', size: 'w-1.5 h-1.5', delay: '1.1s', opacity: 'bg-sky-400/35' },
  { top: '62%', left: '12%', size: 'w-1.5 h-1.5', delay: '2.2s', opacity: 'bg-sky-400/30' },
  { top: '68%', right: '14%', size: 'w-1 h-1', delay: '0.6s', opacity: 'bg-sky-200/45' },
  { top: '26%', left: '72%', size: 'w-1 h-1', delay: '1.8s', opacity: 'bg-sky-300/40' },
  { top: '76%', left: '34%', size: 'w-1 h-1', delay: '2.8s', opacity: 'bg-sky-300/35' },
] as const;

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const ctaSectionRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const line1Ref = useRef<HTMLSpanElement>(null);
  const line2Ref = useRef<HTMLSpanElement>(null);
  const letterElsRef = useRef<Array<HTMLSpanElement | null>>([]);
  const [ctaInView, setCtaInView] = useState(false);
  const [ctaRevealed, setCtaRevealed] = useState(false);
  const [footerInView, setFooterInView] = useState(false);
  const [reducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );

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

  // Unified rAF loop: staggered enter -> crisp hold -> zero-shift scramble out -> fade/scale out
  useEffect(() => {
    const line1 = line1Ref.current;
    const line2 = line2Ref.current;

    const resetVisuals = () => {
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
        span.style.transform = 'translate3d(0, 0, 0)';
        span.style.opacity = '1';
      }
    };

    if (!ctaInView || reducedMotion) {
      resetVisuals();
      return;
    }

    const startTime = performance.now();
    let rafId = 0;
    let holdApplied = false;
    let gapApplied = false;
    let lastScrambleAt = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTime) % CYCLE_MS;

      if (elapsed < 720) {
        // Staggered per-letter enter (cubic-bezier(0.16, 1, 0.3, 1)-like ease-out)
        holdApplied = false;
        gapApplied = false;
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
          const localT = Math.min(Math.max((elapsed - LETTER_DELAYS[i]) / 420, 0), 1);
          const eased = 1 - (1 - localT) ** 4;
          const y = (1 - eased) * 115;
          span.style.transform = `translate3d(0, ${y.toFixed(2)}%, 0)`;
          span.style.opacity = String(Math.min(1, localT * 1.4));
        }
      } else if (elapsed < 3350) {
        // Crisp static hold (single DOM write on entry)
        if (!holdApplied) {
          resetVisuals();
          holdApplied = true;
        }
      } else if (elapsed < 3630) {
        // Scramble out (280ms, throttled ~42ms per glyph swap)
        holdApplied = false;
        if (now - lastScrambleAt >= 42) {
          lastScrambleAt = now;
          const p = (elapsed - 3350) / 280;
          const op = String(1 - p * 0.12);
          for (let i = 0; i < CTA_CHARS.length; i += 1) {
            const span = letterElsRef.current[i];
            if (!span) continue;
            const gIdx = Math.floor(Math.random() * SCRAMBLE_GLYPHS.length);
            span.textContent = SCRAMBLE_GLYPHS[gIdx];
            span.style.opacity = op;
          }
        }
      } else if (elapsed < 3870) {
        // Fast clean fade + stretch/scale-out (240ms)
        const p = Math.min((elapsed - 3630) / 240, 1);
        const eased = p * p * p;
        const sx = (1 + 0.14 * eased).toFixed(4);
        const sy = (1 + 0.08 * eased).toFixed(4);
        const ty = (-6 * eased).toFixed(2);
        const op = String(Math.max(0, 1 - eased));
        if (line1) {
          line1.style.transform = `scale3d(${sx}, ${sy}, 1) translate3d(0, ${ty}%, 0)`;
          line1.style.opacity = op;
        }
        if (line2) {
          line2.style.transform = `scale3d(${sx}, ${sy}, 1) translate3d(0, ${ty}%, 0)`;
          line2.style.opacity = op;
        }
      } else {
        // Brief invisible reset gap before next loop
        if (!gapApplied) {
          gapApplied = true;
          if (line1) line1.style.opacity = '0';
          if (line2) line2.style.opacity = '0';
          for (let i = 0; i < CTA_CHARS.length; i += 1) {
            const span = letterElsRef.current[i];
            if (!span) continue;
            span.textContent = CTA_CHARS[i];
            span.style.transform = 'translate3d(0, 115%, 0)';
            span.style.opacity = '0';
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      resetVisuals();
    };
  }, [ctaInView, reducedMotion]);

  const animState = ctaInView ? 'running' : 'paused';
  const footerAnimState = footerInView ? 'running' : 'paused';

  return (
    <>
      {/* Dark Navy Final CTA with 3D perspective CSS grid & looping ambience */}
      <section
        ref={ctaSectionRef}
        className="relative w-full bg-[#07111c] text-white py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
      >
        {/* Masked 3D perspective grid + subtle scanline (CSS-only, zero WebGL overhead) */}
        <div
          aria-hidden="true"
          style={{
            maskImage: 'radial-gradient(ellipse 74% 68% at 50% 52%, black 28%, transparent 80%)',
            WebkitMaskImage: 'radial-gradient(ellipse 74% 68% at 50% 52%, black 28%, transparent 80%)',
          }}
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            style={{ perspective: '420px' }}
            className="absolute inset-0 flex items-center justify-center"
          >
            <div
              style={{ transform: 'rotateX(62deg) translateY(-10%)' }}
              className="w-[170%] h-[210%] origin-center"
            >
              <div
                style={{
                  animationPlayState: animState,
                  backgroundImage:
                    'linear-gradient(to right, rgba(56, 189, 248, 0.17) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 189, 248, 0.17) 1px, transparent 1px)',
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

          {/* Subtle floating dust particles */}
          {CTA_DUST_DOTS.map((dot, idx) => (
            <span
              key={idx}
              style={{
                top: dot.top,
                left: 'left' in dot ? dot.left : undefined,
                right: 'right' in dot ? dot.right : undefined,
                animationDelay: dot.delay,
                animationPlayState: animState,
              }}
              className={`editorial-anim-float absolute rounded-full ${dot.size} ${dot.opacity} will-change-transform`}
            />
          ))}
        </div>

        {/* Ambient pulse glow behind MULAI (synced with 4.15s scramble loop) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div
            style={{ animationPlayState: animState }}
            className="editorial-anim-cta-glow w-[360px] sm:w-[560px] h-[220px] sm:h-[300px] translate-y-4 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22)_0%,rgba(14,165,233,0.09)_46%,transparent_72%)] will-change-[transform,opacity]"
          />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2
            aria-label="MARI MULAI"
            className="font-display uppercase leading-[0.98] tracking-[0.04em] text-[clamp(3.8rem,13.5vw,8.5rem)] select-none flex flex-col items-center gap-1.5 sm:gap-2"
          >
            <span aria-hidden="true" className="block">
              <span
                ref={line1Ref}
                className="inline-flex justify-center gap-[0.04em] will-change-[transform,opacity]"
              >
                {CTA_LINE_1.map((ch, i) => (
                  <span
                    key={`1-${i}`}
                    className="overflow-hidden inline-flex justify-center py-[0.04em]"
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
                    className="overflow-hidden inline-flex justify-center py-[0.04em]"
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
