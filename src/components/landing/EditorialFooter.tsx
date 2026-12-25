import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const ctaSectionRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const [ctaInView, setCtaInView] = useState(false);
  const [footerInView, setFooterInView] = useState(false);

  useEffect(() => {
    const el = ctaSectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setCtaInView(Boolean(entry?.isIntersecting));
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

  const animState = ctaInView ? 'running' : 'paused';
  const footerAnimState = footerInView ? 'running' : 'paused';

  return (
    <>
      {/* Dark Navy Final CTA with 3D perspective CSS grid & looping ambience */}
      <section
        ref={ctaSectionRef}
        className="relative w-full bg-[#07111c] text-white py-20 sm:py-28 px-5 sm:px-8 overflow-hidden"
      >
        {/* Masked 3D perspective grid (CSS-only, zero WebGL overhead) */}
        <div
          aria-hidden="true"
          style={{
            maskImage: 'radial-gradient(ellipse 68% 62% at 50% 52%, black 22%, transparent 76%)',
            WebkitMaskImage: 'radial-gradient(ellipse 68% 62% at 50% 52%, black 22%, transparent 76%)',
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
                    'linear-gradient(to right, rgba(56, 189, 248, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(56, 189, 248, 0.12) 1px, transparent 1px)',
                  backgroundSize: '56px 56px',
                }}
                className="editorial-anim-grid-glide w-full h-[calc(100%+56px)] -mt-[56px] will-change-transform"
              />
            </div>
          </div>
        </div>

        {/* Ambient pulse glow behind MULAI. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <div
            style={{ animationPlayState: animState }}
            className="editorial-anim-cta-glow w-[320px] sm:w-[460px] h-[190px] sm:h-[250px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.18)_0%,rgba(14,165,233,0.06)_48%,transparent_72%)] will-change-transform"
          />
        </div>

        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2 className="font-display uppercase leading-[0.9] text-[clamp(4rem,14vw,9.5rem)] select-none">
            <span className="block overflow-hidden py-[0.03em]">
              <span
                style={{ animationDelay: '0ms', animationPlayState: animState }}
                className="editorial-anim-cta-word block text-white will-change-transform"
              >
                MARI
              </span>
            </span>
            <span className="block overflow-hidden py-[0.03em]">
              <span
                style={{ animationDelay: '120ms', animationPlayState: animState }}
                className="editorial-anim-cta-word block text-sky-400 will-change-transform"
              >
                MULAI.
              </span>
            </span>
          </h2>

          <div className="pt-2 inline-flex relative items-center justify-center">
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
              <span
                aria-hidden="true"
                style={{ animationPlayState: animState }}
                className="editorial-anim-cta-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent"
              />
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
            <div className="whitespace-nowrap font-extrabold tracking-tight leading-[1.06] text-[clamp(2.2rem,8.5vw,5.25rem)] select-none inline-flex items-baseline justify-center gap-[0.22em]">
              <span className="inline-block overflow-hidden align-bottom py-[0.04em]">
                <span
                  style={{ animationDelay: '0ms', animationPlayState: footerAnimState }}
                  className="editorial-anim-footer-word inline-block text-white will-change-transform"
                >
                  Philia
                </span>
              </span>
              <span className="inline-block overflow-hidden align-bottom py-[0.04em]">
                <span
                  style={{ animationDelay: '130ms', animationPlayState: footerAnimState }}
                  className="editorial-anim-footer-word relative inline-block overflow-hidden text-sky-400 will-change-transform"
                >
                  <span>Tracker</span>
                  <span
                    aria-hidden="true"
                    style={{ animationPlayState: footerAnimState }}
                    className="editorial-anim-tracker-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent mix-blend-overlay will-change-transform"
                  />
                </span>
              </span>
            </div>
            <p
              style={{ animationPlayState: footerAnimState }}
              className="editorial-anim-footer-tagline text-sm sm:text-base font-medium text-slate-400 will-change-transform"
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
