import { useEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { initMariMulaiMotion } from './mariMulaiMotion';
import './mariMulaiMotion.css';

const FOOTER_WORD_1 = [...'Philia'];
const FOOTER_WORD_2 = [...'Tracker'];

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const motionRef = useRef<HTMLElement>(null);
  const wordmarkRef = useRef<HTMLDivElement>(null);
  const taglineRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    return initMariMulaiMotion(motionRef.current, regionRef.current, {
      wordmark: wordmarkRef.current,
      tagline: taglineRef.current,
    });
  }, []);

  return (
    <div ref={regionRef} className="w-full">
      {/* Kinetic Motion Graphic Final CTA (starts immediately on MARI, synced with Footer loop) */}
      <section
        ref={motionRef}
        aria-label="Mari Mulai Gratis"
        className="mm"
      >
        <canvas
          className="mm-canvas"
          role="img"
          aria-label="Mari mulai gratis!"
        />
        <button
          type="button"
          onClick={onOpenDashboard}
          className="mm-cta"
        >
          <span>Ke Dashboard Anda</span>
          <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
        </button>
      </section>

      {/* Dark Navy Footer synced to the same master loop (per-character stagger, GPU transform+opacity) */}
      <footer
        data-editorial-footer="true"
        className="w-full overflow-x-clip bg-[#07111c] text-white border-t border-sky-400/10 pt-16 sm:pt-20 pb-12 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-7">
          <div className="space-y-3">
            <div
              ref={wordmarkRef}
              aria-label="Philia Tracker"
              className="inline-flex items-baseline justify-center gap-2.5 sm:gap-3.5 whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none py-3 overflow-visible"
            >
              <span aria-hidden="true" className="inline-flex text-white">
                {FOOTER_WORD_1.map((ch, idx) => (
                  <span
                    key={`p-${idx}`}
                    className="mm-footer-char inline-block"
                  >
                    {ch}
                  </span>
                ))}
              </span>
              <span aria-hidden="true" className="inline-flex text-[#38bdf8]">
                {FOOTER_WORD_2.map((ch, idx) => (
                  <span
                    key={`t-${idx}`}
                    className="mm-footer-char inline-block"
                  >
                    {ch}
                  </span>
                ))}
              </span>
            </div>
            <p
              ref={taglineRef}
              className="mm-footer-tagline text-slate-400 text-sm sm:text-base font-medium"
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
