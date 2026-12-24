import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Disc3,
  Download,
  Flame,
  Layers,

  Pause,
  Play,
  RotateCcw,
  SkipForward,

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
import { PhiliaLogo } from './PhiliaLogo';
import { UserAvatar } from './UserAvatar';
import { WrappedHubThumb } from './WrappedHubThumb';
import {
  WrappedThermalCanvas,
  type ThermalCanvasMode,
} from './WrappedThermalCanvas';
import { WrappedAudioEngine } from '../lib/wrappedAudio';
import { createWheelStepGate } from '../lib/wheelStepGate';
import {
  loadAppearanceSettings,
  subscribeAppearanceChanges,
} from '../lib/appearance';
import {
  pickTrackForWrappedCue,
  resolveWrappedSoundtracks,
  WrappedSoundtrackPlayer,
  type WrappedSoundtrackTrack,
} from '../lib/wrappedSoundtrack';
import {
  buildWrappedShareText,
  computePhiliaWrapped,
  exportWrappedCardPng,
  WRAPPED_CARD_THEMES,
  WRAPPED_VISUAL_STYLES,
  type WrappedCardTheme,
  type WrappedPeriod,
  type WrappedSlideId,
  type WrappedSummary,
  type WrappedVisualStyle,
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

const SLIDE_SHADER_MODE: Record<WrappedSlideId, ThermalCanvasMode> = {
  intro: 'waves',
  minutes: 'arc',
  quiz: 'rings',
  categories: 'prism',
  reading: 'waves',
  'top-media': 'prism',
  'pack-rip': 'waves',
  atmosphere: 'rings',
  twin: 'orbit',
  'time-machine': 'warp',
  summary: 'arc',
};

const WRAPPED_STYLE_STORAGE_KEY = 'philia_wrapped_style_v2';
const VALID_VISUAL_STYLES: WrappedVisualStyle[] = [
  'ocean',
  'glacier',
  'horizon',
  'twilight',
  'silver',
];

function loadVisualStyle(): WrappedVisualStyle {
  try {
    const raw = window.localStorage.getItem(
      WRAPPED_STYLE_STORAGE_KEY
    ) as WrappedVisualStyle | null;
    return raw && VALID_VISUAL_STYLES.includes(raw) ? raw : 'ocean';
  } catch {
    return 'ocean';
  }
}

function loadSeenSlides(userId: string): WrappedSlideId[] {
  try {
    const raw = window.localStorage.getItem(
      `philia_wrapped_seen_v1_${userId || 'anon'}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is WrappedSlideId =>
          SLIDE_ORDER.includes(x as WrappedSlideId)
        )
      : [];
  } catch {
    return [];
  }
}

function saveSeenSlides(userId: string, slides: WrappedSlideId[]): void {
  try {
    window.localStorage.setItem(
      `philia_wrapped_seen_v1_${userId || 'anon'}`,
      JSON.stringify(slides)
    );
  } catch {
    // ignore storage errors
  }
}

function useAnimatedNumber(
  target: number,
  active: boolean,
  durationMs = 1250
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

const LIGHT_HERO_THEMES: Record<
  WrappedVisualStyle,
  {
    baseBg: string;
    blobA: string;
    blobB: string;
    blobC: string;
    highlightText: string;
    borderColor: string;
  }
> = {
  ocean: {
    baseBg: 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 45%, #ecfeff 100%)',
    blobA: 'rgba(14, 165, 233, 0.42)',
    blobB: 'rgba(45, 212, 191, 0.36)',
    blobC: 'rgba(99, 102, 241, 0.28)',
    highlightText: '#0369a1',
    borderColor: 'rgba(125, 211, 252, 0.6)',
  },
  glacier: {
    baseBg: 'linear-gradient(135deg, #eff6ff 0%, #e0f2fe 48%, #ede9fe 100%)',
    blobA: 'rgba(37, 99, 235, 0.36)',
    blobB: 'rgba(56, 189, 248, 0.42)',
    blobC: 'rgba(167, 139, 250, 0.38)',
    highlightText: '#1d4ed8',
    borderColor: 'rgba(147, 197, 253, 0.65)',
  },
  horizon: {
    baseBg: 'linear-gradient(135deg, #f0fdfa 0%, #e6fffa 48%, #fff1eb 100%)',
    blobA: 'rgba(20, 184, 166, 0.40)',
    blobB: 'rgba(251, 146, 60, 0.32)',
    blobC: 'rgba(56, 189, 248, 0.30)',
    highlightText: '#0f766e',
    borderColor: 'rgba(94, 234, 212, 0.6)',
  },
  twilight: {
    baseBg: 'linear-gradient(135deg, #eef2ff 0%, #e0e7ff 48%, #ecfeff 100%)',
    blobA: 'rgba(99, 102, 241, 0.38)',
    blobB: 'rgba(34, 211, 238, 0.34)',
    blobC: 'rgba(168, 85, 247, 0.30)',
    highlightText: '#4338ca',
    borderColor: 'rgba(165, 180, 252, 0.65)',
  },
  silver: {
    baseBg: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 52%, #f1f5f9 100%)',
    blobA: 'rgba(100, 116, 139, 0.28)',
    blobB: 'rgba(56, 189, 248, 0.24)',
    blobC: 'rgba(148, 163, 184, 0.32)',
    highlightText: '#334155',
    borderColor: 'rgba(203, 213, 225, 0.9)',
  },
};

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
  const [appearance, setAppearance] = useState(loadAppearanceSettings);
  useEffect(() => subscribeAppearanceChanges(setAppearance), []);
  const isDark = Boolean(appearance.darkMode);

  const [period, setPeriod] = useState<WrappedPeriod>('year');
  const [forceSample, setForceSample] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [viewportMode] = useState<'cinema' | 'phone'>(
    'cinema'
  );
  const [slideIndex, setSlideIndex] = useState(0);
  const [navDirection, setNavDirection] = useState<'next' | 'prev'>('next');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const [visualStyle, setVisualStyle] = useState<WrappedVisualStyle>(() =>
    loadVisualStyle()
  );
  const [cardTheme, setCardTheme] = useState<WrappedCardTheme>(() =>
    loadVisualStyle()
  );
  // Warna teks mengikuti preset tema aktif (bukan putih polos)
  const wrappedPalette =
    WRAPPED_CARD_THEMES[cardTheme] || WRAPPED_VISUAL_STYLES.ocean;

  const selectVisualStyle = (nextStyle: WrappedVisualStyle) => {
    setVisualStyle(nextStyle);
    setCardTheme(nextStyle);
    try {
      window.localStorage.setItem(WRAPPED_STYLE_STORAGE_KEY, nextStyle);
    } catch {
      // ignore storage errors
    }
  };
  const [exportFormat, setExportFormat] = useState<'story' | 'wide'>(() => {
    if (typeof window === 'undefined') return 'wide';
    return window.innerWidth < 768 || window.innerHeight > window.innerWidth
      ? 'story'
      : 'wide';
  });
  const exportFormatManualRef = useRef(false);
  useEffect(() => {
    const syncFormat = () => {
      if (exportFormatManualRef.current) return;
      const next: 'story' | 'wide' =
        window.innerWidth < 768 || window.innerHeight > window.innerWidth
          ? 'story'
          : 'wide';
      setExportFormat(next);
    };
    window.addEventListener('resize', syncFormat);
    window.addEventListener('orientationchange', syncFormat);
    return () => {
      window.removeEventListener('resize', syncFormat);
      window.removeEventListener('orientationchange', syncFormat);
    };
  }, []);
  const [exportingPng, setExportingPng] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [seenSlides, setSeenSlides] = useState<WrappedSlideId[]>(() =>
    loadSeenSlides(userId)
  );

  // Personalized soundtrack state
  const [soundtracks, setSoundtracks] = useState<WrappedSoundtrackTrack[]>([]);
  const [currentTrack, setCurrentTrack] =
    useState<WrappedSoundtrackTrack | null>(null);
  const [loadingSoundtracks, setLoadingSoundtracks] = useState(false);
  const [trackCueLabel, setTrackCueLabel] = useState<string>('Lagu Andalanmu');
  const [spotlightMediaTitle, setSpotlightMediaTitle] = useState<string | null>(
    null
  );

  // Interactive slide states
  const [quizChoice, setQuizChoice] = useState<string | null>(null);
  const [slotAge, setSlotAge] = useState<number | null>(null);
  const [packStage, setPackStage] = useState<
    'sealed' | 'ripping' | 'deck' | 'grid'
  >('sealed');
  const [packDeckIdx, setPackDeckIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });

  const sfxEngineRef = useRef<WrappedAudioEngine | null>(null);
  const trackPlayerRef = useRef<WrappedSoundtrackPlayer | null>(null);
  const manualTrackLockRef = useRef<boolean>(false);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const wrappedWheelGateRef = useRef(
    createWheelStepGate({
      triggerThresholdPx: 24,
      minTurnIntervalMs: 520,
      gestureQuietMs: 220,
    })
  );

  useEffect(() => {
    setSeenSlides(loadSeenSlides(userId));
  }, [userId]);

  useEffect(() => {
    const sfx = new WrappedAudioEngine();
    const player = new WrappedSoundtrackPlayer();
    const unsub = player.onTrackChange((track) => {
      setCurrentTrack(track);
    });
    sfxEngineRef.current = sfx;
    trackPlayerRef.current = player;
    return () => {
      unsub();
      sfx.dispose();
      player.dispose();
      sfxEngineRef.current = null;
      trackPlayerRef.current = null;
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

  // Resolve real soundtrack audio from the user's own immersion/listening history
  useEffect(() => {
    let alive = true;
    setLoadingSoundtracks(true);
    const sourceLogs = logs.length > 0 ? logs : [];
    void resolveWrappedSoundtracks(sourceLogs, summary.topMedia, {
      firstLogTitle: summary.firstLog.title,
      twinRecTitle: summary.communityTwin.recommendationTitle,
    })
      .then((tracks) => {
        if (!alive) return;
        setSoundtracks(tracks);
        trackPlayerRef.current?.setTracks(tracks);
        if (tracks.length > 0) {
          setCurrentTrack((prev) => prev ?? tracks[0]);
        }
      })
      .finally(() => {
        if (alive) setLoadingSoundtracks(false);
      });
    return () => {
      alive = false;
    };
  }, [
    logs,
    summary.topMedia,
    summary.firstLog.title,
    summary.communityTwin.recommendationTitle,
  ]);

  const activeSlideId = SLIDE_ORDER[slideIndex] ?? 'intro';
  const isInteractiveSlide =
    activeSlideId === 'quiz' ||
    activeSlideId === 'pack-rip' ||
    activeSlideId === 'summary';

  // Persist seen slides
  useEffect(() => {
    if (!storyOpen) return;
    setSeenSlides((prev) => {
      if (prev.includes(activeSlideId)) return prev;
      const next = [...prev, activeSlideId];
      saveSeenSlides(userId, next);
      return next;
    });
  }, [storyOpen, activeSlideId, userId]);

  // Stop audio gracefully when closing story player
  useEffect(() => {
    if (storyOpen) return;
    trackPlayerRef.current?.stopPlayback();
    sfxEngineRef.current?.setMuted(true);
  }, [storyOpen]);

  // Reset manual track override when navigating slides or spotlighting media
  useEffect(() => {
    manualTrackLockRef.current = false;
  }, [slideIndex, spotlightMediaTitle]);

  useEffect(() => {
    if (activeSlideId !== 'top-media') {
      setSpotlightMediaTitle(null);
    }
  }, [activeSlideId]);

  // Smart slide-synchronized soundtrack selector
  useEffect(() => {
    if (!storyOpen || soundtracks.length === 0 || manualTrackLockRef.current) {
      return;
    }
    const activeCardTitle =
      activeSlideId === 'pack-rip' && packStage === 'deck'
        ? (summary.collectibleDeck[packDeckIdx]?.title ?? null)
        : null;
    const decision = pickTrackForWrappedCue(soundtracks, {
      slideId: activeSlideId,
      packStage,
      activeCardTitle,
      spotlightMediaTitle,
      summary,
    });
    if (!decision) return;
    setTrackCueLabel(decision.cueLabel);
    void trackPlayerRef.current?.switchToTrack(decision.track.id);
  }, [
    storyOpen,
    activeSlideId,
    packStage,
    packDeckIdx,
    spotlightMediaTitle,
    soundtracks,
    summary,
  ]);

  const animatedMinutes = useAnimatedNumber(
    summary.totalMinutes,
    storyOpen && activeSlideId === 'minutes',
    1400
  );

  // Slot-machine age flicker when user answers Quiz
  useEffect(() => {
    if (!storyOpen || activeSlideId !== 'quiz' || quizChoice === null) {
      setSlotAge(null);
      return;
    }
    let step = 0;
    const target = summary.immersionAge.age;
    const timer = window.setInterval(() => {
      step += 1;
      if (step < 11) {
        setSlotAge(18 + ((step * 7) % 27));
      } else {
        setSlotAge(target);
        window.clearInterval(timer);
      }
    }, 55);
    return () => window.clearInterval(timer);
  }, [storyOpen, activeSlideId, quizChoice, summary.immersionAge.age]);

  const beginAudioOnUserGesture = async (initialTrackId?: string) => {
    const trackPlayer = trackPlayerRef.current;
    const sfx = sfxEngineRef.current;
    if (trackPlayer && trackPlayer.hasTracks()) {
      sfx?.setMuted(true);
      sfx?.setSfxMuted(false);
      const ok = await trackPlayer.startPlayback(initialTrackId);
      setMuted(!ok);
    } else if (sfx) {
      sfx.setMuted(false);
      setMuted(false);
    }
  };

  const openStoryAt = (slideId: WrappedSlideId) => {
    const idx = Math.max(0, SLIDE_ORDER.indexOf(slideId));
    manualTrackLockRef.current = false;
    setSpotlightMediaTitle(null);
    setNavDirection('next');
    setSlideIndex(idx);
    setPaused(false);
    setQuizChoice(null);
    setSlotAge(null);
    setPackStage('sealed');
    setPackDeckIdx(0);
    setCardFlipped(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
    setStoryOpen(true);

    const initialCue = pickTrackForWrappedCue(soundtracks, {
      slideId,
      packStage: 'sealed',
      activeCardTitle:
        slideId === 'pack-rip'
          ? (summary.collectibleDeck[0]?.title ?? null)
          : null,
      spotlightMediaTitle: null,
      summary,
    });
    if (initialCue) {
      setTrackCueLabel(initialCue.cueLabel);
    }
    void beginAudioOnUserGesture(initialCue?.track.id);
  };

  const closeStory = () => {
    setStoryOpen(false);
    trackPlayerRef.current?.stopPlayback();
    sfxEngineRef.current?.setMuted(true);
  };

  const goNextSlide = () => {
    setNavDirection('next');
    setSlideIndex((prev) => {
      if (prev >= SLIDE_ORDER.length - 1) return prev;
      if (!trackPlayerRef.current?.hasTracks()) {
        sfxEngineRef.current?.playTick();
      }
      return prev + 1;
    });
  };

  const goPrevSlide = () => {
    setNavDirection('prev');
    setSlideIndex((prev) => {
      if (prev <= 0) return 0;
      if (!trackPlayerRef.current?.hasTracks()) {
        sfxEngineRef.current?.playTick();
      }
      return prev - 1;
    });
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (trackPlayerRef.current?.hasTracks()) {
      sfxEngineRef.current?.setMuted(true);
      sfxEngineRef.current?.setSfxMuted(nextMuted);
      void trackPlayerRef.current.setMuted(nextMuted).then((ok) => {
        if (!nextMuted && !ok) setMuted(true);
      });
    } else {
      sfxEngineRef.current?.setMuted(nextMuted);
    }
  };

  const handleNextTrack = () => {
    if (!trackPlayerRef.current?.hasTracks()) return;
    manualTrackLockRef.current = true;
    setTrackCueLabel('Pilihan Manual');
    if (muted) {
      setMuted(false);
      sfxEngineRef.current?.setSfxMuted(false);
      void trackPlayerRef.current.setMuted(false);
    }
    trackPlayerRef.current.next();
  };

  // Auto-advance timer on passive slides (6.8s)
  useEffect(() => {
    if (!storyOpen || paused || isInteractiveSlide) return;
    const timer = window.setTimeout(() => {
      setNavDirection('next');
      setSlideIndex((prev) =>
        prev < SLIDE_ORDER.length - 1 ? prev + 1 : prev
      );
    }, 6800);
    return () => window.clearTimeout(timer);
  }, [storyOpen, paused, isInteractiveSlide, slideIndex]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!storyOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeStory();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        goNextSlide();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        goPrevSlide();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [storyOpen]);

  const handleWheelStep = (e: React.WheelEvent<HTMLDivElement>) => {
    const step = wrappedWheelGateRef.current.consume({
      deltaX: e.deltaX,
      deltaY: e.deltaY,
      deltaMode: e.deltaMode,
    });
    if (step > 0) goNextSlide();
    else if (step < 0) goPrevSlide();
  };

  const handleRipPack = () => {
    if (packStage !== 'sealed') return;
    setPackStage('ripping');
    sfxEngineRef.current?.playPackRip();
    window.setTimeout(() => {
      setPackStage('deck');
      setPackDeckIdx(0);
      setCardFlipped(false);
    }, 460);
  };

  const handleNextCollectible = () => {
    sfxEngineRef.current?.playCardFlip();
    setCardFlipped(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
    if (packDeckIdx < summary.collectibleDeck.length - 1) {
      setPackDeckIdx((i) => i + 1);
    } else {
      setPackStage('grid');
      sfxEngineRef.current?.playReveal();
    }
  };

  const handleTiltMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 16,
      gx: Math.round(px * 100),
      gy: Math.round(py * 100),
    });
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

  const seenSet = useMemo(() => new Set(seenSlides), [seenSlides]);

  const hubCards: Array<{
    slideId: WrappedSlideId;
    title: string;
    subtitle: string;
  }> = [
    {
      slideId: 'intro',
      title: 'Pembuka Perjalanan',
      subtitle: summary.firstLog.dateFormatted,
    },
    {
      slideId: 'minutes',
      title: 'Menit Immersion',
      subtitle: `${summary.totalMinutes.toLocaleString('id-ID')} menit`,
    },
    {
      slideId: 'quiz',
      title: 'Usia Jiwa Immersion',
      subtitle: 'Tebak profilmu',
    },
    {
      slideId: 'categories',
      title: 'Status & Persona',
      subtitle: summary.persona.title,
    },
    {
      slideId: 'reading',
      title: 'Rekor Baca & Anki',
      subtitle: `${summary.totalChars.toLocaleString('id-ID')} karakter JP`,
    },
    {
      slideId: 'top-media',
      title: 'Media Teratas',
      subtitle: summary.topMedia[0]?.title || 'Top 5 Media',
    },
    {
      slideId: 'pack-rip',
      title: 'Kartu Koleksi',
      subtitle: 'Titanium 3D Pack',
    },
    {
      slideId: 'atmosphere',
      title: 'Lokasi & Jam Gacor',
      subtitle: `${summary.atmosphere.peakHourLabel} • ${summary.atmosphere.peakDayName}`,
    },
    {
      slideId: 'twin',
      title: 'Kembaran Komunitas',
      subtitle: `${summary.communityTwin.similarityPct}% cocok`,
    },
    {
      slideId: 'time-machine',
      title: 'Mesin Waktu',
      subtitle: `Puncak: ${summary.atmosphere.peakMonthName}`,
    },
    {
      slideId: 'summary',
      title: 'Ringkasan',
      subtitle: 'Poster HD 16:9 / 9:16',
    },
  ];

  const minutesPhase =
    animatedMinutes >= summary.totalMinutes * 0.85
      ? { label: 'Mengesankan!', color: wrappedPalette.accent }
      : animatedMinutes >= summary.totalMinutes * 0.55
        ? { label: 'Hebat!', color: `${wrappedPalette.accent}E6` }
        : animatedMinutes >= summary.totalMinutes * 0.25
          ? { label: 'Mantap', color: `${wrappedPalette.accent}C4` }
          : { label: 'Bagus', color: `${wrappedPalette.accent}A0` };

  const maxMonthMinutes = Math.max(
    1,
    ...summary.monthlyJourney.map((m) => m.minutes)
  );
  const currentCard =
    summary.collectibleDeck[packDeckIdx] ?? summary.collectibleDeck[0];
  const slideAnimClass =
    activeSlideId === 'summary'
      ? 'pw-summary-stage'
      : navDirection === 'prev'
        ? 'pw-enter-down'
        : 'pw-enter-up';

  return (
    <div
      data-testid="wrapped-root"
      data-wrapped-theme={isDark ? 'dark' : 'light'}
      className={`pw-wrapped-root space-y-5 ${isDark ? '' : 'pw-wrapped-light'}`}
    >
      {/* Hero Banner — rich flowing aurora in BOTH Tema Terang & Tema Gelap */}
      <div
        data-testid="wrapped-hero-banner"
        className={`pw-thermal-stage rounded-3xl border p-5 sm:p-8 ${
          isDark ? 'border-white/10 shadow-2xl' : 'shadow-md'
        }`}
        style={
          isDark
            ? ({
                '--pw-accent': wrappedPalette.accent,
                '--pw-accent-soft': `${wrappedPalette.accent}BA`,
                '--pw-accent-dim': `${wrappedPalette.accent}8A`,
              } as React.CSSProperties)
            : ({
                background: (LIGHT_HERO_THEMES[visualStyle] || LIGHT_HERO_THEMES.ocean).baseBg,
                borderColor: (LIGHT_HERO_THEMES[visualStyle] || LIGHT_HERO_THEMES.ocean).borderColor,
                color: '#0f172a',
                '--pw-accent': '#0f172a',
                '--pw-accent-soft': '#1e293b',
                '--pw-accent-dim': '#475569',
              } as React.CSSProperties)
        }
      >
        {isDark ? (
          <div className="absolute inset-0 pointer-events-none">
            <WrappedThermalCanvas mode="waves" visualStyle={visualStyle} />
          </div>
        ) : (
          (() => {
            const lt = LIGHT_HERO_THEMES[visualStyle] || LIGHT_HERO_THEMES.ocean;
            const styleCfg = WRAPPED_VISUAL_STYLES[visualStyle] || WRAPPED_VISUAL_STYLES.ocean;
            return (
              <>
                <div
                  aria-hidden="true"
                  className="absolute -inset-8 pointer-events-none pw-ambient-drift"
                  style={{
                    background: `radial-gradient(circle at 18% 24%, ${lt.blobA} 0%, transparent 56%), radial-gradient(circle at 82% 76%, ${lt.blobB} 0%, transparent 58%), radial-gradient(circle at 62% 18%, ${lt.blobC} 0%, transparent 54%)`,
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute -inset-10 pointer-events-none pw-ambient-drift-alt"
                  style={{
                    opacity: 0.72,
                    background: `radial-gradient(circle at 75% 32%, ${lt.blobA} 0%, transparent 52%), radial-gradient(circle at 26% 80%, ${lt.blobC} 0%, transparent 54%)`,
                  }}
                />
                {styleCfg.fluted && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      opacity: 0.35,
                      backgroundImage:
                        'repeating-linear-gradient(90deg, rgba(255,255,255,0.45) 0px, rgba(255,255,255,0.08) 12px, rgba(15,23,42,0.06) 24px, rgba(255,255,255,0.45) 36px)',
                    }}
                  />
                )}
              </>
            );
          })()
        )}

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-extrabold tracking-wider uppercase border pw-t-strong ${
                  isDark
                    ? 'bg-black/55 border-white/15'
                    : 'bg-white/85 border-slate-200/90 shadow-xs'
                }`}
              >
                <span
                  data-testid="wrapped-philia-logo-hero"
                  className="inline-flex shrink-0"
                >
                  <PhiliaLogo className="w-4 h-4 rounded" withShadow={false} />
                </span>
                <Sparkles className="w-3 h-3 pw-t-soft" />
                Philia Wrapped {summary.year}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border pw-t-soft ${
                  isDark
                    ? 'bg-black/45 border-white/10'
                    : 'bg-white/75 border-slate-200/80'
                }`}
              >
                {summary.periodLabel}
              </span>
              {summary.isSampleData && (
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border pw-t-strong ${
                    isDark
                      ? 'bg-white/10 border-white/15'
                      : 'bg-white/85 border-slate-200'
                  }`}
                >
                  Mode Preview Contoh
                </span>
              )}
            </div>

            <h2 className="text-2xl sm:text-4xl font-black tracking-tight pw-t-strong leading-tight">
              Kilas Balik Immersion{' '}
              <span className="pw-t-soft">{summary.userName}</span>
            </h2>

            <p className="text-xs sm:text-sm pw-t-strong leading-relaxed">
              Nikmati kilas balik {summary.targetLanguage}-mu dengan perpaduan
              warna{' '}
              <strong
                style={{
                  color: isDark
                    ? '#bae6fd'
                    : (LIGHT_HERO_THEMES[visualStyle] || LIGHT_HERO_THEMES.ocean)
                        .highlightText,
                }}
              >
                aurora sejuk
              </strong>{' '}
              yang mengalir halus dan nyaman di mata, diiringi soundtrack yang
              menyesuaikan setiap babak ceritamu.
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
                  style={
                    period === opt.id
                      ? isDark
                        ? { backgroundColor: '#f4f4f5', color: '#09090b' }
                        : { backgroundColor: '#0f172a', color: '#ffffff' }
                      : undefined
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${
                    period === opt.id
                      ? 'border-transparent shadow-md'
                      : isDark
                        ? 'bg-black/45 pw-t-soft border-white/15 hover:border-white/30 hover:brightness-110'
                        : 'bg-white/85 pw-t-soft border-slate-200 hover:bg-white hover:border-slate-300'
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
                      ? isDark
                        ? 'bg-white/20 pw-t-strong border-white/35'
                        : 'bg-slate-900/10 pw-t-strong border-slate-400'
                      : isDark
                        ? 'bg-black/45 pw-t-dim border-white/15 hover:brightness-110'
                        : 'bg-white/75 pw-t-dim border-slate-200 hover:bg-white'
                  }`}
                >
                  {forceSample ? 'Pakai Data Asli' : 'Preview Data Penuh'}
                </button>
              )}
            </div>

            {/* Curated Color & Texture Picker */}
            <div
              data-testid="wrapped-style-picker"
              className="flex items-center gap-1.5 flex-wrap pt-1"
            >
              <span className="text-[11px] font-bold pw-t-dim mr-1">
                Warna &amp; Tekstur:
              </span>
              {VALID_VISUAL_STYLES.map((styleId) => {
                const meta = WRAPPED_VISUAL_STYLES[styleId];
                const active = visualStyle === styleId;
                return (
                  <button
                    key={styleId}
                    type="button"
                    data-testid={`wrapped-style-option-${styleId}`}
                    aria-pressed={active}
                    title={`${meta.label} — ${meta.shortDesc}`}
                    onClick={() => selectVisualStyle(styleId)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? isDark
                          ? 'bg-white/15 border-white/55 pw-t-strong shadow-md'
                          : 'bg-white border-slate-900/40 pw-t-strong shadow-sm'
                        : isDark
                          ? 'bg-black/50 border-white/12 pw-t-soft hover:border-white/30 hover:brightness-110'
                          : 'bg-white/75 border-slate-200/90 pw-t-soft hover:bg-white hover:border-slate-300'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-3 h-3 rounded-full shrink-0 border ${
                        isDark ? 'border-white/25' : 'border-slate-300'
                      }`}
                      style={{ background: meta.swatchGradient }}
                    />
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Hub Resolved Soundtrack Preview Strip */}
            {(currentTrack || loadingSoundtracks) && (
              <div
                className={`inline-flex items-center gap-2.5 px-3 py-2 rounded-2xl border text-xs pw-t-strong max-w-full ${
                  isDark
                    ? 'bg-black/50 border-white/12'
                    : 'bg-white/85 border-slate-200 shadow-xs'
                }`}
              >
                {currentTrack?.artworkUrl ? (
                  <img
                    src={currentTrack.artworkUrl}
                    alt={currentTrack.title}
                    className="w-7 h-7 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <Disc3
                    className={`w-4 h-4 pw-t-soft shrink-0 ${
                      loadingSoundtracks ? 'animate-spin' : ''
                    }`}
                  />
                )}
                <div className="min-w-0">
                  <div className="text-[11px] font-bold pw-t-strong truncate max-w-[260px]">
                    {currentTrack
                      ? `${currentTrack.title} — ${currentTrack.artist}`
                      : 'Menyiapkan soundtrack Wrapped-mu...'}
                  </div>
                  {currentTrack && (
                    <div className="text-[10px] pw-t-dim truncate">
                      {currentTrack.sourceReason}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
            <button
              type="button"
              data-testid="wrapped-play-all-btn"
              onClick={() => openStoryAt('intro')}
              style={
                isDark
                  ? { backgroundColor: '#f4f4f5', color: '#09090b' }
                  : { backgroundColor: '#0f172a', color: '#ffffff' }
              }
              className="px-6 py-3.5 rounded-2xl font-black text-sm inline-flex items-center justify-center gap-2 shadow-xl hover:brightness-95 active:scale-[0.98] transition cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Putar Story Wrapped
            </button>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono pw-t-strong ${
                  isDark
                    ? 'bg-black/55 border-white/12'
                    : 'bg-white/85 border-slate-200 shadow-xs'
                }`}
              >
                <span className="pw-t-dim">Jam:</span>{' '}
                <strong className="pw-t-strong">{summary.totalHours}j</strong>
              </div>
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono pw-t-strong ${
                  isDark
                    ? 'bg-black/55 border-white/12'
                    : 'bg-white/85 border-slate-200 shadow-xs'
                }`}
              >
                <span className="pw-t-dim">Streak:</span>{' '}
                <strong className="pw-t-strong">
                  {summary.longestStreak}h
                </strong>
              </div>
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs font-mono pw-t-strong ${
                  isDark
                    ? 'bg-black/55 border-white/12'
                    : 'bg-white/85 border-slate-200 shadow-xs'
                }`}
              >
                <span className="pw-t-dim">Top:</span>{' '}
                <strong className="pw-t-strong truncate max-w-[140px] inline-block align-bottom">
                  {summary.topMedia[0]?.title || '-'}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {summary.isSampleData && (
          <div
            className={`relative z-10 mt-4 px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 flex-wrap ${
              isDark
                ? 'bg-black/55 border-white/15'
                : 'bg-white/85 border-slate-200 shadow-xs'
            }`}
          >
            <span className="text-xs pw-t-strong">
              {logs.length === 0
                ? 'Kamu belum punya catatan log di periode ini — menampilkan preview interaktif agar semua animasi tetap bisa dicoba.'
                : 'Sedang menampilkan simulasi dataset tahunan penuh.'}
            </span>
            {onQuickLog && logs.length === 0 && (
              <button
                type="button"
                onClick={onQuickLog}
                style={
                  isDark
                    ? { backgroundColor: '#f4f4f5', color: '#09090b' }
                    : { backgroundColor: '#0f172a', color: '#ffffff' }
                }
                className="px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer hover:brightness-95"
              >
                + Catat Sesi Pertama
              </button>
            )}
          </div>
        )}
      </div>

      {/* Hub Grid ("Lanjut jelajahi Wrapped-mu") — follows web Tema Terang / Tema Gelap */}
      <div
        data-testid="wrapped-hub-container"
        className={`rounded-3xl border p-5 sm:p-7 space-y-5 ${
          isDark
            ? 'bg-[#0b0c10] border-white/[0.08] shadow-xl pw-t-strong'
            : 'card-pro bg-white border-slate-200 shadow-sm text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-3">
            <PhiliaLogo className="w-8 h-8 rounded-xl" />
            <div>
              <h3
                className={`text-lg sm:text-xl font-black tracking-tight ${
                  isDark ? 'pw-t-strong' : 'text-slate-900'
                }`}
              >
                Lanjut jelajahi Wrapped-mu
              </h3>
              <p
                className={`text-xs mt-0.5 ${
                  isDark ? 'pw-t-dim' : 'text-slate-500'
                }`}
              >
                Pilih kartu mana saja untuk memutar story layar penuh dengan
                soundtrack pintar yang menyesuaikan tiap babak.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openStoryAt('pack-rip')}
            className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              isDark
                ? 'bg-white/[0.06] border-white/15 pw-t-strong hover:bg-white/[0.12] hover:brightness-110'
                : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Buka Kartu Koleksi
          </button>
        </div>

        <div
          data-testid="wrapped-hub-grid"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4"
        >
          {hubCards.map((card) => (
            <WrappedHubThumb
              key={card.slideId}
              slideId={card.slideId}
              visualStyle={visualStyle}
              title={card.title}
              subtitle={card.subtitle}
              seen={seenSet.has(card.slideId)}
              onClick={() => openStoryAt(card.slideId)}
            />
          ))}
        </div>

        {/* Replay Pill Button */}
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            onClick={() => openStoryAt('intro')}
            style={
              isDark
                ? { backgroundColor: '#f4f4f5', color: '#09090b' }
                : { backgroundColor: '#0f172a', color: '#ffffff' }
            }
            className="px-6 py-2.5 rounded-full text-xs font-black shadow-lg hover:scale-[1.03] active:scale-[0.98] transition inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Putar lagi
          </button>
        </div>
      </div>

      {/* Fullscreen Windows Desktop Cinema Theater & Mobile Portrait Toggle */}
      {storyOpen &&
        createPortal(
          <div
            data-testid="wrapped-story-player"
            onWheel={handleWheelStep}
            className={`pw-wrapped-root fixed inset-0 z-[70] flex items-center justify-center select-none ${
              viewportMode === 'cinema'
                ? 'bg-[#08090c]'
                : 'bg-black/95 backdrop-blur-xl sm:p-4'
            }`}
          >
            <div
              onTouchStart={(e) => {
                touchStartYRef.current = e.changedTouches[0]?.clientY ?? null;
                touchStartXRef.current = e.changedTouches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                const startY = touchStartYRef.current;
                const endY = e.changedTouches[0]?.clientY ?? null;
                const startX = touchStartXRef.current;
                const endX = e.changedTouches[0]?.clientX ?? null;
                touchStartYRef.current = null;
                touchStartXRef.current = null;
                if (startY !== null && endY !== null) {
                  const dy = endY - startY;
                  if (dy < -48) {
                    goNextSlide();
                    return;
                  }
                  if (dy > 48) {
                    goPrevSlide();
                    return;
                  }
                }
                if (startX !== null && endX !== null) {
                  const dx = endX - startX;
                  if (dx < -50) goNextSlide();
                  else if (dx > 50) goPrevSlide();
                }
              }}
              style={
                {
                  '--pw-accent': wrappedPalette.accent,
                  '--pw-accent-soft': `${wrappedPalette.accent}BA`,
                  '--pw-accent-dim': `${wrappedPalette.accent}8A`,
                } as React.CSSProperties
              }
              className={`pw-thermal-stage relative flex flex-col justify-between pw-t-strong ${
                viewportMode === 'cinema'
                  ? 'w-screen h-screen p-4 sm:p-6 md:px-10 md:py-6'
                  : 'w-full h-full md:w-[430px] md:h-[min(90dvh,820px)] md:rounded-[28px] md:border md:border-white/15 shadow-2xl p-4 sm:p-5'
              }`}
            >
              {/* Calm Multi-Color Fluid Aurora WebGL Shader + Soft Isotropic Grain */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-[inherit]">
                <WrappedThermalCanvas
                  mode={SLIDE_SHADER_MODE[activeSlideId]}
                  visualStyle={visualStyle}
                />
              </div>

              {/* Top Animated Progress Bar, Now Playing Soundtrack Pill & Controls */}
              <div
                className={`relative z-20 shrink-0 w-full mx-auto space-y-2.5 ${
                  viewportMode === 'cinema' ? 'max-w-5xl' : ''
                }`}
              >
                <div className="grid grid-cols-11 gap-1.5">
                  {SLIDE_ORDER.map((sid, idx) => (
                    <button
                      key={sid}
                      type="button"
                      aria-label={`Slide ${idx + 1}`}
                      onClick={() => openStoryAt(sid)}
                      className="h-1.5 rounded-full overflow-hidden bg-white/15 cursor-pointer"
                    >
                      {idx < slideIndex ? (
                        <div className="h-full w-full rounded-full bg-zinc-200" />
                      ) : idx === slideIndex ? (
                        <div
                          key={`prog-${slideIndex}-${paused ? 'p' : 'r'}`}
                          className={`h-full rounded-full bg-white ${
                            isInteractiveSlide
                              ? 'w-full'
                              : paused
                                ? 'pw-progress-active pw-progress-paused'
                                : 'pw-progress-active'
                          }`}
                        />
                      ) : (
                        <div className="h-full w-0" />
                      )}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 border border-white/15 text-[11px] font-black tracking-wide pw-t-strong shrink-0">
                      <span
                        data-testid="wrapped-philia-logo-player"
                        className="inline-flex shrink-0"
                      >
                        <PhiliaLogo className="w-4 h-4 rounded" withShadow={false} />
                      </span>
                      <span>PHILIA WRAPPED {summary.year}</span>
                    </span>
                    <span className="text-xs font-mono pw-t-soft shrink-0">
                      {slideIndex + 1}/{SLIDE_ORDER.length}
                    </span>

                    {/* Live Smart Slide-Aware Soundtrack Pill */}
                    <div
                      data-testid="wrapped-soundtrack-pill"
                      title={
                        currentTrack
                          ? `${trackCueLabel}: ${currentTrack.title} — ${currentTrack.artist}`
                          : trackCueLabel
                      }
                      className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/55 border border-white/15 text-xs min-w-0 max-w-[380px]"
                    >
                      {currentTrack?.artworkUrl ? (
                        <img
                          src={currentTrack.artworkUrl}
                          alt={currentTrack.title}
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <Disc3 className="w-4 h-4 pw-t-soft shrink-0" />
                      )}
                      {!muted && (
                        <span className="flex items-end gap-0.5 h-3 shrink-0">
                          <span className="pw-eq-bar pw-eq-bar-1 h-2.5 bg-zinc-200" />
                          <span className="pw-eq-bar pw-eq-bar-2 h-3 bg-zinc-200" />
                          <span className="pw-eq-bar pw-eq-bar-3 h-2 bg-zinc-200" />
                        </span>
                      )}
                      <span
                        data-testid="wrapped-soundtrack-cue"
                        className="hidden lg:inline-block px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold uppercase tracking-wider pw-t-soft shrink-0 max-w-[125px] truncate"
                      >
                        {trackCueLabel}
                      </span>
                      <span className="text-[11px] font-semibold pw-t-strong truncate">
                        {currentTrack
                          ? `${currentTrack.title} — ${currentTrack.artist}`
                          : 'Musik Ambient Philia'}
                      </span>
                      {soundtracks.length > 1 && (
                        <button
                          type="button"
                          onClick={handleNextTrack}
                          aria-label="Lagu berikutnya"
                          title={`Berikutnya (${currentTrack?.sourceReason || 'Soundtrack'})`}
                          className="pw-t-dim hover:brightness-110 cursor-pointer shrink-0"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* Compact Live Texture/Color Switcher */}
                    <div
                      data-testid="wrapped-player-style-picker"
                      className="flex items-center gap-1 px-2 py-1 rounded-full bg-black/55 border border-white/15"
                    >
                      {VALID_VISUAL_STYLES.map((styleId) => {
                        const meta = WRAPPED_VISUAL_STYLES[styleId];
                        const active = visualStyle === styleId;
                        return (
                          <button
                            key={styleId}
                            type="button"
                            data-testid={`wrapped-player-style-${styleId}`}
                            aria-label={`Tekstur ${meta.label}`}
                            title={`${meta.label} — ${meta.shortDesc}`}
                            onClick={() => selectVisualStyle(styleId)}
                            className={`w-4 h-4 rounded-full border transition cursor-pointer ${
                              active
                                ? 'border-white scale-115 shadow'
                                : 'border-white/25 opacity-75 hover:opacity-100'
                            }`}
                            style={{ background: meta.swatchGradient }}
                          />
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setPaused((p) => !p)}
                      aria-label={paused ? 'Lanjutkan' : 'Jeda'}
                      className="w-9 h-9 rounded-full bg-black/55 border border-white/15 pw-t-strong hover:brightness-110 flex items-center justify-center cursor-pointer transition"
                    >
                      {paused ? (
                        <Play className="w-4 h-4" />
                      ) : (
                        <Pause className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Nyalakan musik' : 'Matikan musik'}
                      className={`w-9 h-9 rounded-full border flex items-center justify-center cursor-pointer transition ${
                        muted
                          ? 'bg-black/55 border-white/15 pw-t-dim'
                          : 'bg-white/20 border-white/40 pw-t-strong'
                      }`}
                    >
                      {muted ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={closeStory}
                      aria-label="Tutup Wrapped"
                      className="w-9 h-9 rounded-full bg-black/55 border border-white/15 pw-t-strong hover:brightness-110 flex items-center justify-center cursor-pointer transition"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Desktop Edge Arrow Controls */}
              {viewportMode === 'cinema' && (
                <>
                  <button
                    type="button"
                    aria-label="Slide sebelumnya"
                    disabled={slideIndex === 0}
                    onClick={goPrevSlide}
                    className="hidden lg:flex fixed left-6 top-1/2 -translate-y-1/2 z-30 w-12 h-12 rounded-full bg-black/50 border border-white/15 pw-t-strong items-center justify-center hover:bg-black/80 hover:border-white/35 disabled:opacity-20 cursor-pointer transition"
                  >
                    <ChevronLeft className="w-6 h-6" />
                  </button>
                  <button
                    type="button"
                    aria-label="Slide berikutnya"
                    disabled={slideIndex >= SLIDE_ORDER.length - 1}
                    onClick={goNextSlide}
                    className="hidden lg:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 w-12 h-12 rounded-full bg-black/50 border border-white/15 pw-t-strong items-center justify-center hover:bg-black/80 hover:border-white/35 disabled:opacity-20 cursor-pointer transition"
                  >
                    <ChevronRight className="w-6 h-6" />
                  </button>
                </>
              )}

              {/* Active Slide Main Stage */}
              <div
                key={activeSlideId}
                className={`${slideAnimClass} relative z-20 flex-1 min-h-0 flex flex-col justify-center overflow-y-auto py-4 ${
                  viewportMode === 'cinema'
                    ? 'max-w-4xl w-full mx-auto px-2 sm:px-6'
                    : 'w-full px-1'
                }`}
              >
                {activeSlideId === 'intro' && (
                  <div className="space-y-6 text-center my-auto">
                    <div className="pw-stagger-1 inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black/55 border border-white/15 text-xs font-bold pw-t-strong">
                      <Sparkles className="w-3.5 h-3.5 pw-t-soft" />
                      Ayo mulai dari titik paling awal
                    </div>

                    <div className="pw-stagger-2 space-y-2">
                      <div
                        className={`font-black tracking-tight pw-t-strong drop-shadow ${
                          viewportMode === 'cinema'
                            ? 'text-4xl sm:text-6xl'
                            : 'text-3xl sm:text-4xl'
                        }`}
                      >
                        {summary.firstLog.dateFormatted}
                      </div>
                      <p className="text-xs sm:text-sm pw-t-soft">
                        Hari pertama tercatat di {summary.periodLabel} bersama:
                      </p>
                    </div>

                    <div className="pw-stagger-3 mx-auto max-w-md p-4 sm:p-5 rounded-3xl bg-black/55 border border-white/12 flex items-center gap-4 text-left backdrop-blur-md">
                      <MediaCover
                        title={summary.firstLog.title}
                        category="anime"
                        className="w-14 h-20 rounded-2xl shrink-0 shadow-lg"
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-wider pw-t-dim">
                          {summary.firstLog.categoryLabel}
                        </div>
                        <div className="text-base sm:text-xl font-black pw-t-strong leading-snug line-clamp-2 mt-0.5">
                          {summary.firstLog.title}
                        </div>
                      </div>
                    </div>

                    <div className="pw-stagger-4 grid grid-cols-2 gap-3 max-w-md mx-auto">
                      <div className="p-4 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-3xl font-black pw-t-strong">
                          {summary.totalSessions}
                        </div>
                        <div className="text-xs pw-t-dim">
                          Total Sesi Dicatat
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-3xl font-black pw-t-strong">
                          {summary.activeDays}
                        </div>
                        <div className="text-xs pw-t-dim">
                          Hari Aktif Belajar
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'minutes' && (
                  <div className="space-y-6 text-center my-auto">
                    <div
                      className="pw-stagger-1 text-sm sm:text-base font-black uppercase tracking-[0.22em] transition-colors duration-300"
                      style={{ color: minutesPhase.color }}
                    >
                      {minutesPhase.label}
                    </div>

                    <div className="pw-stagger-2 space-y-2">
                      <div
                        className={`font-black tracking-tight tabular-nums leading-none transition-colors duration-300 ${
                          viewportMode === 'cinema'
                            ? 'text-7xl sm:text-8xl md:text-9xl'
                            : 'text-6xl sm:text-7xl'
                        }`}
                        style={{ color: minutesPhase.color }}
                      >
                        {animatedMinutes.toLocaleString('id-ID')}
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold pw-t-strong">
                        menit immersion
                      </div>
                      <div className="text-xs sm:text-sm pw-t-soft">
                        atau sekitar{' '}
                        <strong className="pw-t-strong">
                          {summary.totalHours} jam
                        </strong>{' '}
                        mengasah telinga &amp; mata
                      </div>
                    </div>

                    <div className="pw-stagger-3 grid grid-cols-2 gap-3 max-w-lg mx-auto">
                      <div className="p-4 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-xl font-black pw-t-strong">
                          ~{summary.animeEpisodesEq} eps
                        </div>
                        <div className="text-xs pw-t-dim">
                          Setara episode anime 24 mnt
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-xl font-black pw-t-strong">
                          +{summary.totalXp.toLocaleString('id-ID')} EXP
                        </div>
                        <div className="text-xs pw-t-dim">
                          Level {summary.levelInfo.level} •{' '}
                          {summary.levelInfo.title}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'quiz' && (
                  <div className="space-y-6 text-center my-auto">
                    <div className="pw-stagger-1 space-y-2">
                      <div className="text-xs font-bold uppercase tracking-widest pw-t-dim">
                        Tebak Usia Jiwa Immersion
                      </div>
                      <h3
                        className={`font-black pw-t-strong leading-tight max-w-xl mx-auto ${
                          viewportMode === 'cinema'
                            ? 'text-3xl sm:text-4xl'
                            : 'text-2xl'
                        }`}
                      >
                        {quizChoice
                          ? 'Usia selera immersion-mu adalah...'
                          : 'Menurutmu, seberapa matang ritme belajarmu?'}
                      </h3>
                    </div>

                    {quizChoice ? (
                      <div className="pw-card-reveal space-y-4">
                        <div
                          className={`font-black tabular-nums leading-none pw-t-strong ${
                            viewportMode === 'cinema'
                              ? 'text-8xl sm:text-9xl'
                              : 'text-7xl'
                          }`}
                        >
                          {slotAge ?? summary.immersionAge.age}
                        </div>
                        <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/15 border border-white/25 text-xs sm:text-sm font-bold pw-t-strong">
                          {quizChoice === summary.immersionAge.quizAnswer
                            ? `Tebakanmu tepat: ${summary.immersionAge.quizAnswer}!`
                            : `Profil asli kamu: ${summary.immersionAge.quizAnswer}`}
                        </div>
                        <p className="text-xs sm:text-sm pw-t-soft leading-relaxed max-w-md mx-auto">
                          {summary.immersionAge.explanation}
                        </p>
                        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-black/55 border border-white/15 text-xs font-bold pw-t-strong">
                          <Flame className="w-4 h-4 pw-t-soft" />
                          Rekor streak terbaik: {summary.longestStreak} hari
                        </div>
                      </div>
                    ) : (
                      <div className="pw-stagger-2 space-y-3 max-w-sm mx-auto w-full pt-2">
                        {summary.immersionAge.quizOptions.map((option) => (
                          <button
                            key={option}
                            type="button"
                            data-testid="wrapped-quiz-option"
                            onClick={() => {
                              setQuizChoice(option);
                              if (!trackPlayerRef.current?.hasTracks()) {
                                sfxEngineRef.current?.playReveal();
                              }
                            }}
                            className="w-full py-3.5 px-5 rounded-2xl bg-black/55 hover:bg-white/15 border border-white/18 hover:border-white/40 text-sm sm:text-base font-black pw-t-strong transition cursor-pointer"
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {activeSlideId === 'categories' && (
                  <div
                    className={`my-auto gap-6 items-center ${
                      viewportMode === 'cinema'
                        ? 'grid md:grid-cols-2'
                        : 'space-y-4'
                    }`}
                  >
                    <div className="pw-stagger-1 text-center md:text-left space-y-4">
                      <div className="pw-emblem-float mx-auto md:mx-0 w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center">
                        <svg viewBox="0 0 120 120" className="w-full h-full drop-shadow-2xl">
                          <defs>
                            <linearGradient id="pw-cat-emblem" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#4c2c3d" />
                              <stop offset="50%" stopColor="#845468" />
                              <stop offset="100%" stopColor="#475569" />
                            </linearGradient>
                          </defs>
                          <path
                            d="M60 105 C22 80 8 56 8 36 C8 19 21 8 36 8 C48 8 56 16 60 25 C64 16 72 8 84 8 C99 8 112 19 112 36 C112 56 98 80 60 105 Z"
                            fill="url(#pw-cat-emblem)"
                            stroke="rgba(255,255,255,0.32)"
                            strokeWidth="2"
                          />
                        </svg>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-xs font-bold uppercase tracking-widest pw-t-dim">
                          {summary.categoriesExplored} Kategori Dijelajahi
                        </div>
                        <h3 className="text-2xl sm:text-3xl font-black pw-t-strong">
                          {summary.persona.title}
                        </h3>
                        <p className="text-xs sm:text-sm pw-t-soft max-w-md mx-auto md:mx-0">
                          {summary.persona.subtitle}
                        </p>
                      </div>

                      <div className="p-3 rounded-2xl bg-black/55 border border-white/12 text-xs pw-t-strong inline-flex items-center gap-3">
                        <span>Listening {summary.listeningPct}%</span>
                        <span>•</span>
                        <span>Reading {summary.readingPct}%</span>
                        <span>•</span>
                        <span>Study {summary.studyPct}%</span>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {summary.topCategories.map((cat, idx) => (
                        <div
                          key={cat.id}
                          className={`pw-stagger-${Math.min(5, idx + 1)} p-3 rounded-2xl bg-black/55 border border-white/10 space-y-1.5`}
                        >
                          <div className="flex items-center justify-between text-xs sm:text-sm font-bold">
                            <span className="pw-t-strong">
                              #{idx + 1} {cat.label}
                            </span>
                            <span className="font-mono pw-t-soft">
                              {cat.minutes.toLocaleString('id-ID')}m ({cat.pct}
                              %)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-700 bg-zinc-200"
                              style={{ width: `${cat.pct}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeSlideId === 'reading' && (
                  <div className="space-y-6 text-center my-auto">
                    <div className="pw-stagger-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/55 border border-white/15 text-xs font-bold pw-t-strong">
                      <BookOpen className="w-3.5 h-3.5 pw-t-soft" />
                      Rekor Baca &amp; Sentence Mining
                    </div>

                    <div className="pw-stagger-2">
                      <div
                        className={`font-black font-mono pw-t-strong tabular-nums leading-none ${
                          viewportMode === 'cinema'
                            ? 'text-6xl sm:text-7xl md:text-8xl'
                            : 'text-4xl sm:text-5xl'
                        }`}
                      >
                        {summary.totalChars.toLocaleString('id-ID')}
                      </div>
                      <div className="text-base sm:text-lg font-extrabold pw-t-soft mt-2">
                        karakter Jepang dibaca
                      </div>
                    </div>

                    <div
                      className={`pw-stagger-3 grid gap-3 text-left mx-auto ${
                        viewportMode === 'cinema'
                          ? 'grid-cols-2 sm:grid-cols-4 max-w-3xl'
                          : 'grid-cols-2 max-w-md'
                      }`}
                    >
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-[10px] font-bold uppercase pw-t-dim">
                          Perkiraan Kata
                        </div>
                        <div className="text-xl font-black font-mono pw-t-strong mt-0.5">
                          ~{summary.totalWords.toLocaleString('id-ID')}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-[10px] font-bold uppercase pw-t-dim">
                          Kecepatan Rata-rata
                        </div>
                        <div className="text-xl font-black font-mono pw-t-strong mt-0.5">
                          {summary.avgCharsPerHour.toLocaleString('id-ID')}{' '}
                          <span className="text-xs">kar/j</span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-[10px] font-bold uppercase pw-t-dim">
                          Halaman &amp; LN
                        </div>
                        <div className="text-xl font-black font-mono pw-t-strong mt-0.5">
                          {summary.totalPages} hal • {summary.lightNovelsEq} LN
                        </div>
                      </div>
                      <div className="p-3.5 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-[10px] font-bold uppercase pw-t-dim">
                          Kartu Anki Ditambang
                        </div>
                        <div className="text-xl font-black font-mono pw-t-strong mt-0.5">
                          +{summary.totalCards.toLocaleString('id-ID')}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'top-media' && (
                  <div
                    className={`my-auto gap-6 items-center ${
                      viewportMode === 'cinema'
                        ? 'grid md:grid-cols-2'
                        : 'space-y-4'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="pw-stagger-1 text-center md:text-left">
                        <div className="text-xs font-bold uppercase tracking-widest pw-t-dim">
                          Dari {summary.uniqueTitlesCount} judul yang kamu ikuti
                        </div>
                        <h3 className="text-2xl sm:text-3xl font-black pw-t-strong mt-0.5">
                          Media Teratas Kamu
                        </h3>
                      </div>

                      {summary.topMedia[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            setSpotlightMediaTitle((prev) =>
                              prev === summary.topMedia[0].title
                                ? null
                                : summary.topMedia[0].title
                            )
                          }
                          title="Putar soundtrack yang cocok dengan media ini"
                          className={`pw-stagger-2 w-full text-left p-4 rounded-3xl bg-black/65 border flex items-center gap-4 backdrop-blur-md transition cursor-pointer ${
                            spotlightMediaTitle === summary.topMedia[0].title
                              ? 'border-white/45 shadow-2xl'
                              : 'border-white/15 hover:border-white/35'
                          }`}
                        >
                          <MediaCover
                            title={summary.topMedia[0].title}
                            category={summary.topMedia[0].category}
                            className="w-20 h-28 rounded-2xl shrink-0 shadow-2xl"
                          />
                          <div className="min-w-0 flex-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-zinc-200 text-zinc-950 text-[10px] font-black">
                              <Trophy className="w-3 h-3" /> #1 JUARA
                            </span>
                            <div className="text-lg sm:text-xl font-black pw-t-strong line-clamp-2 mt-1">
                              {summary.topMedia[0].title}
                            </div>
                            <div className="text-xs font-mono pw-t-soft mt-1">
                              {summary.topMedia[0].minutes.toLocaleString(
                                'id-ID'
                              )}{' '}
                              menit • {summary.topMedia[0].sharePct}% waktu
                            </div>
                          </div>
                          {spotlightMediaTitle === summary.topMedia[0].title && (
                            <Volume2 className="w-4 h-4 pw-t-strong shrink-0" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {summary.topMedia.slice(1, 5).map((item, idx) => {
                        const isSpot = spotlightMediaTitle === item.title;
                        return (
                          <button
                            key={`${item.category}-${item.title}`}
                            type="button"
                            onClick={() =>
                              setSpotlightMediaTitle((prev) =>
                                prev === item.title ? null : item.title
                              )
                            }
                            title={`Putar soundtrack ${item.title}`}
                            className={`pw-stagger-${Math.min(5, idx + 2)} w-full text-left p-2.5 sm:p-3 rounded-2xl bg-black/55 border flex items-center gap-3 transition cursor-pointer ${
                              isSpot
                                ? 'border-white/40 bg-black/75'
                                : 'border-white/10 hover:border-white/30'
                            }`}
                          >
                            <span className="w-7 text-center font-mono text-sm font-black pw-t-dim">
                              #{item.rank}
                            </span>
                            <MediaCover
                              title={item.title}
                              category={item.category}
                              className="w-9 h-12 rounded-lg shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-extrabold pw-t-strong truncate">
                                {item.title}
                              </div>
                              <div className="text-xs pw-t-dim">
                                {item.categoryLabel} • {item.minutes}m (
                                {item.sharePct}%)
                              </div>
                            </div>
                            {isSpot && (
                              <Volume2 className="w-3.5 h-3.5 pw-t-strong shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeSlideId === 'pack-rip' && (
                  <div className="space-y-4 text-center my-auto">
                    <div className="pw-stagger-1 text-xs font-bold uppercase tracking-widest pw-t-dim">
                      Paket Kartu Koleksi #{summary.year}
                    </div>

                    {(packStage === 'sealed' || packStage === 'ripping') && (
                      <div className="pw-stagger-2 flex flex-col items-center space-y-5">
                        <div
                          onMouseMove={handleTiltMove}
                          onMouseLeave={() =>
                            setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 })
                          }
                          style={{
                            transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                            transition: 'transform 160ms ease-out',
                          }}
                          className={`relative w-64 sm:w-72 rounded-3xl overflow-hidden border border-white/35 shadow-2xl ${
                            packStage === 'ripping' ? 'pw-pack-pouch-drop' : ''
                          }`}
                        >
                          {/* Top Metallic Foil Tear Strip */}
                          <div
                            className={`h-9 pw-holo-foil border-b-2 border-dashed border-black/45 flex items-center justify-center text-[10px] font-black tracking-widest text-zinc-950 ${
                              packStage === 'ripping'
                                ? 'pw-pack-strip-ripped'
                                : ''
                            }`}
                          >
                            ✂ SOBEK DI SINI ✂
                          </div>

                          {/* Brushed Titanium Collector Foil Body */}
                          <div className="relative pw-holo-foil p-6 h-80 flex flex-col justify-between text-left text-zinc-950">
                            <div
                              className="absolute inset-0 pointer-events-none"
                              style={{
                                background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.42), transparent 52%)`,
                              }}
                            />
                            <div className="relative z-10 flex items-start justify-between">
                              <div className="flex items-center gap-1.5">
                                <PhiliaLogo
                                  className="w-6 h-6 rounded-md border border-black/25"
                                  withShadow={false}
                                />
                                <span className="px-2.5 py-0.5 rounded bg-zinc-950 pw-t-strong text-[10px] font-black">
                                  5 KARTU #1–5
                                </span>
                              </div>
                              <span
                                style={{ writingMode: 'vertical-rl' }}
                                className="text-xs font-black tracking-widest text-zinc-950/85"
                              >
                                {summary.year} WRAPPED
                              </span>
                            </div>

                            <div className="relative z-10">
                              <div className="text-3xl font-black leading-none tracking-tight text-zinc-950">
                                Media &amp; App Teratasmu
                              </div>
                              <p className="text-xs font-bold text-zinc-900 mt-2">
                                Edisi kolektor titanium khusus perjalananmu!
                              </p>
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid="wrapped-rip-pack-btn"
                          onClick={handleRipPack}
                          disabled={packStage === 'ripping'}
                          style={{ backgroundColor: '#f4f4f5', color: '#09090b' }}
                          className="px-6 py-3 rounded-2xl font-black text-xs sm:text-sm shadow-xl hover:brightness-95 cursor-pointer"
                        >
                          {packStage === 'ripping'
                            ? 'Menyobek Paket...'
                            : 'Sobek Paket Kartu'}
                        </button>
                      </div>
                    )}

                    {packStage === 'deck' && currentCard && (
                      <div
                        data-testid="wrapped-pack-deck"
                        className="pw-card-emerge flex flex-col items-center space-y-4"
                      >
                        <div
                          onMouseMove={handleTiltMove}
                          onMouseLeave={() =>
                            setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 })
                          }
                          onClick={() => {
                            setCardFlipped((f) => !f);
                            sfxEngineRef.current?.playCardFlip();
                          }}
                          style={{
                            transform: `perspective(1000px) rotateX(${tilt.rx * 0.7}deg) rotateY(${tilt.ry * 0.7}deg)`,
                            transition: 'transform 160ms ease-out',
                          }}
                          className="pw-perspective w-64 sm:w-72 h-80 sm:h-88 cursor-pointer"
                        >
                          <div
                            className={`pw-card-inner ${
                              cardFlipped ? 'is-flipped' : ''
                            }`}
                          >
                            {/* Front Face */}
                            <div className="pw-card-face rounded-3xl p-5 bg-[#121319] border border-white/25 shadow-2xl flex flex-col justify-between text-left overflow-hidden">
                              <div
                                className="absolute inset-0 pointer-events-none"
                                style={{
                                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.12), transparent 55%)`,
                                }}
                              />
                              <div className="relative z-10 flex items-center justify-between">
                                <span className="px-2.5 py-0.5 rounded-md bg-zinc-200 text-zinc-950 text-[10px] font-black">
                                  #{currentCard.rank} • {currentCard.rarity}
                                </span>
                                <span className="text-[11px] font-mono pw-t-soft">
                                  {currentCard.sharePct}% share
                                </span>
                              </div>

                              <div className="relative z-10 flex flex-col items-center my-auto">
                                {currentCard.kind === 'app' &&
                                currentCard.appId ? (
                                  <AppIcon
                                    processName={currentCard.appId}
                                    title={currentCard.title}
                                    sizeClass="w-24 h-24"
                                    roundedClass="rounded-2xl"
                                  />
                                ) : (
                                  <MediaCover
                                    title={currentCard.title}
                                    category={currentCard.category}
                                    className="w-28 h-36 rounded-2xl shadow-2xl"
                                  />
                                )}
                              </div>

                              <div className="relative z-10">
                                <div
                                  className="text-[10px]"
                                  style={{
                                    color: wrappedPalette.accent,
                                    opacity: 0.62,
                                  }}
                                >
                                  {currentCard.subtitle}
                                </div>
                                <div
                                  className="text-base sm:text-lg font-black truncate"
                                  style={{ color: wrappedPalette.accent }}
                                >
                                  {currentCard.title}
                                </div>
                                <div
                                  className="text-xs font-mono mt-0.5"
                                  style={{
                                    color: wrappedPalette.accent,
                                    opacity: 0.78,
                                  }}
                                >
                                  {currentCard.statPrimary}
                                </div>
                              </div>
                            </div>

                            {/* Back Face */}
                            <div className="pw-card-face pw-card-back rounded-3xl p-5 pw-holo-foil text-zinc-950 flex flex-col justify-between text-left border border-white/60">
                              <div className="text-[11px] font-black uppercase tracking-wider">
                                STATS KARTU #{currentCard.rank}
                              </div>
                              <div className="space-y-2.5">
                                <div className="text-xl font-black leading-tight line-clamp-3 break-words">
                                  {currentCard.title}
                                </div>
                                <p className="text-xs font-bold text-zinc-900">
                                  {currentCard.funFact}
                                </p>
                                <div className="p-3 rounded-xl bg-black/15 text-xs font-extrabold">
                                  {currentCard.statSecondary}
                                </div>
                              </div>
                              <div className="text-[10px] font-mono font-bold">
                                KETUK UNTUK BALIK LAGI
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="text-xs pw-t-dim">
                          Ketuk kartu untuk membalik ({packDeckIdx + 1}/
                          {summary.collectibleDeck.length})
                        </div>

                        <button
                          type="button"
                          data-testid="wrapped-next-card-btn"
                          onClick={handleNextCollectible}
                          className="px-5 py-2.5 rounded-xl bg-white/[0.12] hover:bg-white/[0.2] border border-white/20 text-xs font-extrabold pw-t-strong cursor-pointer"
                        >
                          {packDeckIdx < summary.collectibleDeck.length - 1
                            ? 'Kartu Berikutnya →'
                            : 'Lihat Semua 5 Kartu'}
                        </button>
                      </div>
                    )}

                    {packStage === 'grid' && (
                      <div
                        data-testid="wrapped-pack-grid"
                        className="pw-card-emerge space-y-4"
                      >
                        <div
                          className={`grid gap-2.5 ${
                            viewportMode === 'cinema'
                              ? 'grid-cols-2 sm:grid-cols-5'
                              : 'grid-cols-1'
                          }`}
                        >
                          {summary.collectibleDeck.map((card) => (
                            <div
                              key={`${card.rank}-${card.title}`}
                              title={card.title}
                              className={`p-3 rounded-2xl bg-black/60 border border-white/15 overflow-hidden flex ${
                                viewportMode === 'cinema'
                                  ? 'sm:flex-col sm:text-center sm:items-center gap-2'
                                  : 'items-center gap-3 text-left'
                              }`}
                            >
                              <span className="w-8 h-8 rounded-xl bg-zinc-200 text-zinc-950 font-black text-xs flex items-center justify-center shrink-0">
                                #{card.rank}
                              </span>
                              <div
                                className={
                                  viewportMode === 'cinema'
                                    ? 'min-w-0 w-full'
                                    : 'min-w-0 flex-1'
                                }
                              >
                                <div
                                  className="text-xs font-extrabold leading-snug line-clamp-2 break-words"
                                  style={{ color: wrappedPalette.accent }}
                                >
                                  {card.title}
                                </div>
                                <div
                                  className="text-[10px] truncate"
                                  style={{
                                    color: wrappedPalette.accent,
                                    opacity: 0.62,
                                  }}
                                >
                                  {card.statPrimary} • {card.rarity}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPackStage('sealed');
                            setPackDeckIdx(0);
                          }}
                          className="text-xs font-bold pw-t-soft hover:underline cursor-pointer"
                        >
                          Sobek ulang paket
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeSlideId === 'atmosphere' && (
                  <div className="space-y-6 text-center my-auto">
                    <div className="pw-stagger-1 text-xs font-bold uppercase tracking-widest pw-t-dim">
                      Lokasi &amp; Suasana Immersion-mu
                    </div>
                    <h3
                      className={`pw-stagger-2 font-black pw-t-strong leading-tight max-w-2xl mx-auto ${
                        viewportMode === 'cinema'
                          ? 'text-3xl sm:text-5xl'
                          : 'text-2xl sm:text-3xl'
                      }`}
                    >
                      {summary.atmosphere.locationTitle}
                    </h3>
                    <p className="pw-stagger-3 text-xs sm:text-sm pw-t-soft max-w-md mx-auto leading-relaxed">
                      {summary.atmosphere.locationSubtitle}
                    </p>

                    <div className="pw-stagger-4 grid grid-cols-2 gap-3 max-w-md mx-auto">
                      <div className="p-4 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-[10px] uppercase pw-t-dim font-bold">
                          Hari Paling Rajin
                        </div>
                        <div className="text-xl font-black pw-t-strong mt-0.5">
                          {summary.atmosphere.peakDayName}
                        </div>
                      </div>
                      <div className="p-4 rounded-2xl bg-black/55 border border-white/10">
                        <div className="text-[10px] uppercase pw-t-dim font-bold">
                          Jam Favorit
                        </div>
                        <div className="text-xl font-black pw-t-strong mt-0.5">
                          {summary.atmosphere.peakHourLabel}
                        </div>
                      </div>
                    </div>

                    {summary.atmosphere.favoriteApp && (
                      <div className="pw-stagger-5 p-4 rounded-2xl bg-black/55 border border-white/15 flex items-center gap-3.5 text-left max-w-md mx-auto">
                        <AppIcon
                          processName={summary.atmosphere.favoriteApp.id}
                          title={summary.atmosphere.favoriteApp.label}
                          sizeClass="w-12 h-12"
                          roundedClass="rounded-xl"
                        />
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase pw-t-dim">
                            Alat Tempur Utama
                          </div>
                          <div className="text-sm sm:text-base font-black pw-t-strong truncate">
                            {summary.atmosphere.favoriteApp.label}
                          </div>
                          <div className="text-xs pw-t-soft">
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
                  <div className="space-y-5 text-center my-auto">
                    <div className="pw-stagger-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-black/55 border border-white/15 text-xs font-bold pw-t-strong">
                      <Users className="w-3.5 h-3.5 pw-t-soft" />
                      Kembaran Komunitas
                    </div>

                    <div className="pw-stagger-2 flex items-center justify-center gap-4 py-2">
                      <div className="pw-orb-left">
                        <UserAvatar
                          name={summary.userName}
                          avatarUrl={summary.avatarUrl}
                          frame={avatarFrame}
                          sizeClass="w-20 h-20"
                          textSizeClass="text-xl"
                          ringClass="border-2 border-zinc-300"
                        />
                      </div>
                      <div
                        style={{ backgroundColor: '#f4f4f5', color: '#09090b' }}
                        className="px-3.5 py-1.5 rounded-full font-black text-xs shadow-lg"
                      >
                        {summary.communityTwin.similarityPct}% COCOK
                      </div>
                      <div className="pw-orb-right">
                        <UserAvatar
                          name={summary.communityTwin.name}
                          avatarUrl={summary.communityTwin.avatarUrl}
                          sizeClass="w-20 h-20"
                          textSizeClass="text-xl"
                          ringClass="border-2 border-zinc-400"
                        />
                      </div>
                    </div>

                    <div className="pw-stagger-3">
                      <div className="text-2xl font-black pw-t-strong">
                        {summary.communityTwin.name}
                      </div>
                      <div className="text-xs pw-t-dim mt-0.5">
                        @{summary.communityTwin.username} •{' '}
                        {summary.communityTwin.locationLabel} •{' '}
                        {summary.communityTwin.stageCode}
                      </div>
                      <p className="text-xs sm:text-sm pw-t-soft max-w-md mx-auto mt-2">
                        {summary.communityTwin.sharedHabitText}
                      </p>
                    </div>

                    <div className="pw-stagger-4 p-4 rounded-2xl bg-black/55 border border-white/15 text-left space-y-1 max-w-md mx-auto">
                      <div className="text-[10px] font-bold uppercase pw-t-dim">
                        Dari Koleksi Kembaranmu
                      </div>
                      <div className="text-base font-black pw-t-strong">
                        {summary.communityTwin.recommendationTitle}
                      </div>
                      <div className="text-xs pw-t-soft">
                        {summary.communityTwin.recommendationNote}
                      </div>
                      {!summary.communityTwin.isVirtual &&
                        summary.communityTwin.id &&
                        onInspectMember && (
                          <button
                            type="button"
                            onClick={() => {
                              closeStory();
                              onInspectMember(summary.communityTwin.id!);
                            }}
                            className="mt-2 text-xs font-bold pw-t-strong hover:underline cursor-pointer"
                          >
                            Lihat Profil di Leaderboard →
                          </button>
                        )}
                    </div>
                  </div>
                )}

                {activeSlideId === 'time-machine' && (
                  <div className="space-y-5 my-auto max-w-2xl mx-auto w-full">
                    <div className="pw-stagger-1 text-center space-y-1">
                      <div className="text-xs font-bold uppercase tracking-widest pw-t-dim">
                        Mesin Waktu Bulanan {summary.year}
                      </div>
                      <h3 className="text-2xl sm:text-3xl font-black pw-t-strong">
                        Puncak di Bulan {summary.atmosphere.peakMonthName}
                      </h3>
                      <p className="text-xs sm:text-sm pw-t-soft">
                        {summary.atmosphere.peakMonthMinutes.toLocaleString(
                          'id-ID'
                        )}{' '}
                        menit penuh fokus!
                      </p>
                    </div>

                    <div className="pw-stagger-2 p-5 rounded-3xl bg-black/55 border border-white/15 backdrop-blur-md">
                      <div className="h-44 sm:h-52 flex items-end justify-between gap-2">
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
                                className={`w-full rounded-t-lg transition-all duration-700 ${
                                  pt.isPeak
                                    ? 'bg-zinc-100 shadow-lg'
                                    : pt.minutes > 0
                                      ? 'bg-zinc-500/80'
                                      : 'bg-white/10'
                                }`}
                                style={{ height: `${hPct}%` }}
                              />
                              <span
                                className={`text-[10px] font-mono ${
                                  pt.isPeak
                                    ? 'pw-t-strong font-black'
                                    : 'pw-t-dim'
                                }`}
                              >
                                {pt.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pw-stagger-3 p-4 rounded-2xl bg-black/55 border border-white/15 space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="pw-t-soft">
                          Progres {summary.stageInfo.label}
                        </span>
                        <span className="pw-t-strong font-mono">
                          {summary.stageInfo.progressPct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-zinc-200"
                          style={{ width: `${summary.stageInfo.progressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeSlideId === 'summary' && (
                  <div
                    className={`my-auto gap-6 items-center ${
                      viewportMode === 'cinema'
                        ? 'grid md:grid-cols-2'
                        : 'space-y-3.5'
                    }`}
                  >
                    {/* Live Textured Poster Preview */}
                    <div
                      data-testid="wrapped-summary-poster"
                      style={{
                        backgroundColor: 'rgba(8, 12, 20, 0.34)',
                        backdropFilter: 'blur(16px) saturate(130%)',
                        WebkitBackdropFilter: 'blur(16px) saturate(130%)',
                      }}
                      className="pw-poster-emerge relative rounded-3xl border border-white/20 p-5 shadow-2xl"
                    >
                      <div
                        data-testid="wrapped-poster-bg"
                        className="absolute inset-0 rounded-[inherit] overflow-hidden pointer-events-none"
                      >
                        <div
                          className="absolute -inset-[28%] pointer-events-none pw-ambient-drift"
                          style={{
                            background: `radial-gradient(circle at 18% 16%, ${(WRAPPED_CARD_THEMES[cardTheme] || WRAPPED_VISUAL_STYLES.ocean).glowA}, transparent 58%), radial-gradient(circle at 86% 84%, ${(WRAPPED_CARD_THEMES[cardTheme] || WRAPPED_VISUAL_STYLES.ocean).glowB}, transparent 60%), radial-gradient(circle at 75% 22%, ${(WRAPPED_CARD_THEMES[cardTheme] || WRAPPED_VISUAL_STYLES.ocean).glowC}, transparent 56%)`,
                          }}
                        />
                        {(
                          WRAPPED_CARD_THEMES[cardTheme] ||
                          WRAPPED_VISUAL_STYLES.ocean
                        ).fluted && <div className="pw-fluted-glass" />}
                        <div className="pw-denoise-grain" />
                        <div key={cardTheme} className="pw-poster-sheen" />
                      </div>
                      <div className="relative z-10 space-y-4">
                        <div
                          className="pw-poster-item flex items-center justify-between"
                          style={{ animationDelay: '0.26s' }}
                        >
                          <span
                            className="inline-flex items-center gap-2 text-[11px] font-mono font-bold"
                            style={{ color: wrappedPalette.accent, opacity: 0.8 }}
                          >
                            <span
                              data-testid="wrapped-philia-logo-poster"
                              className="inline-flex shrink-0"
                            >
                              <PhiliaLogo
                                className="w-5 h-5 rounded-md"
                                withShadow={false}
                              />
                            </span>
                            <span>PHILIA WRAPPED {summary.year}</span>
                          </span>
                          <span
                            className="text-[10px] font-black px-2.5 py-0.5 rounded-md bg-white/10 border border-white/25 backdrop-blur-sm"
                            style={{ color: wrappedPalette.accent }}
                          >
                            {summary.jlptLevel}
                          </span>
                        </div>

                        <div
                          className="pw-poster-item"
                          style={{ animationDelay: '0.38s' }}
                        >
                          <div
                            className="text-2xl font-black truncate"
                            style={{ color: wrappedPalette.accent }}
                          >
                            {summary.userName}
                          </div>
                          <div
                            className="text-xs"
                            style={{ color: wrappedPalette.accent, opacity: 0.7 }}
                          >
                            {summary.persona.title}
                          </div>
                        </div>

                        <div
                          className="pw-poster-item grid grid-cols-3"
                          style={{ animationDelay: '0.50s' }}
                        >
                          {[
                            { value: `${summary.totalHours}j`, label: 'Durasi' },
                            {
                              value: `${summary.longestStreak}h`,
                              label: 'Streak',
                            },
                            {
                              value: `${(summary.totalChars / 1000).toFixed(1)}k`,
                              label: 'Kar JP',
                            },
                          ].map((stat, idx) => (
                            <div
                              key={stat.label}
                              className={`px-2 py-1 text-center ${
                                idx > 0 ? 'border-l' : ''
                              }`}
                              style={{ borderColor: 'rgba(255,255,255,0.14)' }}
                            >
                              <div
                                className="text-xl font-black leading-tight"
                                style={{ color: wrappedPalette.accent }}
                              >
                                {stat.value}
                              </div>
                              <div
                                className="text-[10px] font-semibold uppercase tracking-[0.18em]"
                                style={{
                                  color: wrappedPalette.accent,
                                  opacity: 0.5,
                                }}
                              >
                                {stat.label}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="space-y-1.5 pt-1">
                          {summary.topMedia.slice(0, 3).map((m, mIdx) => (
                            <div
                              key={`${m.rank}-${m.title}`}
                              className="pw-poster-item flex items-center justify-between text-xs"
                              style={{ animationDelay: `${0.64 + mIdx * 0.10}s` }}
                            >
                              <span
                                className="font-bold truncate max-w-[230px]"
                                style={{
                                  color: wrappedPalette.accent,
                                  opacity: 0.92,
                                }}
                              >
                                #{m.rank} {m.title}
                              </span>
                              <span
                                className="font-mono"
                                style={{
                                  color: wrappedPalette.accent,
                                  opacity: 0.6,
                                }}
                              >
                                {m.minutes}m
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Controls & Share Export Column */}
                    <div className="pw-poster-controls space-y-4">
                      <div className="space-y-1 hidden md:block">
                        <div className="text-xs font-bold uppercase tracking-widest pw-t-dim">
                          Bagikan Perjalananmu
                        </div>
                        <h3 className="text-2xl font-black pw-t-strong">
                          Simpan Poster HD {summary.year}
                        </h3>
                        <p className="text-xs pw-t-soft">
                          Pilih nuansa gelap &amp; rasio poster lalu unduh PNG
                          bertekstur denoise atau salin ringkasan untuk Discord.
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          {(
                            Object.keys(WRAPPED_CARD_THEMES) as WrappedCardTheme[]
                          ).map((tKey) => (
                            <button
                              key={tKey}
                              type="button"
                              data-testid={`wrapped-poster-theme-${tKey}`}
                              onClick={() => selectVisualStyle(tKey)}
                              title={`${WRAPPED_CARD_THEMES[tKey].label} — ${WRAPPED_CARD_THEMES[tKey].shortDesc}`}
                              className={`w-7 h-7 rounded-full border-2 cursor-pointer transition ${
                                cardTheme === tKey
                                  ? 'border-white scale-110'
                                  : 'border-zinc-700 opacity-75 hover:opacity-100'
                              }`}
                              style={{
                                background:
                                  WRAPPED_CARD_THEMES[tKey].swatchGradient,
                              }}
                            />
                          ))}
                        </div>

                        <div
                          className="flex items-center gap-1 rounded-xl bg-black/50 border border-white/15 p-1"
                          title="Otomatis mengikuti layar (HP: 9:16, Laptop/PC: 16:9). Klik untuk ganti manual."
                        >
                          {(['story', 'wide'] as const).map((fmt) => (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => {
                                exportFormatManualRef.current = true;
                                setExportFormat(fmt);
                              }}
                              style={
                                exportFormat === fmt
                                  ? {
                                      backgroundColor:
                                        'var(--app-accent-primary, #38bdf8)',
                                      color:
                                        'var(--app-accent-contrast, #06131f)',
                                    }
                                  : undefined
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition ${
                                exportFormat === fmt
                                  ? 'shadow-sm'
                                  : 'text-slate-300 hover:text-white'
                              }`}
                            >
                              {fmt === 'story' ? '9:16' : '16:9'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          data-testid="wrapped-download-png-btn"
                          disabled={exportingPng}
                          onClick={() => void handleDownloadPng()}
                          style={{ backgroundColor: '#f4f4f5', color: '#09090b' }}
                          className="py-3 px-4 rounded-xl font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 hover:brightness-95"
                        >
                          <Download className="w-4 h-4" />
                          {exportingPng ? 'Menyiapkan...' : 'Unduh PNG'}
                        </button>

                        <button
                          type="button"
                          data-testid="wrapped-copy-share-btn"
                          onClick={() => void handleCopyShare()}
                          className="py-3 px-4 rounded-xl bg-black/60 hover:bg-zinc-800 border border-white/20 pw-t-strong font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {copiedSummary ? (
                            <Check className="w-4 h-4 pw-t-strong" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                          {copiedSummary ? 'Disalin!' : 'Salin Ringkasan'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Putar ulang hanya di slide terakhir (tanpa tombol navigasi bawah) */}
              {slideIndex === SLIDE_ORDER.length - 1 && (
                <div
                  className={`relative z-20 shrink-0 w-full mx-auto flex justify-center pt-3 ${
                    viewportMode === 'cinema' ? 'max-w-5xl' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openStoryAt('intro')}
                    style={{ backgroundColor: '#f4f4f5', color: '#09090b' }}
                    className="px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer hover:brightness-95"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Putar Ulang
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
