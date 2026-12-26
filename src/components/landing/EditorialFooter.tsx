import { useEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { initMariMulaiMotion } from './mariMulaiMotion';
import './mariMulaiMotion.css';

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  const motionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    return initMariMulaiMotion(motionRef.current);
  }, []);

  return (
    <div className="w-full">
      {/* Kinetic Motion Graphic Final CTA (adapted from motion-tenang-source.zip, calm theme palette) */}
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

      {/* Dark Navy Footer */}
      <footer
        data-editorial-footer="true"
        className="w-full overflow-hidden bg-[#07111c] text-white border-t border-sky-400/10 pt-16 sm:pt-20 pb-12 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-7">
          <div className="space-y-3">
            <div className="inline-flex items-baseline justify-center gap-2.5 whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none">
              <span className="text-white inline-block">Philia</span>
              <span className="text-[#38bdf8] inline-block">Tracker</span>
            </div>
            <p className="text-slate-400 text-sm sm:text-base font-medium">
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
