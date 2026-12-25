import { ArrowRight, BookOpen, Headphones, Layers, LogIn, Sparkles } from 'lucide-react';

interface EditorialHeroProps {
  isCloudLoggedIn: boolean;
  loginLabel: string;
  onOpenDashboard: () => void;
  onOpenAuth: () => void;
}

export function EditorialHero({
  isCloudLoggedIn,
  loginLabel,
  onOpenDashboard,
  onOpenAuth,
}: EditorialHeroProps) {
  return (
    <section
      aria-label="Philia Tracker Hero"
      className="relative w-full bg-[#07111c] text-white overflow-x-clip pt-10 sm:pt-14 lg:pt-16 pb-14 sm:pb-20"
    >
      {/* Ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_40%,rgba(56,189,248,0.12),rgba(14,165,233,0.06)_45%,transparent_72%)]"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left column */}
        <div className="lg:col-span-6 space-y-5 sm:space-y-6 text-center lg:text-left">
          <div className="inline-flex items-center gap-2 whitespace-nowrap px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-sky-300 text-[11px] font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Platform Immersion · JLPT N5–N1</span>
          </div>

          <h1 className="font-display uppercase leading-[0.94] tracking-[0.01em] text-[clamp(3rem,10vw,5.4rem)]">
            <span className="block text-white">CATAT</span>
            <span className="block text-sky-400">IMMERSION</span>
            <span className="block text-white">LEBIH KONSISTEN.</span>
          </h1>

          <p className="text-sm sm:text-base lg:text-lg text-slate-300 font-medium leading-relaxed max-w-md mx-auto lg:mx-0">
            Pantau jam baca novel, sesi dengar anime &amp; podcast, ulasan Anki SRS, dan progres JLPT N5–N1 dalam satu ruang kerja ringan.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1">
            <button
              type="button"
              onClick={onOpenDashboard}
              className="w-full sm:w-auto px-6 py-3.5 rounded-full bg-sky-400 hover:bg-sky-300 text-[#07111c] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Mulai Tracking</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full sm:w-auto px-6 py-3.5 rounded-full border border-sky-400/25 text-slate-200 hover:bg-sky-500/10 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-sky-400" />
              <span>{isCloudLoggedIn ? 'Akun & Ganti Login' : loginLabel}</span>
            </button>
          </div>
        </div>

        {/* Right column: Organic orbit stage */}
        <div className="lg:col-span-6">
          <div className="relative rounded-3xl bg-[#0b1623] border border-sky-400/20 overflow-hidden min-h-[340px] sm:min-h-[380px] lg:min-h-[420px] flex items-center justify-center p-6">
            {/* Subtle background grid glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(56,189,248,0.14),rgba(30,58,138,0.08)_48%,transparent_72%)]"
            />

            {/* Outer concentric orbit ring (staged motion graphic entrance) */}
            <div className="relative flex items-center justify-center w-64 h-64 sm:w-80 sm:h-80">
              <div
                aria-hidden="true"
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-0 will-change-transform"
              >
                <div className="editorial-anim-spin absolute inset-0 rounded-full border border-sky-400/20">
                  <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.9)]" />
                  <span className="absolute -bottom-1 right-1/4 w-2 h-2 rounded-full bg-sky-400/80 shadow-[0_0_8px_rgba(56,189,248,0.75)]" />
                </div>

                <div className="editorial-anim-spin-rev absolute inset-6 sm:inset-7 rounded-full border border-sky-400/20">
                  <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
                </div>
              </div>

              {/* Central dark glass orbital sphere with Anki entrance + optical flare */}
              <div className="group relative flex items-center justify-center w-40 h-40 sm:w-52 sm:h-52 rounded-full bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.22)_0%,rgba(14,165,233,0.08)_46%,transparent_76%)] border border-sky-400/15 shadow-[inset_0_1px_0_rgba(125,211,252,0.12)]">
                {/* Pulsing radial glow behind Anki logo */}
                <div
                  aria-hidden="true"
                  className="editorial-anim-anki-glow pointer-events-none absolute inset-3 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.28)_0%,rgba(14,165,233,0.08)_55%,transparent_75%)] will-change-transform"
                />
                <div className="editorial-anim-anki-enter relative z-10 w-[60%] h-[60%] will-change-transform">
                  <div className="editorial-anim-float relative w-full h-full flex items-center justify-center">
                    <div className="relative w-full h-full overflow-hidden rounded-2xl transition-transform duration-300 ease-out group-hover:scale-105 hover:scale-105 motion-reduce:transition-none">
                      <img
                        src="https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/webp/anki.webp"
                        alt="Logo Anki"
                        loading="eager"
                        decoding="async"
                        draggable={false}
                        className="w-full h-full object-contain rounded-2xl drop-shadow-[0_8px_18px_rgba(56,189,248,0.25)]"
                      />
                      {/* Diagonal blue-white optical flare light streak */}
                      <span
                        aria-hidden="true"
                        className="editorial-anim-optical-flare pointer-events-none absolute -inset-y-6 left-0 w-1/2 bg-[linear-gradient(90deg,transparent_0%,rgba(56,189,248,0.22)_30%,rgba(255,255,255,0.62)_50%,rgba(56,189,248,0.22)_70%,transparent_100%)] will-change-transform"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3 floating pill badges (staggered entrance + gentle float) */}
            <div
              style={{ animationDelay: '320ms' }}
              className="editorial-anim-pill-enter absolute top-3.5 left-3 sm:top-7 sm:left-6 will-change-transform"
            >
              <div
                style={{ animationDelay: '0s' }}
                className="editorial-anim-float bg-[#0e1c2e]/90 border border-sky-400/30 text-white text-[11px] sm:text-xs font-semibold px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full shadow-lg inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <span>Reading &amp; Novel</span>
              </div>
            </div>

            <div
              style={{ animationDelay: '440ms' }}
              className="editorial-anim-pill-enter absolute bottom-3.5 left-3 sm:bottom-7 sm:left-8 will-change-transform"
            >
              <div
                style={{ animationDelay: '2.4s' }}
                className="editorial-anim-float bg-[#0e1c2e]/90 border border-sky-400/30 text-white text-[11px] sm:text-xs font-semibold px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full shadow-lg inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                <span>Anki SRS &amp; Kanji</span>
              </div>
            </div>

            <div
              style={{ animationDelay: '560ms' }}
              className="editorial-anim-pill-enter absolute bottom-3.5 right-3 sm:top-1/2 sm:bottom-auto sm:right-6 will-change-transform"
            >
              <div
                style={{ animationDelay: '1.2s' }}
                className="editorial-anim-float bg-[#0e1c2e]/90 border border-sky-400/30 text-white text-[11px] sm:text-xs font-semibold px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full shadow-lg inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <Headphones className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                <span>Listening &amp; Anime</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
