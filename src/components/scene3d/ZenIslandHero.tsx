import React, { Suspense, lazy, useRef, useState } from 'react';
import { ArrowRight, LogIn, Sparkles } from 'lucide-react';
import { SceneFallback } from './SceneFallback';

// Chunk Three.js dimuat terpisah agar konten hero tetap tampil cepat.
const ZenIslandScene = lazy(() => import('./ZenIslandScene'));

export interface ZenIslandHeroProps {
  tagline: string;
  heroLine1: string;
  heroLine2: string;
  heroDesc: string;
  ctaLabel: string;
  loginLabel: string;
  chips: string[];
  isCloudLoggedIn: boolean;
  onOpenDashboard: () => void;
  onOpenAuth: () => void;
}

interface StoryZone {
  badge: string;
  jp: string;
  title: string;
  desc: string;
  showCta?: boolean;
}

const STORY_ZONES: StoryZone[] = [
  {
    badge: '02 · READING',
    jp: '読書',
    title: 'Perpustakaan & Novel Reader',
    desc: 'Baca novel Jepang langsung dengan kamus Yomitan, furigana, dan statistik karakter harian.',
  },
  {
    badge: '03 · LISTENING',
    jp: '聴解',
    title: 'Sesi Dengar & Media',
    desc: 'Catat anime, podcast, audiobook, dan YouTube immersion dalam satu timeline otomatis.',
  },
  {
    badge: '04 · VOCAB SRS',
    jp: '語彙',
    title: 'Kosakata FSRS',
    desc: 'Ulas kosakata baru dengan penjadwalan FSRS dan sinkronisasi AnkiConnect tanpa ribet.',
  },
  {
    badge: '05 · STREAK 180 HARI',
    jp: '継続',
    title: 'Konsistensi Terukur',
    desc: 'Pantau streak harian, heatmap aktivitas, dan progres JLPT N5 hingga N1.',
    showCta: true,
  },
];

class SceneErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.warn('[ZenIslandHero] diorama 3D gagal dimuat, memakai fallback statis.', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <SceneFallback variant="error" />;
  }
}

