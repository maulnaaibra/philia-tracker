import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, LogIn, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { SceneFallback } from './SceneFallback';
import { ZenAmbientAudio } from './zenAmbientAudio';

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
  const calloutElRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<ZenAmbientAudio | null>(null);
  const userMutedRef = useRef(false);

  const [zone, setZone] = useState(0);
  const [calloutZone, setCalloutZone] = useState<number | null>(0);
  const [lastCalloutZone, setLastCalloutZone] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);

  const handleCalloutChange = useCallback((next: number | null) => {
    setCalloutZone(next);
    if (next !== null) setLastCalloutZone(next);
  }, []);

  // Autoplay-safe: coba putar saat mount; bila diblokir browser, putar saat interaksi pertama.
  useEffect(() => {
    let active = true;
    const audio = new ZenAmbientAudio();
    audioRef.current = audio;

    const cleanupUnlock = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    };

    const unlock = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('[data-zen-audio-toggle="true"]')) {
        return;
      }
      cleanupUnlock();
      if (!active || userMutedRef.current) return;
      void audio.play().then((ok) => {
        if (active && ok) setIsAudioPlaying(true);
      });
    };

    void audio.play().then((ok) => {
      if (!active) return;
      if (ok) {
        setIsAudioPlaying(true);
      } else if (!userMutedRef.current) {
        window.addEventListener('pointerdown', unlock, { passive: true, once: true });
        window.addEventListener('keydown', unlock, { passive: true, once: true });
        window.addEventListener('touchstart', unlock, { passive: true, once: true });
      }
    });

    return () => {
      active = false;
      cleanupUnlock();
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  const toggleAudio = (e: React.MouseEvent<HTMLButtonElement>) => {
    // Mencegah event click ini dianggap interaksi unlock ulang.
    e.stopPropagation();
    if (!audioRef.current) {
      audioRef.current = new ZenAmbientAudio();
    }
    if (isAudioPlaying) {
      userMutedRef.current = true;
      audioRef.current.stop();
      setIsAudioPlaying(false);
    } else {
      userMutedRef.current = false;
      void audioRef.current.play().then((ok) => {
        setIsAudioPlaying(ok);
      });
    }
  };

  const activeCallout = ZONE_CALLOUTS[lastCalloutZone] ?? ZONE_CALLOUTS[0];

  return (
    <>
      <section
        id="tur-3d"
        ref={trackRef}
        aria-label="Tur Interaktif Philia Tracker"
        className="relative w-full h-[450vh]"
      >
        <div className="sticky top-0 h-screen w-full overflow-hidden bg-[radial-gradient(circle_at_60%_55%,#14284a,#07111c_68%)]">
          {/* Layer WebGL full-bleed opaque tanpa bingkai kartu */}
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

          {/* Gradien tipis untuk keterbacaan teks (tanpa backdrop-filter blur) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5] bg-gradient-to-b from-[#07111c]/85 via-[#07111c]/45 to-transparent lg:bg-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[5] hidden lg:block bg-gradient-to-r from-[#07111c]/80 via-[#07111c]/35 to-transparent"
          />

          {/* Speech bubble callout di dekat objek 3D tiap zona (tanpa backdrop-filter blur) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[15]">
            <div
              ref={calloutElRef}
              style={{ visibility: 'hidden' }}
              className="pointer-events-none absolute left-0 top-0 will-change-transform"
            >
              <div
                className={`relative bg-[#0b1929]/95 border border-sky-400/35 rounded-2xl px-3.5 py-2 text-xs shadow-lg max-w-[235px] transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
                  calloutZone !== null
                    ? 'opacity-100 translate-y-0'
                    : 'opacity-0 translate-y-2'
                }`}
              >
                <p
                  lang="ja"
                  className="font-bold text-sky-300 leading-snug [font-family:'Noto_Sans_JP',sans-serif]"
                >
                  {activeCallout.jp}
                </p>
                <p className="text-[11px] font-medium text-slate-200 leading-snug mt-0.5">
                  {activeCallout.text}
                </p>
                {/* Ekor segitiga lancip di bagian bawah-kiri dengan border menyatu */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-5 -bottom-[6.5px] w-3 h-3 rotate-45 rounded-br-[2px] bg-[#0b1929] border-r border-b border-sky-400/35"
                />
              </div>
            </div>
          </div>

          {/* Overlay konten hero & cerita tiap zona (mobile diberi jarak aman di bawah navbar) */}
          <div className="pointer-events-none relative z-10 h-full max-w-6xl mx-auto px-4 sm:px-6 pt-[calc(max(8rem,15vh)+env(safe-area-inset-top,0px))] md:pt-24 lg:pt-20 pb-10 flex flex-col justify-start lg:justify-center">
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

                <h2 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.08] text-[#F2F5FA]">
                  {heroLine1}{' '}
                  <span className="text-[#56CCF7]">{heroLine2}</span>
                </h2>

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
                    <span className="inline-block text-[11px] font-semibold tracking-widest uppercase text-sky-300 bg-sky-500/15 border border-sky-400/25 px-3 py-1 rounded-full tabular-nums">
                      {item.badge}
                    </span>

                    <p
                      lang="ja"
                      className="text-sm font-medium tracking-[0.2em] text-sky-400/90 mt-2 [font-family:'Noto_Sans_JP',sans-serif]"
                    >
                      {item.jp}
                    </p>

                    <h2 className="text-[26px] sm:text-4xl lg:text-5xl leading-[1.18] lg:leading-[1.1] font-bold tracking-tight text-white text-balance mt-1">
                      {item.title}
                    </h2>

                    <p className="text-[13.5px] sm:text-base lg:text-lg leading-relaxed text-slate-300/90 max-w-[30ch] sm:max-w-md mx-auto lg:mx-0 mt-2.5">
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

      {/* Toggle suara ambient Zen minimalis (tanpa backdrop-filter blur) */}
      <button
        type="button"
        data-zen-audio-toggle="true"
        onClick={toggleAudio}
        aria-pressed={isAudioPlaying}
        aria-label={isAudioPlaying ? 'Matikan musik ambient Zen' : 'Putar musik ambient Zen'}
        title={isAudioPlaying ? 'Matikan musik ambient' : 'Putar musik ambient Zen'}
        className="fixed bottom-5 right-5 z-20 pointer-events-auto w-10 h-10 rounded-full bg-[#0b1929]/90 hover:bg-[#132944] border border-sky-400/25 text-sky-200 shadow-lg flex items-center justify-center transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-[#56CCF7]"
      >
        {isAudioPlaying ? (
          <Volume2 aria-hidden="true" className="w-4 h-4 text-sky-300" />
        ) : (
          <VolumeX aria-hidden="true" className="w-4 h-4 text-slate-300" />
        )}
      </button>
    </>
  );
}
