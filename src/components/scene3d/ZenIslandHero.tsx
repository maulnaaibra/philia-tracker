import React, { Suspense, lazy, useCallback, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { SceneFallback } from './SceneFallback';

// Chunk Three.js dimuat terpisah agar konten hero tetap tampil cepat.
const ZenIslandScene = lazy(() => import('./ZenIslandScene'));

export interface ZenIslandHeroProps {
  ctaLabel: string;
  onOpenDashboard: () => void;
}

interface StoryZone {
  badge: string;
  jp: string;
  title: string;
  desc: string;
  showCta?: boolean;
}

interface ZoneCallout {
  jp: string;
  text: string;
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
    jp: '漢字',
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

const ZONE_CALLOUTS: ZoneCallout[] = [
  { jp: 'ようこそ！', text: 'Mulai perjalanan immersion-mu.' },
  { jp: '今日も一ページ。', text: 'Satu halaman setiap hari, konsisten itu kunci.' },
  { jp: '耳を慣らそう。', text: 'Biasakan telinga lewat anime & podcast.' },
  { jp: '毎日少しずつ。', text: 'Review Anki sedikit demi sedikit tanpa bolong.' },
  { jp: '継続は力なり！', text: 'Konsistensi adalah kekuatan.' },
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
  ctaLabel,
  onOpenDashboard,
}: ZenIslandHeroProps) {
  const trackRef = useRef<HTMLElement>(null);
  const calloutElRef = useRef<HTMLDivElement>(null);

  const [zone, setZone] = useState(0);
  const [calloutZone, setCalloutZone] = useState<number | null>(0);
  const [lastCalloutZone, setLastCalloutZone] = useState(0);

  const handleCalloutChange = useCallback((next: number | null) => {
    setCalloutZone(next);
    if (next !== null) setLastCalloutZone(next);
  }, []);

  const activeCallout = ZONE_CALLOUTS[lastCalloutZone] ?? ZONE_CALLOUTS[0];

  return (
    <section
        id="tur-3d"
        ref={trackRef}
        aria-label="Tur Interaktif Philia Tracker"
        className="relative w-full h-[450vh]"
      >
        <div className="sticky top-0 h-screen w-full overflow-hidden bg-[var(--bg-page)]">
          {/* Ambient glow aksen tipis di tengah pulau */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background:
                'radial-gradient(circle at 60% 55%, rgba(var(--accent-rgb), 0.11) 0%, rgba(var(--accent-rgb), 0.04) 36%, transparent 66%)',
            }}
          />

          {/* Layer WebGL transparan dengan fade vertikal halus agar menyatu mulus ke Hero & section bawah */}
          <div
            className="absolute inset-0 z-0"
            style={{
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 15%, black 85%, transparent 100%)',
            }}
          >
            <SceneErrorBoundary>
              <Suspense fallback={<SceneFallback variant="loading" />}>
                <ZenIslandScene
                  trackRef={trackRef}
                  calloutElRef={calloutElRef}
                  onZoneChange={setZone}
                  onCalloutChange={handleCalloutChange}
                />
              </Suspense>
            </SceneErrorBoundary>
          </div>

          {/* Edge-blend tipis atas & bawah agar transisi Hero ↔ Tur 3D ↔ Marquee tanpa garis potong */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-24 z-[6]"
            style={{ background: 'linear-gradient(to bottom, var(--bg-page), transparent)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 z-[6]"
            style={{ background: 'linear-gradient(to top, var(--bg-page), transparent)' }}
          />

          {/* Gradien tipis untuk keterbacaan teks (tanpa backdrop-filter blur) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5] lg:hidden"
            style={{
              background:
                'linear-gradient(to bottom, rgba(var(--bg-page-rgb), 0.86) 0%, rgba(var(--bg-page-rgb), 0.45) 45%, transparent 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5] hidden lg:block"
            style={{
              background:
                'linear-gradient(to right, rgba(var(--bg-page-rgb), 0.82) 0%, rgba(var(--bg-page-rgb), 0.35) 45%, transparent 100%)',
            }}
          />

          {/* Balon chat oval organik melengkung */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[15]">
            <div
              ref={calloutElRef}
              style={{ visibility: 'hidden' }}
              className="pointer-events-none absolute left-0 top-0 will-change-transform"
            >
              <div
                className={`relative inline-block max-w-[235px] sm:max-w-[265px] px-7 sm:px-8 pt-3.5 pb-6 text-center transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                  calloutZone !== null
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-2'
                }`}
              >
                <svg
                  viewBox="0 0 240 120"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full overflow-visible drop-shadow-[0_10px_22px_rgba(0,0,0,0.28)]"
                >
                  <path
                    d="M 55,91.5 A 114,48 0 1,0 27,79.8 Q 24,99 14,114 Q 38,108 55,91.5 Z"
                    fill="#FFFFFF"
                    stroke="var(--accent)"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <div className="relative z-10 min-w-0">
                  <p
                    lang="ja"
                    className="text-[13px] font-bold text-[#0f172a] leading-snug [font-family:'Noto_Sans_JP',sans-serif]"
                  >
                    {activeCallout.jp}
                  </p>
                  <p className="text-[11px] font-medium text-[#1E293B] leading-snug mt-0.5">
                    {activeCallout.text}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Overlay konten hero & cerita tiap zona (mobile diberi jarak aman di bawah navbar) */}
          <div className="pointer-events-none relative z-10 h-full max-w-6xl mx-auto px-4 sm:px-6 pt-[calc(max(8rem,15vh)+env(safe-area-inset-top,0px))] md:pt-24 lg:pt-20 pb-10 flex flex-col justify-start lg:justify-center">
            <div className="relative w-full max-w-xl lg:max-w-lg min-h-[260px] sm:min-h-[300px]">
              {/* Zona 01: Langkah pembuka tur interaktif Pulau Philia (tanpa duplikasi Hero) */}
              <div
                aria-hidden={zone !== 0}
                inert={zone !== 0 ? true : undefined}
                className={`text-center lg:text-left transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                  zone === 0
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-4 pointer-events-none absolute inset-x-0 top-0'
                }`}
              >
                <span className="inline-flex items-center justify-center lg:justify-start gap-2.5 text-[11px] sm:text-xs font-semibold tracking-[0.18em] uppercase text-[var(--accent-strong)] tabular-nums">
                  <span aria-hidden="true" className="w-5 h-[1px] bg-[var(--accent)]/70 shrink-0" />
                  <span>01 · TUR INTERAKTIF</span>
                </span>

                <p
                  lang="ja"
                  className="text-sm font-medium tracking-[0.2em] text-[var(--accent-strong)]/90 mt-2 [font-family:'Noto_Sans_JP',sans-serif]"
                >
                  入口
                </p>

                <h2 className="[font-family:'Cormorant_Garamond','Noto_Serif_JP',Georgia,serif] text-[34px] sm:text-5xl lg:text-[3.5rem] leading-[1.08] font-semibold tracking-[-0.02em] text-[var(--text-primary)] text-balance mt-1">
                  Jelajahi <em className="italic font-medium text-[var(--accent-strong)]">Pulau Philia</em>
                </h2>

                <p className="text-[13.5px] sm:text-base lg:text-lg leading-relaxed text-[var(--text-secondary)] max-w-[30ch] sm:max-w-md mx-auto lg:mx-0 mt-2.5">
                  Gulir perlahan untuk mengikuti perjalanan immersion dari gerbang awal hingga target streak 180 hari.
                </p>
              </div>

              {/* Zona 02–05: Bahasa Jepang & Indonesia dipisahkan secara rapi */}
              {STORY_ZONES.map((item, idx) => {
                const targetZone = idx + 1;
                const active = zone === targetZone;
                return (
                  <div
                    key={item.badge}
                    aria-hidden={!active}
                    inert={!active ? true : undefined}
                    className={`text-center lg:text-left transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                      active
                        ? 'opacity-100 translate-y-0 absolute inset-x-0 top-0'
                        : 'opacity-0 translate-y-4 pointer-events-none absolute inset-x-0 top-0'
                    }`}
                  >
                    <span className="inline-flex items-center justify-center lg:justify-start gap-2.5 text-[11px] sm:text-xs font-semibold tracking-[0.18em] uppercase text-[var(--accent-strong)] tabular-nums">
                      <span aria-hidden="true" className="w-5 h-[1px] bg-[var(--accent)]/70 shrink-0" />
                      <span>{item.badge}</span>
                    </span>

                    <p
                      lang="ja"
                      className="text-sm font-medium tracking-[0.2em] text-[var(--accent-strong)]/90 mt-2 [font-family:'Noto_Sans_JP',sans-serif]"
                    >
                      {item.jp}
                    </p>

                    <h2 className="[font-family:'Cormorant_Garamond','Noto_Serif_JP',Georgia,serif] text-[34px] sm:text-5xl lg:text-[3.5rem] leading-[1.08] font-semibold tracking-[-0.02em] text-[var(--text-primary)] text-balance mt-1">
                      {item.title}
                    </h2>

                    <p className="text-[13.5px] sm:text-base lg:text-lg leading-relaxed text-[var(--text-secondary)] max-w-[30ch] sm:max-w-md mx-auto lg:mx-0 mt-2.5">
                      {item.desc}
                    </p>

                    {item.showCta && (
                      <div className="pt-5 flex items-center justify-center lg:justify-start">
                        <button
                          type="button"
                          onClick={onOpenDashboard}
                          tabIndex={active ? undefined : -1}
                          className={`${
                            active ? 'pointer-events-auto' : 'pointer-events-none'
                          } bg-[var(--accent)] hover:brightness-110 text-[var(--accent-contrast)] font-semibold rounded-full px-6 py-3 sm:py-3.5 text-sm inline-flex items-center justify-center gap-2 transition duration-150 ease-out cursor-pointer`}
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