export function ZenIslandHero({
  tagline,
  heroLine1,
  heroLine2,
  heroDesc,
  ctaLabel,
  loginLabel,
  chips,
  isCloudLoggedIn,
  onOpenDashboard,
  onOpenAuth,
}: ZenIslandHeroProps) {
  const trackRef = useRef<HTMLElement>(null);
  const [zone, setZone] = useState(0);

  return (
    <section
      ref={trackRef}
      aria-label="Tur Interaktif Philia Tracker"
      className="relative w-full h-[450vh]"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden bg-[radial-gradient(circle_at_60%_55%,#14284a,#07111c_68%)]">
        {/* Layer WebGL full-bleed tanpa bingkai kartu */}
        <SceneErrorBoundary>
          <Suspense fallback={<SceneFallback variant="loading" />}>
            <ZenIslandScene trackRef={trackRef} onZoneChange={setZone} />
          </Suspense>
        </SceneErrorBoundary>

        {/* Gradien tipis untuk keterbacaan teks (tanpa backdrop-filter blur) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] bg-gradient-to-b from-[#07111c]/85 via-[#07111c]/45 to-transparent lg:bg-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[5] hidden lg:block bg-gradient-to-r from-[#07111c]/80 via-[#07111c]/35 to-transparent"
        />

        {/* Overlay konten hero & cerita tiap zona */}
        <div className="pointer-events-none relative z-10 h-full max-w-6xl mx-auto px-4 sm:px-6 pt-20 sm:pt-24 pb-10 flex flex-col justify-start lg:justify-center">
          <div className="relative w-full max-w-xl lg:max-w-lg min-h-[260px] sm:min-h-[300px]">
            {/* Zona 01: Hero Utama */}
            <div
              aria-hidden={zone !== 0}
              inert={zone !== 0 ? true : undefined}
              className={`space-y-4 sm:space-y-6 text-center lg:text-left transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                zone === 0
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-4 pointer-events-none absolute inset-x-0 top-0'
              }`}
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0d1d33]/90 border border-[#7dd3fc]/25 text-[#7DD3FC] text-[11px] sm:text-xs font-bold shadow-xs">
                <Sparkles className="w-3.5 h-3.5 text-[#56CCF7] shrink-0" />
                <span>{tagline}</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.08] text-[#F2F5FA]">
                {heroLine1}{' '}
                <span className="text-[#56CCF7]">{heroLine2}</span>
              </h1>

              <p className="text-[#CDD5E1] text-sm sm:text-lg font-medium leading-relaxed max-w-md mx-auto lg:mx-0">
                {heroDesc}
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-2.5 sm:gap-3 pt-1">
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  tabIndex={zone === 0 ? undefined : -1}
                  className={`${
                    zone === 0 ? 'pointer-events-auto' : 'pointer-events-none'
                  } btn-crimson w-full sm:w-auto px-6 py-3 sm:py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer`}
                >
                  <span>{ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={onOpenAuth}
                  tabIndex={zone === 0 ? undefined : -1}
                  className={`${
                    zone === 0 ? 'pointer-events-auto' : 'pointer-events-none'
                  } w-full sm:w-auto px-6 py-3 sm:py-3.5 rounded-xl bg-[#101d35]/90 hover:bg-[#172a4a] border border-[#7dd3fc]/25 text-[#F2F5FA] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors duration-150 ease-out cursor-pointer shadow-xs`}
                >
                  <LogIn className="w-4 h-4 text-[#56CCF7]" />
                  <span>{isCloudLoggedIn ? 'Akun & Ganti Login' : loginLabel}</span>
                </button>
              </div>

              <div className="hidden sm:flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-1 text-xs font-semibold text-[#CDD5E1]">
                {chips.map((pill) => (
                  <span
                    key={pill}
                    className="px-3.5 py-1 rounded-full bg-[#0d1d33]/85 border border-[#7dd3fc]/20"
                  >
                    {pill}
                  </span>
                ))}
              </div>
            </div>

            {/* Zona 02–05: Info singkat tiap zona mengikuti scroll */}
            {STORY_ZONES.map((item, idx) => {
              const targetZone = idx + 1;
              const active = zone === targetZone;
              return (
                <div
                  key={item.badge}
                  aria-hidden={!active}
                  inert={!active ? true : undefined}
                  className={`space-y-4 text-center lg:text-left transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                    active
                      ? 'opacity-100 translate-y-0 absolute inset-x-0 top-0'
                      : 'opacity-0 translate-y-4 pointer-events-none absolute inset-x-0 top-0'
                  }`}
                >
                  <span className="inline-block px-3.5 py-1 rounded-full bg-[#0d1d33]/90 border border-[#7dd3fc]/25 text-[11px] font-extrabold tracking-[0.14em] text-[#7DD3FC] tabular-nums">
                    {item.badge}
                  </span>

                  <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.1] text-[#F2F5FA]">
                    <span
                      lang="ja"
                      className="text-[#56CCF7] mr-2.5 [font-family:'Noto_Sans_JP',sans-serif]"
                    >
                      {item.jp}
                    </span>
                    <span className="text-[#7dd3fc]/60 mr-2.5">—</span>
                    <span>{item.title}</span>
                  </h2>

                  <p className="text-[#CDD5E1] text-sm sm:text-lg font-medium leading-relaxed max-w-md mx-auto lg:mx-0">
                    {item.desc}
                  </p>

                  {item.showCta && (
                    <div className="pt-2 flex items-center justify-center lg:justify-start">
                      <button
                        type="button"
                        onClick={onOpenDashboard}
                        tabIndex={active ? undefined : -1}
                        className={`${
                          active ? 'pointer-events-auto' : 'pointer-events-none'
                        } btn-crimson px-6 py-3 sm:py-3.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer`}
                      >
                        <span>{ctaLabel}</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
