import { useEffect, useRef, useState } from 'react';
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
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageInView, setStageInView] = useState(true);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setStageInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const loopState = stageInView ? 'running' : 'paused';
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
          <div
            style={{ animationDelay: '0ms' }}
            className="editorial-anim-hero-enter inline-flex items-center justify-center gap-2 max-w-full px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-sky-300 text-[10.5px] sm:text-[11px] font-semibold leading-tight will-change-[transform,opacity]"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Platform Pelacakan &amp; Analitik Immersion Bahasa</span>
          </div>

          <h1
            style={{ animationDelay: '90ms' }}
            className="editorial-anim-hero-enter font-display leading-[0.98] tracking-[0.02em] text-[clamp(2.15rem,8.5vw,4.25rem)] lg:text-[clamp(2.9rem,4.5vw,4.65rem)] will-change-[transform,opacity]"
          >
            <span className="block text-white">Ukur Konsistensi &amp;</span>
            <span className="block">
              <span className="text-white">Progres</span>{' '}
              <span className="text-sky-400">Immersion</span>
            </span>
            <span className="block text-sky-400">Bahasamu</span>
          </h1>

          <p
            style={{ animationDelay: '190ms' }}
            className="editorial-anim-hero-enter text-sm sm:text-base lg:text-lg text-slate-300 font-medium leading-relaxed max-w-md mx-auto lg:mx-0 will-change-[transform,opacity]"
          >
            Catat setiap sesi menonton anime, membaca novel, manga, visual novel, podcast, hingga review Anki dalam satu dashboard modern.
          </p>

          <div
            style={{ animationDelay: '280ms' }}
            className="editorial-anim-hero-enter flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1 will-change-[transform,opacity]"
          >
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

        {/* Right column: Frameless multi-ring orbit stage */}
        <div className="lg:col-span-6">
          <div
            ref={stageRef}
            className="relative min-h-[340px] sm:min-h-[390px] lg:min-h-[430px] flex items-center justify-center p-4 sm:p-6"
          >
            {/* Soft background radial aura */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(56,189,248,0.13),rgba(14,165,233,0.04)_44%,transparent_70%)]"
            />

            {/* Multi-ring concentric orbit arena (5 rings + particles, counter-rotating) */}
            <div className="relative flex items-center justify-center w-72 h-72 sm:w-[340px] sm:h-[340px]">
              {/* Ring 1 (outer, CW 34s, SVG dashed circle + 2 particles) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '0ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-0 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '34s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 340 340" className="w-full h-full">
                    <circle
                      cx="170"
                      cy="170"
                      r="168"
                      fill="none"
                      stroke="rgba(56,189,248,0.15)"
                      strokeWidth="1"
                      strokeDasharray="5 10"
                    />
                  </svg>
                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.9)]" />
                  <span className="absolute bottom-[13%] right-[13%] w-1.5 h-1.5 rounded-full bg-sky-300/90 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                </div>
              </div>

              {/* Ring 2 (CCW 26s, solid thin border + 2 particles) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '80ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-4 sm:inset-5 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '26s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-sky-400/20 will-change-transform"
                >
                  <span className="absolute top-[14%] right-[13%] w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
                  <span className="absolute bottom-[14%] left-[13%] w-1.5 h-1.5 rounded-full bg-sky-300/80 shadow-[0_0_8px_rgba(56,189,248,0.75)]" />
                </div>
              </div>

              {/* Ring 3 (CW 20s, SVG base ring + brighter partial arc + 2 particles) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '160ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-10 sm:inset-12 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '20s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 260 260" className="w-full h-full">
                    <circle
                      cx="130"
                      cy="130"
                      r="128"
                      fill="none"
                      stroke="rgba(56,189,248,0.12)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r="128"
                      fill="none"
                      stroke="rgba(56,189,248,0.32)"
                      strokeWidth="1.5"
                      strokeDasharray="110 680"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                  <span className="absolute -bottom-0.5 right-[28%] w-1.5 h-1.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                </div>
              </div>

              {/* Ring 4 (CCW 16s, dashed thin border + 1 particle) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '240ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-[4.25rem] sm:inset-20 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '16s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-dashed border-sky-400/25 will-change-transform"
                >
                  <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                </div>
              </div>

              {/* Ring 5 (inner breathing pulse ring) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '300ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-[5.75rem] sm:inset-[6.75rem] will-change-[transform,opacity]"
              >
                <div
                  style={{ animationPlayState: loopState }}
                  className="editorial-anim-orbit-pulse absolute inset-0 rounded-full border border-sky-400/30 will-change-[transform,opacity]"
                />
              </div>

              {/* Ambient floating micro-particles */}
              <span
                aria-hidden="true"
                style={{ animationDelay: '0.2s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute top-[18%] left-[12%] w-1 h-1 rounded-full bg-sky-300/60 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '1.3s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute top-[26%] right-[6%] w-1.5 h-1.5 rounded-full bg-sky-400/50 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '2.1s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute bottom-[22%] left-[5%] w-1.5 h-1.5 rounded-full bg-sky-400/45 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '0.8s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute bottom-[12%] right-[22%] w-1 h-1 rounded-full bg-sky-300/60 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '2.7s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute top-[6%] right-[30%] w-1 h-1 rounded-full bg-sky-300/55 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '1.7s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute bottom-[8%] left-[32%] w-1 h-1 rounded-full bg-sky-400/55 will-change-transform"
              />

              {/* Borderless floating Anki emblem (no card/box background or border) */}
              <div className="group relative flex items-center justify-center w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden">
                {/* Pulsing radial glow behind Anki stars */}
                <div
                  aria-hidden="true"
                  style={{ animationPlayState: loopState }}
                  className="editorial-anim-anki-glow pointer-events-none absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.34)_0%,rgba(14,165,233,0.10)_50%,transparent_74%)] will-change-[transform,opacity]"
                />
                <div className="editorial-anim-anki-enter relative z-10 w-[76%] h-[76%] will-change-[transform,opacity]">
                  <div
                    style={{ animationPlayState: loopState }}
                    className="editorial-anim-anki-float relative w-full h-full flex items-center justify-center will-change-transform"
                  >
                    <div
                      style={{
                        maskImage:
                          'radial-gradient(circle at 50% 50%, black 24%, rgba(0,0,0,0.6) 40%, transparent 60%)',
                        WebkitMaskImage:
                          'radial-gradient(circle at 50% 50%, black 24%, rgba(0,0,0,0.6) 40%, transparent 60%)',
                      }}
                      className="w-full h-full flex items-center justify-center transition-transform duration-300 ease-out group-hover:scale-105 hover:scale-105 motion-reduce:transition-none"
                    >
                      <img
                        src="https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/webp/anki.webp"
                        alt="Logo Anki"
                        loading="eager"
                        decoding="async"
                        draggable={false}
                        className="w-full h-full object-contain mix-blend-screen contrast-[1.7] brightness-[0.76] saturate-[1.45]"
                      />
                    </div>
                  </div>
                </div>
                {/* Diagonal blue-white optical flare light streak sweeping across emblem */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-full z-20"
                >
                  <span
                    style={{ animationPlayState: loopState }}
                    className="editorial-anim-optical-flare absolute -inset-y-8 left-0 w-1/3 bg-[linear-gradient(90deg,transparent_0%,rgba(56,189,248,0.22)_30%,rgba(255,255,255,0.58)_50%,rgba(56,189,248,0.22)_70%,transparent_100%)] will-change-[transform,opacity]"
                  />
                </div>
              </div>
            </div>

            {/* 3 floating pill badges (directional staggered entrance + gentle float) */}
            <div
              style={{ animationDelay: '260ms' }}
              className="editorial-anim-pill-tl absolute top-2 left-2 sm:top-6 sm:left-4 will-change-[transform,opacity]"
            >
              <div
                style={{ animationDelay: '0s', animationPlayState: loopState }}
                className="editorial-anim-float bg-[#0e1c2e]/90 border border-sky-400/30 text-white text-[11px] sm:text-xs font-semibold px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full shadow-lg inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                <span>Reading &amp; Novel</span>
              </div>
            </div>

            <div
              style={{ animationDelay: '350ms' }}
              className="editorial-anim-pill-bl absolute bottom-2 left-2 sm:bottom-6 sm:left-6 will-change-[transform,opacity]"
            >
              <div
                style={{ animationDelay: '2.4s', animationPlayState: loopState }}
                className="editorial-anim-float bg-[#0e1c2e]/90 border border-sky-400/30 text-white text-[11px] sm:text-xs font-semibold px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full shadow-lg inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                <span>Anki SRS &amp; Kanji</span>
              </div>
            </div>

            <div
              style={{ animationDelay: '440ms' }}
              className="editorial-anim-pill-r absolute bottom-2 right-2 sm:top-1/2 sm:bottom-auto sm:right-2 will-change-[transform,opacity]"
            >
              <div
                style={{ animationDelay: '1.2s', animationPlayState: loopState }}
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
