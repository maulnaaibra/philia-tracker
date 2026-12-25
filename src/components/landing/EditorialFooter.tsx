import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EditorialFooterProps {
  onOpenDashboard: () => void;
}

export function EditorialFooter({ onOpenDashboard }: EditorialFooterProps) {
  return (
    <>
      {/* Dark Navy Final CTA */}
      <section className="relative w-full bg-[#0b1623] border-t border-sky-400/15 text-white py-20 sm:py-28 px-5 sm:px-8 overflow-x-clip">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(56,189,248,0.12),transparent_65%)]"
        />
        <div className="relative z-10 max-w-5xl mx-auto text-center space-y-8 sm:space-y-10">
          <h2 className="font-display uppercase leading-[0.9] text-[clamp(4rem,14vw,9.5rem)] select-none">
            <span className="block text-white">MARI</span>
            <span className="block text-sky-400">MULAI.</span>
          </h2>

          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="rounded-full bg-sky-500 hover:bg-sky-400 text-[#06131f] px-8 sm:px-10 py-4 text-sm sm:text-base font-bold inline-flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-300"
            >
              <span>Ke Dashboard Anda</span>
              <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* Dark Navy Footer */}
      <footer
        data-editorial-footer="true"
        className="w-full bg-[#07111c] text-white border-t border-sky-400/15 pt-16 sm:pt-20 pb-12 px-5 sm:px-8"
      >
        <div className="max-w-7xl mx-auto text-center space-y-7">
          <div className="space-y-3">
            <div className="whitespace-nowrap font-extrabold tracking-tight leading-none text-[clamp(2.2rem,8.5vw,5.25rem)] select-none">
              <span className="text-white">Philia</span>{' '}
              <span className="text-sky-400">Tracker</span>
            </div>
            <p className="text-sm sm:text-base font-medium text-slate-400">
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
