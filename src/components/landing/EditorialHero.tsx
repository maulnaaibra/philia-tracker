import { ArrowRight, LogIn } from 'lucide-react';

interface EditorialHeroProps {
  subtitle: string;
  isCloudLoggedIn: boolean;
  onOpenDashboard: () => void;
  onOpenAuth: () => void;
}

export function EditorialHero({
  subtitle,
  isCloudLoggedIn,
  onOpenDashboard,
  onOpenAuth,
}: EditorialHeroProps) {
  return (
    <section className="editorial-cream relative w-full bg-[#f4f1ea] text-[#0e0f12] overflow-x-clip">
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 lg:pt-16 pb-16 sm:pb-20 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
        {/* Kiri: Display Headline Besar */}
        <div className="lg:col-span-7 min-w-0 space-y-6 sm:space-y-7">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0e0f12] text-[#f4f1ea] text-[11px] font-semibold tracking-wider uppercase">
            <span className="w-2 h-2 rounded-full bg-[#c8ff2e]" aria-hidden="true" />
            <span>Platform Immersion Bahasa Jepang · JLPT N5–N1</span>
          </div>

          <h1 className="font-display uppercase leading-[0.94] tracking-[0.005em] text-[clamp(3.3rem,10.5vw,7.4rem)] text-[#0e0f12]">
            <span className="block">CATAT</span>
            <span className="block text-[#ff4d1a]">IMMERSION</span>
            <span className="block">LEBIH KONSISTEN.</span>
          </h1>

          <p className="text-[15px] sm:text-lg font-medium leading-relaxed text-[#0e0f12]/75 max-w-[46ch]">
            {subtitle}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="rounded-full bg-[#2b44ff] hover:bg-[#2036d9] text-[#f4f1ea] px-7 py-3.5 text-sm sm:text-[15px] font-bold inline-flex items-center gap-2 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0e0f12]"
            >
              <span>Mulai Tracking</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-full border border-[#0e0f12]/25 hover:border-[#0e0f12] bg-transparent hover:bg-[#0e0f12]/5 text-[#0e0f12] px-6 py-3.5 text-sm sm:text-[15px] font-semibold inline-flex items-center gap-2 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2b44ff]"
            >
              <LogIn className="w-4 h-4" />
              <span>{isCloudLoggedIn ? 'Akun & Ganti Login' : 'Masuk / Daftar'}</span>
            </button>
          </div>
        </div>

        {/* Kanan: Organic Orbit Stage */}
        <div className="lg:col-span-5 min-w-0">
          <div className="relative rounded-3xl bg-[#0e0f12] overflow-hidden min-h-[340px] sm:min-h-[420px] lg:min-h-[470px] flex items-center justify-center p-6 shadow-[0_24px_60px_-24px_rgba(14,15,18,0.45)]">
            {/* Organic gradient blob + 3 tilted orbital rings */}
            <svg
              aria-hidden="true"
              viewBox="0 0 420 420"
              className="w-full h-full max-w-[380px] max-h-[380px]"
            >
              <defs>
                <radialGradient id="philia-hero-blob" cx="35%" cy="30%" r="75%">
                  <stop offset="0%" stopColor="#ffd2a8" />
                  <stop offset="48%" stopColor="#ff4d1a" />
                  <stop offset="100%" stopColor="#2b44ff" />
                </radialGradient>
              </defs>
              <path
                d="M210,72 C288,68 345,128 342,208 C338,284 282,348 206,344 C132,340 72,276 76,204 C80,126 136,76 210,72 Z"
                fill="url(#philia-hero-blob)"
              />
              <g className="editorial-anim-spin" style={{ transformOrigin: '210px 210px', animationDuration: '20s' }}>
                <ellipse cx="210" cy="210" rx="176" ry="62" fill="none" stroke="#f4f1ea" strokeOpacity="0.45" strokeWidth="1.5" transform="rotate(-18 210 210)" />
                <circle cx="386" cy="210" r="8" fill="#c8ff2e" transform="rotate(-18 210 210)" />
              </g>
              <g className="editorial-anim-spin-rev" style={{ transformOrigin: '210px 210px', animationDuration: '26s' }}>
                <ellipse cx="210" cy="210" rx="168" ry="52" fill="none" stroke="#f4f1ea" strokeOpacity="0.35" strokeWidth="1.5" transform="rotate(34 210 210)" />
                <circle cx="42" cy="210" r="7" fill="#ff4d1a" transform="rotate(34 210 210)" />
              </g>
              <g className="editorial-anim-spin" style={{ transformOrigin: '210px 210px', animationDuration: '32s' }}>
                <ellipse cx="210" cy="210" rx="150" ry="44" fill="none" stroke="#c8ff2e" strokeOpacity="0.4" strokeWidth="1.2" transform="rotate(78 210 210)" />
                <circle cx="360" cy="210" r="6" fill="#f4f1ea" transform="rotate(78 210 210)" />
              </g>
            </svg>

            {/* 3 Floating Pill Badges */}
            <div
              className="editorial-anim-float absolute top-6 left-5 sm:top-8 sm:left-7 rounded-full bg-[#f4f1ea] text-[#0e0f12] px-4 py-2 text-xs sm:text-[13px] font-bold shadow-lg"
              style={{ animationDelay: '0s' }}
            >
              ✦ Reading &amp; Novel
            </div>

            <div
              className="editorial-anim-float absolute top-1/2 right-4 sm:right-6 -translate-y-1/2 rounded-full bg-[#c8ff2e] text-[#0e0f12] px-4 py-2 text-xs sm:text-[13px] font-bold shadow-lg"
              style={{ animationDelay: '1.1s' }}
            >
              ◎ Listening &amp; Anime
            </div>

            <div
              className="editorial-anim-float absolute bottom-6 left-6 sm:bottom-8 sm:left-8 rounded-full bg-[#16181f] border border-[#f4f1ea]/25 text-[#f4f1ea] px-4 py-2 text-xs sm:text-[13px] font-bold shadow-lg"
              style={{ animationDelay: '2.1s' }}
            >
              ▲ Anki SRS &amp; Kanji
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
