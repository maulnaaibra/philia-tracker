import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Flame,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppIcon } from './AppIcon';
import { MediaCover } from './MediaCover';
import { UserAvatar } from './UserAvatar';
import { WrappedAudioEngine } from '../lib/wrappedAudio';
import {
  buildWrappedShareText,
  computePhiliaWrapped,
  exportWrappedCardPng,
  WRAPPED_CARD_THEMES,
  type WrappedCardTheme,
  type WrappedPeriod,
  type WrappedSlideId,
  type WrappedSummary,
} from '../lib/wrappedAnalytics';
import type { CommunityLearner } from '../lib/publicShowcase';
import type { ImmersionLog } from '../types';

interface PhiliaWrappedSectionProps {
  logs: ImmersionLog[];
  userId: string;
  userName: string;
  username: string;
  avatarUrl: string | null;
  avatarFrame?: string | null;
  targetLanguage: string;
  jlptLevel?: string;
  jlptTarget?: string;
  communityMembers: CommunityLearner[];
  onInspectMember?: (memberId: string) => void;
  onQuickLog?: () => void;
}

interface HubCardMeta {
  slideId: WrappedSlideId;
  eyebrow: string;
  title: string;
  accentStyle: React.CSSProperties;
}

const SLIDE_ORDER: WrappedSlideId[] = [
  'intro',
  'minutes',
  'quiz',
  'categories',
  'reading',
  'top-media',
  'pack-rip',
  'atmosphere',
  'twin',
  'time-machine',
  'summary',
];

function useAnimatedNumber(
  target: number,
  active: boolean,
  durationMs = 1100
): number {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!active) {
      setVal(0);
      return;
    }
    const safeTarget = Math.max(0, Math.round(target));
    if (safeTarget === 0) {
      setVal(0);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(1, (now - start) / durationMs);
      const eased = elapsed === 1 ? 1 : 1 - Math.pow(2, -10 * elapsed);
      setVal(Math.round(safeTarget * eased));
      if (elapsed < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, active, durationMs]);

  return val;
}

