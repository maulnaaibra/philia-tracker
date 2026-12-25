import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  return (
    <>
      {/* Full-Bleed Orange CTA */}
      <section className="editorial-orange relative w-full bg-[#ff4d1a] text-[#0e0f12] py-20 sm:py-28 px-5 sm:px-8 overflow-x-clip">
        <div className="max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2 className="font-display uppercase leading-[0.88] text-[clamp(4.4rem,16vw,11.5rem)] select-none">
            <span className="block text-[#0e0f12]">MARI</span>
            <span className="block text-[#f4f1ea]">MULAI.</span>
          </h2>

          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="rounded-full bg-[#0e0f12] hover:bg-[#1c1e24] text-[#f4f1ea] px-8 sm:px-10 py-4 text-sm sm:text-base font-bold inline-flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0e0f12]"
            >
              <span>Ke Dashboard Anda</span>
              <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* Dark Footer */}
      <footer
        data-editorial-footer="true"
        className="w-full bg-[#0e0f12] text-[#f4f1ea] [color-scheme:dark] border-t border-[#f4f1ea]/10 pt-16 sm:pt-24 pb-12 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-8">
          <div className="space-y-3">
            <div className="font-display uppercase leading-[0.86] text-[clamp(4.2rem,17vw,12rem)] tracking-[0.01em] text-[#f4f1ea] select-none">
              PHILIA<span className="text-[#ff4d1a]">°</span>
            </div>
            <p className="text-sm sm:text-base font-medium text-[#f4f1ea]/65">
              ruang immersion bahasa Jepang — konsisten tiap hari
            </p>
          </div>

          <nav
            aria-label="Navigasi footer"
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 pt-4 text-xs sm:text-sm font-medium text-[#f4f1ea]/70"
          >
            <a href="#tur-3d" className="hover:text-[#f4f1ea] transition-colors">
              Tur 3D
            </a>
            <a href="#fitur" className="hover:text-[#f4f1ea] transition-colors">
              Fitur
            </a>
            <a href="#preview" className="hover:text-[#f4f1ea] transition-colors">
              Preview
            </a>
            <a href="#kalkulator" className="hover:text-[#f4f1ea] transition-colors">
              Kalkulator JLPT
            </a>
            <a href="#komunitas" className="hover:text-[#f4f1ea] transition-colors">
              Komunitas
            </a>
            <Link to="/login" className="hover:text-[#f4f1ea] transition-colors">
              Masuk / Daftar
            </Link>
            <button
              type="button"
              onClick={onOpenDashboard}
              className="hover:text-[#ff4d1a] transition-colors cursor-pointer"
            >
              Dashboard
            </button>
          </nav>

          <p className="text-[11px] font-medium text-[#f4f1ea]/40 pt-2">
            philiatracker.my.id
          </p>
        </div>
      </footer>
    </>
  );
}