export const PhiliaWrappedSection: React.FC<PhiliaWrappedSectionProps> = ({
  logs,
  userId,
  userName,
  username,
  avatarUrl,
  avatarFrame,
  targetLanguage,
  jlptLevel,
  communityMembers,
  onInspectMember,
  onQuickLog,
}) => {
  const [period, setPeriod] = useState<WrappedPeriod>('year');
  const [forceSample, setForceSample] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [cardTheme, setCardTheme] = useState<WrappedCardTheme>('thermal');
  const [exportFormat, setExportFormat] = useState<'story' | 'wide'>('story');
  const [exportingPng, setExportingPng] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Interactive slide states
  const [quizChoice, setQuizChoice] = useState<string | null>(null);
  const [packStage, setPackStage] = useState<
    'sealed' | 'ripping' | 'deck' | 'grid'
  >('sealed');
  const [packDeckIdx, setPackDeckIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  const audioRef = useRef<WrappedAudioEngine | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    const engine = new WrappedAudioEngine();
    audioRef.current = engine;
    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, []);

  const summary: WrappedSummary = useMemo(
    () =>
      computePhiliaWrapped(logs, {
        period,
        userId,
        userName,
        username,
        avatarUrl,
        targetLanguage,
        jlptLevel,
        communityMembers,
        forceSample,
      }),
    [
      logs,
      period,
      userId,
      userName,
      username,
      avatarUrl,
      targetLanguage,
      jlptLevel,
      communityMembers,
      forceSample,
    ]
  );

  const activeSlideId = SLIDE_ORDER[slideIndex] ?? 'intro';
  const animatedMinutes = useAnimatedNumber(
    summary.totalMinutes,
    storyOpen && activeSlideId === 'minutes',
    1250
  );
  const animatedAge = useAnimatedNumber(
    summary.immersionAge.age,
    storyOpen && activeSlideId === 'quiz' && quizChoice !== null,
    900
  );

  const openStoryAt = (slideId: WrappedSlideId) => {
    const idx = Math.max(0, SLIDE_ORDER.indexOf(slideId));
    setSlideIndex(idx);
    setPaused(false);
    setQuizChoice(null);
    setPackStage('sealed');
    setPackDeckIdx(0);
    setCardFlipped(false);
    setStoryOpen(true);
    audioRef.current?.playTick();
  };

  const goNextSlide = () => {
    setSlideIndex((prev) => {
      if (prev >= SLIDE_ORDER.length - 1) return prev;
      audioRef.current?.playTick();
      return prev + 1;
    });
  };

  const goPrevSlide = () => {
    setSlideIndex((prev) => {
      if (prev <= 0) return 0;
      audioRef.current?.playTick();
      return prev - 1;
    });
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    audioRef.current?.setMuted(nextMuted);
  };

  // Auto-advance timer on passive slides
  useEffect(() => {
    if (!storyOpen || paused) return;
    if (
      activeSlideId === 'quiz' ||
      activeSlideId === 'pack-rip' ||
      activeSlideId === 'summary'
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      setSlideIndex((prev) =>
        prev < SLIDE_ORDER.length - 1 ? prev + 1 : prev
      );
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [storyOpen, paused, activeSlideId, slideIndex]);

  // Keyboard shortcuts when story player is open
  useEffect(() => {
    if (!storyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStoryOpen(false);
      } else if (e.key === 'ArrowRight') {
        goNextSlide();
      } else if (e.key === 'ArrowLeft') {
        goPrevSlide();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [storyOpen]);

  const handleRipPack = () => {
    if (packStage !== 'sealed') return;
    setPackStage('ripping');
    audioRef.current?.playPackRip();
    window.setTimeout(() => {
      setPackStage('deck');
      setPackDeckIdx(0);
      setCardFlipped(false);
    }, 430);
  };

  const handleNextCollectible = () => {
    audioRef.current?.playCardFlip();
    setCardFlipped(false);
    if (packDeckIdx < summary.collectibleDeck.length - 1) {
      setPackDeckIdx((i) => i + 1);
    } else {
      setPackStage('grid');
      audioRef.current?.playReveal();
    }
  };

  const handleDownloadPng = async () => {
    setExportingPng(true);
    try {
      await exportWrappedCardPng(summary, cardTheme, exportFormat);
      toast.success('Kartu Philia Wrapped berhasil diunduh!');
    } catch {
      toast.error('Gagal mengekspor gambar PNG');
    } finally {
      setExportingPng(false);
    }
  };

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(buildWrappedShareText(summary));
      setCopiedSummary(true);
      toast.success('Ringkasan Philia Wrapped disalin ke clipboard!');
      window.setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      toast.error('Tidak bisa mengakses clipboard');
    }
  };

  const hubCards: HubCardMeta[] = [
    {
      slideId: 'intro',
      eyebrow: 'Bagian 01',
      title: 'Pembuka Perjalanan',
      accentStyle: {
        background:
          'radial-gradient(circle at 20% 20%, rgba(56,189,248,0.48), transparent 62%), radial-gradient(circle at 85% 90%, rgba(244,63,94,0.42), transparent 60%), #090a10',
      },
    },
    {
      slideId: 'minutes',
      eyebrow: `${summary.totalMinutes.toLocaleString('id-ID')} menit`,
      title: 'Menit Immersion',
      accentStyle: {
        background:
          'radial-gradient(circle at 80% 18%, rgba(163,230,53,0.48), transparent 58%), radial-gradient(circle at 20% 85%, rgba(249,115,22,0.45), transparent 60%), #090a10',
      },
    },
    {
      slideId: 'quiz',
      eyebrow: 'Kuis Interaktif',
      title: 'Usia Jiwa Immersion',
      accentStyle: {
        background:
          'radial-gradient(circle at 50% 82%, rgba(139,92,246,0.58), transparent 64%), radial-gradient(circle at 20% 15%, rgba(56,189,248,0.35), transparent 55%), #090a10',
      },
    },
    {
      slideId: 'categories',
      eyebrow: `${summary.categoriesExplored} Kategori`,
      title: 'Kategori & Chemistry',
      accentStyle: {
        background:
          'radial-gradient(circle at 80% 80%, rgba(244,63,94,0.5), transparent 62%), radial-gradient(circle at 18% 20%, rgba(45,212,191,0.38), transparent 58%), #090a10',
      },
    },
    {
      slideId: 'reading',
      eyebrow: `${summary.totalChars.toLocaleString('id-ID')} kar`,
      title: 'Rekor Baca & Anki',
      accentStyle: {
        background:
          'radial-gradient(circle at 25% 80%, rgba(6,182,212,0.52), transparent 60%), radial-gradient(circle at 82% 20%, rgba(251,191,36,0.35), transparent 55%), #090a10',
      },
    },
    {
      slideId: 'top-media',
      eyebrow: summary.topMedia[0]?.title || 'Top 5',
      title: 'Media Teratas',
      accentStyle: {
        background:
          'radial-gradient(circle at 50% 15%, rgba(244,63,94,0.52), transparent 62%), radial-gradient(circle at 85% 85%, rgba(59,130,246,0.4), transparent 60%), #090a10',
      },
    },
    {
      slideId: 'pack-rip',
      eyebrow: 'Holographic 3D Pack',
      title: 'Paket Kartu Koleksi',
      accentStyle: {
        background:
          'radial-gradient(circle at 22% 22%, rgba(232,121,249,0.52), transparent 58%), radial-gradient(circle at 82% 78%, rgba(56,189,248,0.48), transparent 58%), #090a10',
      },
    },
    {
      slideId: 'atmosphere',
      eyebrow: summary.atmosphere.peakHourLabel,
      title: 'Suasana & Jam Gacor',
      accentStyle: {
        background:
          'radial-gradient(circle at 75% 22%, rgba(251,146,60,0.48), transparent 60%), radial-gradient(circle at 22% 84%, rgba(20,184,166,0.45), transparent 58%), #090a10',
      },
    },
    {
      slideId: 'twin',
      eyebrow: `${summary.communityTwin.similarityPct}% Cocok`,
      title: 'Kembaran Komunitas',
      accentStyle: {
        background:
          'radial-gradient(circle at 50% 85%, rgba(16,185,129,0.5), transparent 62%), radial-gradient(circle at 20% 20%, rgba(56,189,248,0.4), transparent 58%), #090a10',
      },
    },
    {
      slideId: 'time-machine',
      eyebrow: `Puncak: ${summary.atmosphere.peakMonthName}`,
      title: 'Mesin Waktu',
      accentStyle: {
        background:
          'radial-gradient(circle at 85% 20%, rgba(99,102,241,0.58), transparent 60%), radial-gradient(circle at 18% 85%, rgba(236,72,153,0.42), transparent 58%), #090a10',
      },
    },
    {
      slideId: 'summary',
      eyebrow: 'Unduh Poster HD',
      title: 'Ringkasan & Bagikan',
      accentStyle: {
        background:
          'radial-gradient(circle at 20% 18%, rgba(251,191,36,0.5), transparent 56%), radial-gradient(circle at 82% 84%, rgba(34,211,238,0.48), transparent 60%), #090a10',
      },
    },
  ];

  const minutesMilestoneLabel =
    animatedMinutes >= summary.totalMinutes * 0.85
      ? 'Mengesankan!'
      : animatedMinutes >= summary.totalMinutes * 0.55
        ? 'Hebat!'
        : animatedMinutes >= summary.totalMinutes * 0.25
          ? 'Mantap'
          : 'Bagus';

  const maxMonthMinutes = Math.max(
    1,
    ...summary.monthlyJourney.map((m) => m.minutes)
  );
  const currentCard =
    summary.collectibleDeck[packDeckIdx] ?? summary.collectibleDeck[0];

  return (
    <div className="space-y-5">
      {/* Main Dark Thermal Hero Banner */}
      <div className="pw-thermal-stage rounded-3xl border border-zinc-800/90 p-5 sm:p-7 shadow-2xl">
        <div className="pw-blob-a" />
        <div className="pw-blob-b" />
        <div className="pw-blob-c" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold tracking-wider uppercase bg-black/50 border border-cyan-400/35 text-cyan-300">
                <Sparkles className="w-3.5 h-3.5" />
                Philia Wrapped {summary.year}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-black/45 border border-zinc-700 text-zinc-200">
                {summary.periodLabel}
              </span>
              {summary.isSampleData && (
                <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 border border-amber-400/40 text-amber-200">
                  Mode Preview Contoh
                </span>
              )}
            </div>

            <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
              Kilas Balik Immersion{' '}
              <span className="bg-gradient-to-r from-cyan-300 via-rose-400 to-amber-300 bg-clip-text text-transparent">
                {summary.userName}
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
              Jelajahi perjalanan {summary.targetLanguage}-mu selama{' '}
              <strong className="text-white">
                {summary.totalMinutes.toLocaleString('id-ID')} menit
              </strong>
              , paket kartu koleksi holografik 3D, kembaran belajarmu di
              komunitas, dan poster ringkasan siap bagikan.
            </p>

            {/* Quick Period Filter + Preview Toggle */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              {(
                [
                  { id: 'year', label: `Tahun ${summary.year}` },
                  { id: 'month', label: '30 Hari' },
                  { id: 'all', label: 'Semua Waktu' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                    period === opt.id
                      ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white border-transparent shadow-lg'
                      : 'bg-black/45 text-zinc-300 border-zinc-700 hover:border-zinc-500 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}

              {logs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setForceSample((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                    forceSample
                      ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/50'
                      : 'bg-black/45 text-zinc-400 border-zinc-700 hover:text-white'
                  }`}
                >
                  {forceSample ? 'Pakai Data Asli' : 'Preview Data Penuh'}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              data-testid="wrapped-play-all-btn"
              onClick={() => openStoryAt('intro')}
              className="px-5 py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400 text-zinc-950 font-black text-sm inline-flex items-center justify-center gap-2 shadow-xl hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Putar Story Wrapped (11 Slide)
            </button>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              <div className="px-3 py-1.5 rounded-xl bg-black/50 border border-zinc-700/80 text-xs font-mono text-zinc-200">
                <span className="text-zinc-400">Jam:</span>{' '}
                <strong className="text-cyan-300">{summary.totalHours}j</strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-black/50 border border-zinc-700/80 text-xs font-mono text-zinc-200">
                <span className="text-zinc-400">Streak:</span>{' '}
                <strong className="text-amber-300">
                  {summary.longestStreak}h
                </strong>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-black/50 border border-zinc-700/80 text-xs font-mono text-zinc-200">
                <span className="text-zinc-400">EXP:</span>{' '}
                <strong className="text-rose-300">
                  +{summary.totalXp.toLocaleString('id-ID')}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {summary.isSampleData && (
          <div className="relative z-10 mt-4 px-3.5 py-2.5 rounded-2xl bg-black/50 border border-amber-400/35 flex items-center justify-between gap-3 flex-wrap">
            <span className="text-xs text-amber-100">
              {logs.length === 0
                ? 'Kamu belum punya catatan log di periode ini — menampilkan preview interaktif agar semua animasi tetap bisa dicoba.'
                : 'Sedang menampilkan simulasi dataset tahunan penuh.'}
            </span>
            {onQuickLog && logs.length === 0 && (
              <button
                type="button"
                onClick={onQuickLog}
                className="px-3 py-1 rounded-lg bg-amber-400 text-zinc-950 text-xs font-extrabold cursor-pointer hover:bg-amber-300"
              >
                + Catat Sesi Pertama
              </button>
            )}
          </div>
        )}
      </div>

      {/* Hub Grid ("Lanjut jelajahi Wrapped-mu") */}
      <div className="pw-thermal-stage rounded-3xl border border-zinc-800/90 p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h3 className="text-lg font-extrabold text-white">
              Lanjut jelajahi Wrapped-mu
            </h3>
            <p className="text-xs text-zinc-400">
              Ketuk kartu mana saja untuk langsung melompat ke slide story-nya.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openStoryAt('pack-rip')}
            className="px-3.5 py-1.5 rounded-xl bg-zinc-900/90 border border-fuchsia-400/40 text-xs font-bold text-fuchsia-200 hover:bg-fuchsia-500/20 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            Buka Paket Kartu 3D
          </button>
        </div>

        <div
          data-testid="wrapped-hub-grid"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5"
        >
          {hubCards.map((card, idx) => (
            <button
              key={card.slideId}
              type="button"
              data-testid={`wrapped-hub-card-${card.slideId}`}
              onClick={() => openStoryAt(card.slideId)}
              style={card.accentStyle}
              className="group relative aspect-[3/4] rounded-2xl border border-zinc-800 hover:border-zinc-500 p-4 flex flex-col justify-between text-left overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-300 bg-black/50 px-2 py-0.5 rounded-md border border-zinc-700/60">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <Play className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white transition" />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-zinc-300 truncate">
                  {card.eyebrow}
                </div>
                <div className="text-base sm:text-lg font-black leading-tight text-white group-hover:text-cyan-200 transition">
                  {card.title}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Fullscreen Interactive Story Player Portal */}
      {storyOpen &&
        createPortal(
          <div
            data-testid="wrapped-story-player"
            className="fixed inset-0 z-[70] bg-black/90 backdrop-blur-xl flex items-center justify-center sm:p-4 select-none"
          >
            {/* Desktop prev arrow */}
            <button
              type="button"
              aria-label="Slide sebelumnya"
              disabled={slideIndex === 0}
              onClick={goPrevSlide}
              className="hidden md:flex w-11 h-11 rounded-full bg-zinc-900/90 border border-zinc-700 text-white items-center justify-center hover:bg-zinc-800 disabled:opacity-30 cursor-pointer mr-4 transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            {/* 9:16 Story Viewport */}
            <div
              onTouchStart={(e) => {
                touchStartXRef.current = e.changedTouches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startX = touchStartXRef.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                touchStartXRef.current = null;
                if (startX === null || endX === null) return;
                const delta = endX - startX;
                if (delta < -50) goNextSlide();
                else if (delta > 50) goPrevSlide();
              }}
              className="pw-thermal-stage relative w-full h-full sm:w-[430px] sm:h-[min(90dvh,820px)] sm:rounded-[28px] border-0 sm:border sm:border-zinc-700/80 shadow-2xl flex flex-col justify-between p-4 sm:p-5"
            >
              <div className="absolute inset-0 overflow-hidden rounded-[inherit] pointer-events-none">
                <div className="pw-blob-a" />
                <div className="pw-blob-b" />
              </div>

              {/* Top Progress Segments + Chrome Controls */}
              <div className="relative z-20 shrink-0 space-y-3">
                <div className="grid grid-cols-11 gap-1">
                  {SLIDE_ORDER.map((sid, idx) => (
                    <button
                      key={sid}
                      type="button"
                      aria-label={`Slide ${idx + 1}`}
                      onClick={() => openStoryAt(sid)}
                      className="h-1.5 rounded-full overflow-hidden bg-zinc-700/70 cursor-pointer"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          idx < slideIndex
                            ? 'w-full bg-white'
                            : idx === slideIndex
                              ? 'w-full bg-gradient-to-r from-cyan-300 via-rose-400 to-amber-300'
                              : 'w-0 bg-transparent'
                        }`}
                      />
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-black/50 border border-zinc-700 text-[11px] font-black tracking-wide text-white">
                      PHILIA WRAPPED {summary.year}
                    </span>
                    <span className="text-[11px] font-mono text-zinc-300">
                      {slideIndex + 1}/{SLIDE_ORDER.length}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPaused((p) => !p)}
                      aria-label={paused ? 'Lanjutkan' : 'Jeda'}
                      className="w-8 h-8 rounded-full bg-black/50 border border-zinc-700 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      {paused ? (
                        <Play className="w-3.5 h-3.5" />
                      ) : (
                        <Pause className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Nyalakan musik' : 'Matikan musik'}
                      className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${
                        muted
                          ? 'bg-black/50 border-zinc-700 text-zinc-300'
                          : 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                      }`}
                    >
                      {muted ? (
                        <VolumeX className="w-3.5 h-3.5" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStoryOpen(false)}
                      aria-label="Tutup Wrapped"
                      className="w-8 h-8 rounded-full bg-black/50 border border-zinc-700 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Active Slide Body */}
              <div
                key={activeSlideId}
                className="pw-slide-enter relative z-20 flex-1 min-h-0 flex flex-col justify-center py-3 overflow-y-auto"
              >
                {activeSlideId === 'intro' && (
                  <div className="space-y-6 text-center px-2">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/50 border border-cyan-400/40 text-xs font-bold text-cyan-200 mx-auto">
                      <Sparkles className="w-3.5 h-3.5" />
                      Ayo mulai dari titik paling awal
                    </div>

                    <div className="space-y-2">
                      <div className="text-3xl sm:text-4xl font-black text-rose-400 tracking-tight">
                        {summary.firstLog.dateFormatted}
                      </div>
                      <p className="text-xs text-zinc-300">
                        Hari pertama tercatat di {summary.periodLabel} bersama:
                      </p>
                      <div className="mx-auto max-w-xs p-3.5 rounded-2xl bg-black/55 border border-zinc-700/80 text-sm font-extrabold text-white">
                        {summary.firstLog.title}
                        <div className="text-[11px] font-medium text-cyan-300 mt-0.5">
                          {summary.firstLog.categoryLabel}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div className="p-3.5 rounded-2xl bg-black/50 border border-zinc-800">
                        <div className="text-2xl font-black text-white">
                          {summary.totalSessions}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Total Sesi Dicatat
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/50 border border-zinc-800">
                        <div className="text-2xl font-black text-amber-300">
                          {summary.activeDays}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Hari Aktif Belajar
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'minutes' && (
                  <div className="space-y-5 text-center px-2">
                    <div className="text-xs font-extrabold uppercase tracking-widest text-lime-300">
                      {minutesMilestoneLabel}
                    </div>
                    <div className="space-y-1">
                      <div className="text-6xl sm:text-7xl font-black tracking-tight tabular-nums text-lime-200 drop-shadow">
                        {animatedMinutes.toLocaleString('id-ID')}
                      </div>
                      <div className="text-xl font-extrabold text-white">
                        menit immersion
                      </div>
                      <div className="text-xs text-zinc-300">
                        atau sekitar{' '}
                        <strong className="text-cyan-300">
                          {summary.totalHours} jam
                        </strong>{' '}
                        mengasah telinga &amp; mata
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-lg font-black text-white">
                          ~{summary.animeEpisodesEq} eps
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Setara episode anime 24 mnt
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-lg font-black text-rose-300">
                          +{summary.totalXp.toLocaleString('id-ID')} EXP
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Level {summary.levelInfo.level} •{' '}
                          {summary.levelInfo.title}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'quiz' && (
                  <div className="space-y-5 text-center px-2">
                    <div className="space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-widest text-indigo-300">
                        Tebak Usia Jiwa Immersion
                      </div>
                      <h3 className="text-2xl font-black text-white leading-tight">
                        {quizChoice
                          ? 'Usia selera immersion-mu adalah...'
                          : 'Kira-kira seberapa matang ritme belajarmu?'}
                      </h3>
                    </div>

                    {quizChoice ? (
                      <div className="pw-card-reveal space-y-4">
                        <div className="text-7xl font-black tabular-nums text-indigo-300">
                          {animatedAge}
                        </div>
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/25 border border-indigo-400/40 text-xs font-bold text-indigo-200">
                          {quizChoice === summary.immersionAge.quizAnswer
                            ? `Tebakanmu tepat: ${summary.immersionAge.quizAnswer}!`
                            : `Profil asli kamu: ${summary.immersionAge.quizAnswer}`}
                        </div>
                        <p className="text-xs text-zinc-300 leading-relaxed max-w-xs mx-auto">
                          {summary.immersionAge.explanation}
                        </p>
                        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-black/55 border border-zinc-800 text-xs font-bold text-amber-300">
                          <Flame className="w-4 h-4" />
                          Rekor streak terbaik: {summary.longestStreak} hari
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-w-xs mx-auto w-full pt-2">
                        {summary.immersionAge.quizOptions.map((option) => (
                          <button
                            key={option}
                            type="button"
                            data-testid={`wrapped-quiz-option`}
                            onClick={() => {
                              setQuizChoice(option);
                              audioRef.current?.playReveal();
                            }}
                            className="w-full py-3 px-4 rounded-2xl bg-black/55 hover:bg-indigo-500/30 border border-zinc-700 hover:border-indigo-400 text-sm font-extrabold text-white transition cursor-pointer"
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeSlideId === 'categories' && (
                  <div className="space-y-4 px-1">
                    <div className="text-center space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-widest text-rose-300">
                        Kamu menjelajahi {summary.categoriesExplored} kategori
                      </div>
                      <h3 className="text-xl font-black text-white">
                        {summary.persona.title}
                      </h3>
                      <p className="text-xs text-zinc-300">
                        {summary.persona.subtitle}
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-1">
                      {summary.topCategories.map((cat, idx) => (
                        <div
                          key={cat.id}
                          className="p-2.5 rounded-2xl bg-black/55 border border-zinc-800 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span className="text-white">
                              #{idx + 1} {cat.label}
                            </span>
                            <span className="font-mono text-cyan-300">
                              {cat.minutes.toLocaleString('id-ID')}m ({cat.pct}
                              %)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-700"
                              style={{
                                width: `${cat.pct}%`,
                                backgroundColor: cat.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-3 rounded-2xl bg-black/55 border border-zinc-800 text-[11px] text-zinc-300 flex items-center justify-between">
                      <span>Listening {summary.listeningPct}%</span>
                      <span>•</span>
                      <span>Reading {summary.readingPct}%</span>
                      <span>•</span>
                      <span>Study {summary.studyPct}%</span>
                    </div>
                  </div>
                )}

                {activeSlideId === 'reading' && (
                  <div className="space-y-4 px-1 text-center">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 border border-cyan-400/40 text-xs font-bold text-cyan-200 mx-auto">
                      <BookOpen className="w-3.5 h-3.5" />
                      Rekor Baca &amp; Sentence Mining
                    </div>

                    <div>
                      <div className="text-4xl sm:text-5xl font-black font-mono text-white tabular-nums">
                        {summary.totalChars.toLocaleString('id-ID')}
                      </div>
                      <div className="text-sm font-bold text-cyan-300 mt-1">
                        karakter Jepang dibaca
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div className="p-3 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">
                          Perkiraan Kata
                        </div>
                        <div className="text-lg font-black font-mono text-white">
                          ~{summary.totalWords.toLocaleString('id-ID')}
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">
                          Kecepatan Rata-rata
                        </div>
                        <div className="text-lg font-black font-mono text-lime-300">
                          {summary.avgCharsPerHour.toLocaleString('id-ID')}{' '}
                          <span className="text-xs">kar/j</span>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">
                          Halaman &amp; LN
                        </div>
                        <div className="text-lg font-black font-mono text-amber-300">
                          {summary.totalPages} hal • {summary.lightNovelsEq} LN
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-[10px] font-bold uppercase text-zinc-400">
                          Kartu Anki Ditambang
                        </div>
                        <div className="text-lg font-black font-mono text-rose-300">
                          +{summary.totalCards.toLocaleString('id-ID')} kartu
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'top-media' && (
                  <div className="space-y-4 px-1">
                    <div className="text-center space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                        Dari {summary.uniqueTitlesCount} judul yang kamu ikuti
                      </div>
                      <h3 className="text-xl font-black text-white">
                        Media Teratas Kamu
                      </h3>
                    </div>

                    {summary.topMedia[0] && (
                      <div className="p-3.5 rounded-2xl bg-gradient-to-br from-rose-500/25 via-black/60 to-amber-500/20 border border-rose-400/40 flex items-center gap-3.5">
                        <MediaCover
                          title={summary.topMedia[0].title}
                          category={summary.topMedia[0].category}
                          className="w-14 h-20 rounded-xl shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400 text-zinc-950 text-[10px] font-black">
                            <Trophy className="w-3 h-3" /> #1 JUARA
                          </span>
                          <div className="text-base font-black text-white truncate mt-1">
                            {summary.topMedia[0].title}
                          </div>
                          <div className="text-xs font-mono text-cyan-200 mt-0.5">
                            {summary.topMedia[0].minutes.toLocaleString('id-ID')}{' '}
                            menit • {summary.topMedia[0].sharePct}% waktu
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="space-y-2">
                      {summary.topMedia.slice(1, 5).map((item) => (
                        <div
                          key={`${item.category}-${item.title}`}
                          className="p-2.5 rounded-xl bg-black/55 border border-zinc-800 flex items-center gap-3"
                        >
                          <span className="w-6 text-center font-mono text-xs font-black text-zinc-400">
                            #{item.rank}
                          </span>
                          <MediaCover
                            title={item.title}
                            category={item.category}
                            className="w-8 h-11 rounded-md shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-extrabold text-white truncate">
                              {item.title}
                            </div>
                            <div className="text-[11px] text-zinc-400">
                              {item.categoryLabel} • {item.minutes}m
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeSlideId === 'pack-rip' && (
                  <div className="space-y-4 px-1 text-center">
                    <div className="text-[11px] font-bold uppercase tracking-widest text-fuchsia-300">
                      Paket Kartu Koleksi #{summary.year}
                    </div>

                    {(packStage === 'sealed' || packStage === 'ripping') && (
                      <div className="flex flex-col items-center space-y-4">
                        <div className="w-64 rounded-3xl overflow-hidden border-2 border-zinc-300/60 shadow-2xl">
                          {/* Tear Strip */}
                          <div
                            className={`h-8 pw-holo-foil border-b-2 border-dashed border-zinc-900/50 flex items-center justify-center text-[10px] font-black tracking-widest text-zinc-900 ${
                              packStage === 'ripping'
                                ? 'pw-pack-strip-ripped'
                                : ''
                            }`}
                          >
                            ✂ SOBEK DI SINI ✂
                          </div>
                          {/* Booster Pack Body */}
                          <div className="pw-holo-foil p-6 h-72 flex flex-col justify-between text-left text-zinc-950">
                            <div className="flex items-start justify-between">
                              <span className="px-2 py-0.5 rounded bg-zinc-950 text-white text-[10px] font-black">
                                5 KARTU #1–5
                              </span>
                              <span className="text-[10px] font-mono font-black tracking-widest">
                                PHILIA EDITION
                              </span>
                            </div>
                            <div>
                              <div className="text-3xl font-black leading-none tracking-tight">
                                Media &amp; App Teratasmu
                              </div>
                              <p className="text-xs font-bold text-zinc-800 mt-2">
                                Edisi kolektor holografik khusus pencapaianmu!
                              </p>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="wrapped-rip-pack-btn"
                          onClick={handleRipPack}
                          disabled={packStage === 'ripping'}
                          className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-fuchsia-400 via-cyan-300 to-amber-300 text-zinc-950 font-black text-xs shadow-lg hover:brightness-110 cursor-pointer"
                        >
                          {packStage === 'ripping'
                            ? 'Membuka Paket...'
                            : 'Sobek Paket Kartu'}
                        </button>
                      </div>
                    )}

                    {packStage === 'deck' && currentCard && (
                      <div
                        data-testid="wrapped-pack-deck"
                        className="pw-card-reveal flex flex-col items-center space-y-3"
                      >
                        <div
                          onClick={() => {
                            setCardFlipped((f) => !f);
                            audioRef.current?.playCardFlip();
                          }}
                          className="pw-perspective w-64 h-80 cursor-pointer"
                        >
                          <div
                            className={`pw-card-inner ${
                              cardFlipped ? 'is-flipped' : ''
                            }`}
                          >
                            {/* Front Face */}
                            <div className="pw-card-face rounded-3xl p-4 bg-gradient-to-br from-zinc-900 via-zinc-950 to-zinc-900 border-2 border-cyan-300/60 shadow-2xl flex flex-col justify-between text-left">
                              <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-md bg-gradient-to-r from-amber-300 to-rose-400 text-zinc-950 text-[10px] font-black">
                                  #{currentCard.rank} • {currentCard.rarity}
                                </span>
                                <span className="text-[11px] font-mono text-cyan-300">
                                  {currentCard.sharePct}% share
                                </span>
                              </div>

                              <div className="flex flex-col items-center my-auto">
                                {currentCard.kind === 'app' &&
                                currentCard.appId ? (
                                  <AppIcon
                                    processName={currentCard.appId}
                                    title={currentCard.title}
                                    sizeClass="w-20 h-20"
                                    roundedClass="rounded-2xl"
                                  />
                                ) : (
                                  <MediaCover
                                    title={currentCard.title}
                                    category={currentCard.category}
                                    className="w-24 h-32 rounded-2xl shadow-xl"
                                  />
                                )}
                              </div>

                              <div>
                                <div className="text-[10px] text-zinc-400">
                                  {currentCard.subtitle}
                                </div>
                                <div className="text-base font-black text-white truncate">
                                  {currentCard.title}
                                </div>
                                <div className="text-xs font-mono text-amber-300 mt-0.5">
                                  {currentCard.statPrimary}
                                </div>
                              </div>
                            </div>

                            {/* Back Face */}
                            <div className="pw-card-face pw-card-back rounded-3xl p-5 pw-holo-foil text-zinc-950 flex flex-col justify-between text-left border-2 border-white/80">
                              <div className="text-[11px] font-black uppercase tracking-wider">
                                STATS KARTU #{currentCard.rank}
                              </div>
                              <div className="space-y-2">
                                <div className="text-lg font-black leading-tight">
                                  {currentCard.title}
                                </div>
                                <p className="text-xs font-bold text-zinc-900">
                                  {currentCard.funFact}
                                </p>
                                <div className="p-2.5 rounded-xl bg-black/15 text-xs font-extrabold">
                                  {currentCard.statSecondary}
                                </div>
                              </div>
                              <div className="text-[10px] font-mono font-bold">
                                KETUK UNTUK BALIK LAGI
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="text-[11px] text-zinc-400">
                          Ketuk kartu untuk membalik ({packDeckIdx + 1}/
                          {summary.collectibleDeck.length})
                        </div>

                        <button
                          type="button"
                          data-testid="wrapped-next-card-btn"
                          onClick={handleNextCollectible}
                          className="px-4 py-2 rounded-xl bg-white/[0.14] hover:bg-white/[0.22] border border-zinc-600 text-xs font-extrabold text-white cursor-pointer"
                        >
                          {packDeckIdx < summary.collectibleDeck.length - 1
                            ? 'Kartu Berikutnya →'
                            : 'Lihat Semua 5 Kartu ✨'}
                        </button>
                      </div>
                    )}

                    {packStage === 'grid' && (
                      <div
                        data-testid="wrapped-pack-grid"
                        className="pw-card-reveal space-y-2.5"
                      >
                        {summary.collectibleDeck.map((card) => (
                          <div
                            key={`${card.rank}-${card.title}`}
                            className="p-2.5 rounded-2xl bg-black/55 border border-zinc-800 flex items-center gap-3 text-left"
                          >
                            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-amber-300 to-rose-400 text-zinc-950 font-black text-xs flex items-center justify-center shrink-0">
                              #{card.rank}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-extrabold text-white truncate">
                                {card.title}
                              </div>
                              <div className="text-[10px] text-zinc-400">
                                {card.statPrimary} • {card.rarity}
                              </div>
                            </div>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setPackStage('sealed');
                            setPackDeckIdx(0);
                          }}
                          className="text-[11px] font-bold text-cyan-300 hover:underline cursor-pointer"
                        >
                          Sobek ulang paket
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeSlideId === 'atmosphere' && (
                  <div className="space-y-5 text-center px-2">
                    <div className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                      Lokasi &amp; Suasana Immersion-mu
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                      {summary.atmosphere.locationTitle}
                    </h3>
                    <p className="text-xs text-zinc-300 max-w-xs mx-auto leading-relaxed">
                      {summary.atmosphere.locationSubtitle}
                    </p>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-[10px] uppercase text-zinc-400 font-bold">
                          Hari Paling Rajin
                        </div>
                        <div className="text-lg font-black text-cyan-300 mt-0.5">
                          {summary.atmosphere.peakDayName}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800">
                        <div className="text-[10px] uppercase text-zinc-400 font-bold">
                          Jam Favorit
                        </div>
                        <div className="text-lg font-black text-rose-300 mt-0.5">
                          {summary.atmosphere.peakHourLabel}
                        </div>
                      </div>
                    </div>

                    {summary.atmosphere.favoriteApp && (
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800 flex items-center gap-3 text-left max-w-xs mx-auto">
                        <AppIcon
                          processName={summary.atmosphere.favoriteApp.id}
                          title={summary.atmosphere.favoriteApp.label}
                          sizeClass="w-11 h-11"
                          roundedClass="rounded-xl"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase text-zinc-400">
                            Alat Tempur Utama
                          </div>
                          <div className="text-sm font-black text-white truncate">
                            {summary.atmosphere.favoriteApp.label}
                          </div>
                          <div className="text-[11px] text-emerald-300">
                            {summary.atmosphere.favoriteApp.minutes.toLocaleString(
                              'id-ID'
                            )}{' '}
                            menit ({summary.atmosphere.favoriteApp.sessions}{' '}
                            sesi)
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeSlideId === 'twin' && (
                  <div className="space-y-4 text-center px-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/50 border border-emerald-400/40 text-xs font-bold text-emerald-200 mx-auto">
                      <Users className="w-3.5 h-3.5" />
                      Kembaran Komunitas
                    </div>

                    {/* Dual Orbit Avatars */}
                    <div className="flex items-center justify-center gap-3 py-2">
                      <UserAvatar
                        name={summary.userName}
                        avatarUrl={summary.avatarUrl}
                        frame={avatarFrame}
                        sizeClass="w-16 h-16"
                        textSizeClass="text-lg"
                        ringClass="border-2 border-cyan-300"
                      />
                      <div className="px-3 py-1 rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 text-zinc-950 font-black text-xs">
                        {summary.communityTwin.similarityPct}% COCOK
                      </div>
                      <UserAvatar
                        name={summary.communityTwin.name}
                        avatarUrl={summary.communityTwin.avatarUrl}
                        sizeClass="w-16 h-16"
                        textSizeClass="text-lg"
                        ringClass="border-2 border-rose-400"
                      />
                    </div>

                    <div>
                      <div className="text-xl font-black text-white">
                        {summary.communityTwin.name}
                      </div>
                      <div className="text-xs text-zinc-400">
                        @{summary.communityTwin.username} •{' '}
                        {summary.communityTwin.locationLabel} •{' '}
                        {summary.communityTwin.stageCode}
                      </div>
                    </div>

                    <p className="text-xs text-zinc-300 max-w-xs mx-auto">
                      {summary.communityTwin.sharedHabitText}
                    </p>

                    <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800 text-left space-y-1">
                      <div className="text-[10px] font-bold uppercase text-cyan-300">
                        Dari Koleksi Kembaranmu
                      </div>
                      <div className="text-sm font-black text-white">
                        {summary.communityTwin.recommendationTitle}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {summary.communityTwin.recommendationNote}
                      </div>
                      {!summary.communityTwin.isVirtual &&
                        summary.communityTwin.id &&
                        onInspectMember && (
                          <button
                            type="button"
                            onClick={() => {
                              setStoryOpen(false);
                              onInspectMember(summary.communityTwin.id!);
                            }}
                            className="mt-1.5 text-[11px] font-bold text-rose-300 hover:underline cursor-pointer"
                          >
                            Lihat Profil di Leaderboard →
                          </button>
                        )}
                    </div>
                  </div>
                )}

                {activeSlideId === 'time-machine' && (
                  <div className="space-y-4 px-1">
                    <div className="text-center space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-widest text-indigo-300">
                        Mesin Waktu Bulanan {summary.year}
                      </div>
                      <h3 className="text-xl font-black text-white">
                        Puncak di Bulan {summary.atmosphere.peakMonthName}
                      </h3>
                      <p className="text-xs text-zinc-300">
                        {summary.atmosphere.peakMonthMinutes.toLocaleString(
                          'id-ID'
                        )}{' '}
                        menit penuh fokus!
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-black/55 border border-zinc-800">
                      <div className="h-40 flex items-end justify-between gap-1.5">
                        {summary.monthlyJourney.map((pt) => {
                          const hPct = Math.max(
                            8,
                            Math.round((pt.minutes / maxMonthMinutes) * 100)
                          );
                          return (
                            <div
                              key={pt.key}
                              className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                            >
                              <div
                                title={`${pt.label}: ${pt.minutes} menit`}
                                className={`w-full rounded-t-md transition-all duration-700 ${
                                  pt.isPeak
                                    ? 'bg-gradient-to-t from-rose-500 via-amber-400 to-cyan-300 shadow-lg'
                                    : pt.minutes > 0
                                      ? 'bg-cyan-400/60'
                                      : 'bg-zinc-800'
                                }`}
                                style={{ height: `${hPct}%` }}
                              />
                              <span
                                className={`text-[9px] font-mono ${
                                  pt.isPeak
                                    ? 'text-amber-300 font-black'
                                    : 'text-zinc-400'
                                }`}
                              >
                                {pt.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-black/55 border border-zinc-800 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-zinc-300">
                          Progres {summary.stageInfo.label}
                        </span>
                        <span className="text-cyan-300 font-mono">
                          {summary.stageInfo.progressPct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-rose-400 to-amber-300"
                          style={{ width: `${summary.stageInfo.progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'summary' && (
                  <div className="space-y-3.5 px-1">
                    {/* Preview Poster Card */}
                    <div
                      data-testid="wrapped-summary-poster"
                      style={{
                        backgroundColor: WRAPPED_CARD_THEMES[cardTheme].bg,
                      }}
                      className="relative overflow-hidden rounded-2xl border border-zinc-700 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono font-bold text-zinc-400">
                          PHILIA WRAPPED {summary.year}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/50 text-cyan-300 border border-zinc-700">
                          {summary.jlptLevel}
                        </span>
                      </div>

                      <div>
                        <div className="text-xl font-black text-white truncate">
                          {summary.userName}
                        </div>
                        <div className="text-[11px] text-zinc-300">
                          {summary.persona.title}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="p-2 rounded-xl bg-black/55 border border-zinc-800">
                          <div className="text-sm font-black text-white">
                            {summary.totalHours}j
                          </div>
                          <div className="text-[9px] text-zinc-400">Durasi</div>
                        </div>
                        <div className="p-2 rounded-xl bg-black/55 border border-zinc-800">
                          <div className="text-sm font-black text-amber-300">
                            {summary.longestStreak}h
                          </div>
                          <div className="text-[9px] text-zinc-400">Streak</div>
                        </div>
                        <div className="p-2 rounded-xl bg-black/55 border border-zinc-800">
                          <div className="text-sm font-black text-cyan-300">
                            {(summary.totalChars / 1000).toFixed(1)}k
                          </div>
                          <div className="text-[9px] text-zinc-400">
                            Kar JP
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1 pt-1">
                        {summary.topMedia.slice(0, 3).map((m) => (
                          <div
                            key={`${m.rank}-${m.title}`}
                            className="flex items-center justify-between text-[11px]"
                          >
                            <span className="text-zinc-200 font-bold truncate max-w-[210px]">
                              #{m.rank} {m.title}
                            </span>
                            <span className="font-mono text-zinc-400">
                              {m.minutes}m
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Theme & Export Size Pickers */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        {(Object.keys(WRAPPED_CARD_THEMES) as WrappedCardTheme[]).map(
                          (tKey) => (
                            <button
                              key={tKey}
                              type="button"
                              onClick={() => setCardTheme(tKey)}
                              title={WRAPPED_CARD_THEMES[tKey].label}
                              className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                                cardTheme === tKey
                                  ? 'border-white scale-110'
                                  : 'border-zinc-700 opacity-75'
                              }`}
                              style={{
                                background: WRAPPED_CARD_THEMES[tKey].accent,
                              }}
                            />
                          )
                        )}
                      </div>

                      <div className="flex items-center gap-1 rounded-xl bg-black/55 border border-zinc-800 p-0.5">
                        {(['story', 'wide'] as const).map((fmt) => (
                          <button
                            key={fmt}
                            type="button"
                            onClick={() => setExportFormat(fmt)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                              exportFormat === fmt
                                ? 'bg-zinc-700 text-white'
                                : 'text-zinc-400'
                            }`}
                          >
                            {fmt === 'story' ? '9:16' : '16:9'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Download & Share Buttons */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        data-testid="wrapped-download-png-btn"
                        disabled={exportingPng}
                        onClick={() => void handleDownloadPng()}
                        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-rose-500 to-amber-400 text-zinc-950 font-black text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {exportingPng ? 'Menyiapkan...' : 'Unduh PNG'}
                      </button>

                      <button
                        type="button"
                        data-testid="wrapped-copy-share-btn"
                        onClick={() => void handleCopyShare()}
                        className="py-2.5 px-3 rounded-xl bg-black/60 hover:bg-zinc-800 border border-zinc-700 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiedSummary ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedSummary ? 'Disalin!' : 'Salin Ringkasan'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Navigation Footer */}
              <div className="relative z-20 shrink-0 flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                <button
                  type="button"
                  disabled={slideIndex === 0}
                  onClick={goPrevSlide}
                  className="px-3 py-2 rounded-xl bg-black/50 border border-zinc-800 text-xs font-bold text-zinc-300 hover:text-white disabled:opacity-35 inline-flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Sebelumnya
                </button>

                {slideIndex < SLIDE_ORDER.length - 1 ? (
                  <button
                    type="button"
                    data-testid="wrapped-next-slide-btn"
                    onClick={goNextSlide}
                    className="px-4 py-2 rounded-xl bg-white/[0.15] hover:bg-white/[0.24] border border-zinc-600 text-xs font-extrabold text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    Berikutnya
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => openStoryAt('intro')}
                    className="px-4 py-2 rounded-xl bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-400/50 text-xs font-extrabold text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Putar Ulang
                  </button>
                )}
              </div>
            </div>

            {/* Desktop next arrow */}
            <button
              type="button"
              aria-label="Slide berikutnya"
              disabled={slideIndex >= SLIDE_ORDER.length - 1}
              onClick={goNextSlide}
              className="hidden md:flex w-11 h-11 rounded-full bg-zinc-900/90 border border-zinc-700 text-white items-center justify-center hover:bg-zinc-800 disabled:opacity-30 cursor-pointer ml-4 transition"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
