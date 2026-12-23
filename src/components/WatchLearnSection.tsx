import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  ChevronRight,
  Clock,
  Eye,
  Flame,
  Hourglass,
  Languages,
  Layers,
  List,
  Loader2,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Search,
  Settings,
  Square,
  Subtitles,
  Trash2,
  Type,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ReaderDictPopup,
  type ActiveDictLookup,
} from './ReaderDictPopup';
import {
  tokenizeJapaneseText,
  type JapaneseToken,
} from '../lib/japaneseTextAnalyzer';
import { resolvePhiliaWordAudioUrl } from '../lib/philiaAudio';
import {
  VOCAB_CHANGED_EVENT,
  loadVocabStore,
  setWordVocabStatus,
  type VocabDictionaryMap,
  type VocabStatus,
} from '../lib/vocabTrackerStore';
import {
  DICT_UPDATED_EVENT,
  ensureBuiltinDictionaries,
  listInstalledDictionaries,
  loadDictPrefs,
  lookupWordInDictionaries,
  type DictImportProgress,
  type DictLookupResult,
  type InstalledDictionary,
} from '../lib/yomitanDictStore';
import {
  DEFAULT_WATCH_PREFS,
  addWatchPracticeSeconds,
  clearAllWatchData,
  computeWatchPracticeSummary,
  extractYouTubeVideoId,
  fetchYouTubeTranscriptViaCompanion,
  formatTimestamp,
  getYouTubeThumbnailUrl,
  loadSavedSentences,
  loadWatchHistory,
  loadWatchPracticeLog,
  loadWatchPrefs,
  mergeTranslationCues,
  parseSubtitleText,
  removeSavedSentence,
  removeWatchHistoryItem,
  saveWatchPrefs,
  toggleSaveSentence,
  translateTextToIndonesian,
  updateWatchProgress,
  upsertWatchHistoryItem,
  type SavedWatchSentence,
  type SavedWatchVideo,
  type TranscriptCue,
  type TranscriptTrackInfo,
  type WatchLearnPrefs,
  type WatchPracticeLog,
} from '../lib/youtubeTranscript';

type RightPanelTab = 'video' | 'transcript' | 'vocab' | 'practice';
type PracticeMode = 'menu' | 'dictation' | 'shadowing' | 'cloze';

const LANG_OPTIONS: Array<{ id: WatchLearnPrefs['lang']; label: string }> = [
  { id: 'ja', label: '日本語' },
  { id: 'en', label: 'English' },
  { id: 'de', label: 'Deutsch' },
];

const SPEED_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

/** Warna garis bawah frasa/kata persis seperti The Mars JLPT */
const CHUNK_COLORS = ['#3B82F6', '#F97316', '#10B981', '#A855F7'];

const STATUS_BADGE_MAP: Record<
  VocabStatus,
  { label: string; className: string }
> = {
  new: {
    label: 'Baru',
    className:
      'bg-slate-500/15 text-slate-500 dark:text-slate-300 border-slate-500/30',
  },
  learning: {
    label: 'Belajar',
    className:
      'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  },
  due: {
    label: 'Ulas',
    className:
      'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
  },
  known: {
    label: 'Hafal',
    className:
      'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  },
  ignored: {
    label: 'Abaikan',
    className:
      'bg-slate-500/15 text-slate-500 dark:text-slate-400 border-slate-500/30',
  },
};

function hasKanji(text: string): boolean {
  return /[\u4E00-\u9FAF\u3400-\u4DBF々ヶ]/.test(text);
}

async function speakJapaneseText(text: string, rate = 0.94): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  try {
    const audioUrl = await resolvePhiliaWordAudioUrl(clean);
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audio.playbackRate = rate;
      await audio.play();
      return;
    }
  } catch {
    // fallback to Web Speech API
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'ja-JP';
    u.rate = rate;
    window.speechSynthesis.speak(u);
  }
}

/** Retro TV icon mirroring The Mars JLPT header */
const RetroTvIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 48 48"
    className={className}
    fill="none"
    aria-hidden="true"
  >
    <rect
      x="6"
      y="14"
      width="36"
      height="26"
      rx="6"
      fill="#DCEBFF"
      stroke="#24324A"
      strokeWidth="2.5"
    />
    <rect
      x="10"
      y="18"
      width="22"
      height="18"
      rx="3.5"
      fill="#24324A"
    />
    <path d="M18 23.5L25.5 27L18 30.5V23.5Z" fill="#FFC94D" />
    <circle cx="36.5" cy="22.5" r="2.2" fill="#E5484D" />
    <circle cx="36.5" cy="29.5" r="2.2" fill="#3B82F6" />
    <path
      d="M18 8L24 14L30 8"
      stroke="#24324A"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="18" cy="7.5" r="2" fill="#E5484D" />
    <circle cx="30" cy="7.5" r="2" fill="#FFC94D" />
    <rect x="12" y="40" width="5" height="3" rx="1.5" fill="#24324A" />
    <rect x="31" y="40" width="5" height="3" rx="1.5" fill="#24324A" />
  </svg>
);

export const WatchLearnSection: React.FC = () => {
  const [prefs, setPrefs] = useState<WatchLearnPrefs>(() =>
    typeof window !== 'undefined' ? loadWatchPrefs() : DEFAULT_WATCH_PREFS
  );
  const [rightTab, setRightTab] = useState<RightPanelTab>('video');
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [history, setHistory] = useState<SavedWatchVideo[]>(() =>
    typeof window !== 'undefined' ? loadWatchHistory() : []
  );
  const [activeVideo, setActiveVideo] = useState<SavedWatchVideo | null>(null);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState('');
  const [localSubName, setLocalSubName] = useState('');
  const [localIdSubName, setLocalIdSubName] = useState('');
  const [tracks, setTracks] = useState<TranscriptTrackInfo[]>([]);

  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [translatingActive, setTranslatingActive] = useState(false);

  // Modals
  const [dataModalOpen, setDataModalOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // File refs
  const localVideoInputRef = useRef<HTMLInputElement | null>(null);
  const localSubInputRef = useRef<HTMLInputElement | null>(null);
  const localIdSubInputRef = useRef<HTMLInputElement | null>(null);

  // Vocab & saved sentences
  const [vocabMap, setVocabMap] = useState<VocabDictionaryMap>(() =>
    loadVocabStore()
  );
  const [savedSentences, setSavedSentences] = useState<SavedWatchSentence[]>(
    () => (typeof window !== 'undefined' ? loadSavedSentences() : [])
  );
  const [vocabSearch, setVocabSearch] = useState('');
  const [vocabFilter, setVocabFilter] = useState<'all' | VocabStatus>('all');
  const [activeLookup, setActiveLookup] = useState<ActiveDictLookup | null>(
    null
  );
  const [selectedTokenKey, setSelectedTokenKey] = useState<string | null>(null);
  const [installedDicts, setInstalledDicts] = useState<InstalledDictionary[]>(
    []
  );
  const [dictInstalling, setDictInstalling] = useState(false);
  const [dictProgress, setDictProgress] = useState<DictImportProgress | null>(
    null
  );

  // Practice modes (Dikte / Shadowing / Kuis isian)
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('menu');
  const [practiceLog, setPracticeLog] = useState<WatchPracticeLog>(() =>
    typeof window !== 'undefined'
      ? loadWatchPracticeLog()
      : { dailySeconds: {}, totalSeconds: 0 }
  );
  const [dictationInput, setDictationInput] = useState('');
  const [dictationChecked, setDictationChecked] = useState(false);
  const [clozeIdx, setClozeIdx] = useState(0);
  const [clozeInput, setClozeInput] = useState('');
  const [clozeRevealed, setClozeRevealed] = useState(false);

  // Shadowing MediaRecorder state
  const [isRecording, setIsRecording] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  // Player & scroll refs
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeCueRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef<number>(0);
  const lastCueIdxRef = useRef<number>(-1);
  const practiceTimerRef = useRef<number | null>(null);

  const updatePrefs = useCallback((patch: Partial<WatchLearnPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveWatchPrefs(next);
      return next;
    });
  }, []);

  // Revoke object URLs on unmount/change
  useEffect(() => {
    return () => {
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
    };
  }, [localVideoUrl]);

  useEffect(() => {
    return () => {
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);

  // Listen to vocab updates across app
  useEffect(() => {
    const onVocabChanged = () => setVocabMap({ ...loadVocabStore() });
    window.addEventListener(VOCAB_CHANGED_EVENT, onVocabChanged);
    return () =>
      window.removeEventListener(VOCAB_CHANGED_EVENT, onVocabChanged);
  }, []);

  // Track installed Yomitan dictionaries (Jitendex JP-ID 2026.12.21.0)
  const refreshInstalledDicts = useCallback(async () => {
    try {
      const list = await listInstalledDictionaries();
      setInstalledDicts(list);
    } catch {
      // ignore IndexedDB unavailable
    }
  }, []);

  useEffect(() => {
    void refreshInstalledDicts();
    const onDictUpdated = () => {
      void refreshInstalledDicts();
    };
    window.addEventListener(DICT_UPDATED_EVENT, onDictUpdated);
    return () => window.removeEventListener(DICT_UPDATED_EVENT, onDictUpdated);
  }, [refreshInstalledDicts]);

  const jitendexInstalled = useMemo(
    () =>
      installedDicts.find(
        (d) => d.title.trim().toLowerCase() === 'jitendex jp-id'
      ) ?? null,
    [installedDicts]
  );
  const isJitendexUpToDate =
    Boolean(jitendexInstalled) &&
    jitendexInstalled?.revision === '2026.12.21.0';

  const handleInstallBuiltinDicts = useCallback(async () => {
    if (dictInstalling) return;
    setDictInstalling(true);
    setDictProgress({
      phase: 'reading',
      message: 'Menyiapkan Jitendex JP-ID 2026.12.21.0...',
      pct: 1,
      entriesSoFar: 0,
    });
    try {
      const installed = await ensureBuiltinDictionaries(
        (p) => setDictProgress(p),
        { force: true }
      );
      await refreshInstalledDicts();
      if (installed.length > 0) {
        toast.success(
          `Kamus ${installed.map((d) => d.title).join(', ')} siap dipakai!`
        );
      } else {
        toast.success('Jitendex JP-ID 2026.12.21.0 sudah aktif.');
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal memasang kamus Jitendex JP-ID.'
      );
    } finally {
      setDictInstalling(false);
      setDictProgress(null);
    }
  }, [dictInstalling, refreshInstalledDicts]);

  // Practice time tracker when user is in any active practice mode
  useEffect(() => {
    if (practiceMode === 'menu') {
      if (practiceTimerRef.current) {
        window.clearInterval(practiceTimerRef.current);
        practiceTimerRef.current = null;
      }
      return;
    }
    practiceTimerRef.current = window.setInterval(() => {
      setPracticeLog(addWatchPracticeSeconds(15));
    }, 15000);
    return () => {
      if (practiceTimerRef.current) {
        window.clearInterval(practiceTimerRef.current);
        practiceTimerRef.current = null;
      }
    };
  }, [practiceMode]);

  // Player commands (works for both YouTube iframe and local <video>)
  const isEmbeddableYouTube =
    Boolean(activeVideo) &&
    !localVideoUrl &&
    Boolean(activeVideo && !activeVideo.videoId.startsWith('local-'));

  const sendYtCommand = useCallback(
    (func: string, args: unknown[] = []) => {
      const win = ytIframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    },
    []
  );

  const pausePlayback = useCallback(() => {
    if (localVideoUrl && htmlVideoRef.current) {
      htmlVideoRef.current.pause();
    } else if (isEmbeddableYouTube) {
      sendYtCommand('pauseVideo');
    }
    setIsPlaying(false);
  }, [localVideoUrl, isEmbeddableYouTube, sendYtCommand]);

  const resumePlayback = useCallback(() => {
    if (localVideoUrl && htmlVideoRef.current) {
      void htmlVideoRef.current.play();
    } else if (isEmbeddableYouTube) {
      sendYtCommand('playVideo');
    }
    setIsPlaying(true);
  }, [localVideoUrl, isEmbeddableYouTube, sendYtCommand]);

  const togglePlayPause = useCallback(() => {
    if (isPlaying) pausePlayback();
    else resumePlayback();
  }, [isPlaying, pausePlayback, resumePlayback]);

  const seekToSeconds = useCallback(
    (sec: number, autoPlay = true) => {
      const safe = Math.max(0, sec);
      setCurrentTimeSec(safe);
      if (localVideoUrl && htmlVideoRef.current) {
        htmlVideoRef.current.currentTime = safe;
        if (autoPlay) void htmlVideoRef.current.play();
      } else if (isEmbeddableYouTube) {
        sendYtCommand('seekTo', [safe, true]);
        if (autoPlay) sendYtCommand('playVideo');
      }
      if (autoPlay) setIsPlaying(true);
    },
    [localVideoUrl, isEmbeddableYouTube, sendYtCommand]
  );

  const cycleSpeed = useCallback(() => {
    const idx = SPEED_STEPS.indexOf(prefs.playbackRate);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    updatePrefs({ playbackRate: next });
    if (localVideoUrl && htmlVideoRef.current) {
      htmlVideoRef.current.playbackRate = next;
    } else if (isEmbeddableYouTube) {
      sendYtCommand('setPlaybackRate', [next]);
    }
    toast(`Kecepatan ${next}×`, { duration: 1000 });
  }, [
    prefs.playbackRate,
    updatePrefs,
    localVideoUrl,
    isEmbeddableYouTube,
    sendYtCommand,
  ]);

  // Listen to YouTube iframe infoDelivery events
  useEffect(() => {
    if (!isEmbeddableYouTube) return;
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return;
      }
      try {
        const data =
          typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.event === 'infoDelivery' && data.info) {
          if (typeof data.info.currentTime === 'number') {
            const sec = data.info.currentTime;
            setCurrentTimeSec(sec);
            if (activeVideo && Math.abs(sec - lastSavedSecRef.current) >= 8) {
              lastSavedSecRef.current = sec;
              setHistory(updateWatchProgress(activeVideo.videoId, sec));
            }
          }
          if (typeof data.info.playerState === 'number') {
            setIsPlaying(data.info.playerState === 1);
          }
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isEmbeddableYouTube, activeVideo]);

  useEffect(() => {
    if (!isEmbeddableYouTube) return;
    const ping = () => {
      const win = ytIframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 'philia-yt' }),
        '*'
      );
      sendYtCommand('addEventListener', ['onStateChange']);
      sendYtCommand('setPlaybackRate', [prefs.playbackRate]);
    };
    const t1 = window.setTimeout(ping, 800);
    const t2 = window.setTimeout(ping, 2200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [activeVideo?.videoId, isEmbeddableYouTube, prefs.playbackRate, sendYtCommand]);

  // Active cue index & pause/loop automation
  const activeCueIndex = useMemo(() => {
    if (!activeVideo || activeVideo.cues.length === 0) return -1;
    const nowMs = currentTimeSec * 1000;
    let found = -1;
    for (let i = 0; i < activeVideo.cues.length; i += 1) {
      const cue = activeVideo.cues[i];
      if (nowMs >= cue.startMs && nowMs < cue.startMs + cue.durationMs) {
        return i;
      }
      if (nowMs >= cue.startMs) found = i;
    }
    return found;
  }, [activeVideo, currentTimeSec]);

  const activeCue =
    activeVideo && activeCueIndex >= 0
      ? activeVideo.cues[activeCueIndex]
      : activeVideo?.cues[0] ?? null;
  const isUpcomingPreview =
    activeVideo &&
    activeVideo.cues.length > 0 &&
    currentTimeSec * 1000 < activeVideo.cues[0].startMs;

  useEffect(() => {
    if (!activeVideo || !isPlaying) return;
    if (
      lastCueIdxRef.current >= 0 &&
      activeCueIndex !== lastCueIdxRef.current
    ) {
      const prevCue = activeVideo.cues[lastCueIdxRef.current];
      if (prefs.repeatForever && prevCue) {
        seekToSeconds(prevCue.startMs / 1000, true);
        return;
      }
      if (prefs.pausePerSentence) {
        pausePlayback();
      }
    }
    lastCueIdxRef.current = activeCueIndex;
  }, [
    activeCueIndex,
    activeVideo,
    isPlaying,
    prefs.pausePerSentence,
    prefs.repeatForever,
    pausePlayback,
    seekToSeconds,
  ]);

  // Auto-scroll active cue inside Transkrip
  useEffect(() => {
    if (
      prefs.autoScroll &&
      rightTab === 'transcript' &&
      activeCueRef.current
    ) {
      activeCueRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeCueIndex, prefs.autoScroll, rightTab]);

  // Keyboard shortcuts (Space, J, R, ArrowLeft, ArrowRight) mirroring The Mars JLPT
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!activeVideo) return;
      if (e.key === ' ') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === 'j') {
        seekToSeconds(currentTimeSec - 3, isPlaying);
      } else if (e.key.toLowerCase() === 'r' && activeCue) {
        seekToSeconds(activeCue.startMs / 1000, true);
      } else if (e.key === 'ArrowLeft' && activeVideo.cues.length > 0) {
        const prev = Math.max(0, activeCueIndex - 1);
        seekToSeconds(activeVideo.cues[prev].startMs / 1000, isPlaying);
      } else if (e.key === 'ArrowRight' && activeVideo.cues.length > 0) {
        const next = Math.min(
          activeVideo.cues.length - 1,
          activeCueIndex + 1
        );
        seekToSeconds(activeVideo.cues[next].startMs / 1000, isPlaying);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeVideo,
    activeCue,
    activeCueIndex,
    currentTimeSec,
    isPlaying,
    togglePlayPause,
    seekToSeconds,
  ]);

  // Auto-translate active cue + nearby cues to Indonesian when toggle is ON
  useEffect(() => {
    if (!prefs.showTranslation || !activeVideo || !activeCue) return;
    if (activeCue.translation) return;
    let cancelled = false;
    setTranslatingActive(true);
    translateTextToIndonesian(activeCue.text, prefs.lang)
      .then((tr) => {
        if (cancelled || !tr) return;
        setActiveVideo((prev) => {
          if (!prev || prev.videoId !== activeVideo.videoId) return prev;
          return {
            ...prev,
            cues: prev.cues.map((c) =>
              c.id === activeCue.id ? { ...c, translation: tr } : c
            ),
          };
        });
      })
      .finally(() => {
        if (!cancelled) setTranslatingActive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [prefs.showTranslation, prefs.lang, activeVideo?.videoId, activeCue?.id]);

  // Tokenize cues & compute real unique-word stats from vocabTrackerStore
  const tokenizedCues = useMemo(() => {
    const map = new Map<string, JapaneseToken[]>();
    if (!activeVideo) return map;
    for (const cue of activeVideo.cues) {
      map.set(cue.id, tokenizeJapaneseText(cue.text));
    }
    return map;
  }, [activeVideo?.cues]);

  const videoVocabStats = useMemo(() => {
    const unique = new Set<string>();
    let known = 0;
    let learning = 0;
    for (const toks of tokenizedCues.values()) {
      for (const tok of toks) {
        if (!tok.isWord || tok.pos === 'particle' || tok.pos === 'other') {
          continue;
        }
        const key = tok.lemma || tok.surface;
        if (unique.has(key)) continue;
        unique.add(key);
        const st = vocabMap[key]?.status;
        if (st === 'known') known += 1;
        else if (st === 'learning' || st === 'due') learning += 1;
      }
    }
    const total = unique.size;
    const knownPct = total > 0 ? Math.round((known / total) * 100) : 0;
    const learningPct = total > 0 ? Math.round((learning / total) * 100) : 0;
    const newPct = Math.max(0, 100 - knownPct - learningPct);
    return { total, knownPct, learningPct, newPct };
  }, [tokenizedCues, vocabMap]);

  const filteredCues = useMemo(() => {
    if (!activeVideo) return [];
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return activeVideo.cues;
    return activeVideo.cues.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        (c.translation || '').toLowerCase().includes(q)
    );
  }, [activeVideo, transcriptQuery]);

  // Load YouTube video + auto-fetch transcript via companion
  const handleLoadYouTube = useCallback(
    async (raw?: string, overrideLang?: string) => {
      const input = (raw ?? urlInput).trim();
      const videoId = extractYouTubeVideoId(input);
      if (!videoId) {
        toast.error('Link atau ID YouTube tidak valid.');
        return;
      }

      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
        setLocalVideoUrl(null);
        setLocalVideoName('');
      }

      setLoading(true);
      setErrorMsg(null);
      const targetLang = overrideLang || prefs.lang;
      const existing = history.find((v) => v.videoId === videoId);
      const baseVideo: SavedWatchVideo = existing ?? {
        videoId,
        title: `YouTube Video (${videoId})`,
        thumbnailUrl: getYouTubeThumbnailUrl(videoId),
        durationSec: 0,
        lastPositionSec: 0,
        languageCode: targetLang,
        cues: [],
        updatedAt: Date.now(),
      };
      setActiveVideo(baseVideo);
      setCurrentTimeSec(baseVideo.lastPositionSec || 0);
      lastSavedSecRef.current = baseVideo.lastPositionSec || 0;

      try {
        const res = await fetchYouTubeTranscriptViaCompanion(
          videoId,
          targetLang
        );
        const saved: SavedWatchVideo = {
          videoId,
          title: res.title,
          author: res.author,
          thumbnailUrl: getYouTubeThumbnailUrl(videoId),
          durationSec: res.durationSec,
          lastPositionSec: existing?.lastPositionSec ?? 0,
          languageCode: res.languageCode,
          cues: res.cues,
          updatedAt: Date.now(),
        };
        setActiveVideo(saved);
        setTracks(res.availableTracks);
        setHistory(upsertWatchHistoryItem(saved));
        setRightTab('transcript');
        toast.success(`Transkrip dimuat (${res.cues.length} kalimat)`);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Companion lokal belum aktif.';
        setErrorMsg(
          `${msg} Video tetap bisa diputar — kamu bisa pakai menu "File sendiri" untuk memuat .srt/.vtt/.ass atau tempel transkrip manual.`
        );
        setHistory(upsertWatchHistoryItem(baseVideo));
        if (baseVideo.cues.length > 0) setRightTab('transcript');
      } finally {
        setLoading(false);
      }
    },
    [urlInput, prefs.lang, history, localVideoUrl]
  );

  const handlePasteClipboard = useCallback(async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt.trim()) {
        setUrlInput(txt.trim());
        toast.success('Link ditempel');
      }
    } catch {
      toast.error('Tidak bisa baca clipboard. Tempel manual (Ctrl+V).');
    }
  }, []);

  const handleOpenSavedVideo = useCallback(
    (video: SavedWatchVideo) => {
      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
        setLocalVideoUrl(null);
      }
      setActiveVideo(video);
      setUrlInput(`https://www.youtube.com/watch?v=${video.videoId}`);
      setCurrentTimeSec(video.lastPositionSec || 0);
      lastSavedSecRef.current = video.lastPositionSec || 0;
      setErrorMsg(null);
      setRightTab(video.cues.length > 0 ? 'transcript' : 'video');
    },
    [localVideoUrl]
  );

  const handleDeleteSavedVideo = useCallback(
    (e: React.MouseEvent, videoId: string) => {
      e.stopPropagation();
      setHistory(removeWatchHistoryItem(videoId));
      if (activeVideo?.videoId === videoId) setActiveVideo(null);
      toast.success('Video dihapus dari riwayat');
    },
    [activeVideo]
  );

  // "File sendiri": local video + subtitle asli + subtitle Indonesia
  const handlePickLocalVideo = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (localVideoUrl) URL.revokeObjectURL(localVideoUrl);
      const url = URL.createObjectURL(file);
      setLocalVideoUrl(url);
      setLocalVideoName(file.name);
      setActiveVideo((prev) => ({
        videoId: `local-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        thumbnailUrl: '',
        durationSec: 0,
        lastPositionSec: 0,
        languageCode: prefs.lang,
        cues: prev?.cues ?? [],
        updatedAt: Date.now(),
      }));
      setErrorMsg(null);
      toast.success(`Video lokal "${file.name}" dimuat`);
    },
    [localVideoUrl, prefs.lang]
  );

  const handlePickOriginalSub = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const cues = parseSubtitleText(await file.text());
      if (cues.length === 0) {
        toast.error('Tidak ditemukan baris subtitle yang valid.');
        return;
      }
      setLocalSubName(file.name);
      setActiveVideo((prev) => {
        const next: SavedWatchVideo = prev
          ? { ...prev, cues, updatedAt: Date.now() }
          : {
              videoId: `local-${Date.now()}`,
              title: file.name.replace(/\.[^.]+$/, ''),
              thumbnailUrl: '',
              durationSec: Math.ceil(
                (cues[cues.length - 1].startMs +
                  cues[cues.length - 1].durationMs) /
                  1000
              ),
              lastPositionSec: 0,
              languageCode: prefs.lang,
              cues,
              updatedAt: Date.now(),
            };
        if (!next.videoId.startsWith('local-')) {
          setHistory(upsertWatchHistoryItem(next));
        }
        return next;
      });
      setErrorMsg(null);
      setRightTab('transcript');
      toast.success(`Subtitle "${file.name}" dimuat (${cues.length} kalimat)`);
    },
    [prefs.lang]
  );

  const handlePickIndonesianSub = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const idCues = parseSubtitleText(await file.text());
      if (idCues.length === 0) {
        toast.error('File subtitle Indonesia tidak valid.');
        return;
      }
      setLocalIdSubName(file.name);
      setActiveVideo((prev) => {
        if (!prev || prev.cues.length === 0) {
          toast.error('Muat subtitle bahasa asli terlebih dahulu.');
          return prev;
        }
        const merged = mergeTranslationCues(prev.cues, idCues);
        const next = { ...prev, cues: merged, updatedAt: Date.now() };
        if (!next.videoId.startsWith('local-')) {
          setHistory(upsertWatchHistoryItem(next));
        }
        toast.success(`Subtitle Indonesia disinkronkan (${idCues.length} baris)`);
        return next;
      });
    },
    []
  );

  const handleApplyPastedTranscript = useCallback(() => {
    const cues = parseSubtitleText(pasteText);
    if (cues.length === 0) {
      toast.error('Teks transkrip masih kosong.');
      return;
    }
    setActiveVideo((prev) => {
      const next: SavedWatchVideo = prev
        ? { ...prev, cues, updatedAt: Date.now() }
        : {
            videoId: extractYouTubeVideoId(urlInput) || `local-${Date.now()}`,
            title: 'Transkrip Tempelan',
            thumbnailUrl: extractYouTubeVideoId(urlInput)
              ? getYouTubeThumbnailUrl(extractYouTubeVideoId(urlInput)!)
              : '',
            durationSec: Math.ceil(
              (cues[cues.length - 1].startMs +
                cues[cues.length - 1].durationMs) /
                1000
            ),
            lastPositionSec: 0,
            languageCode: prefs.lang,
            cues,
            updatedAt: Date.now(),
          };
      if (!next.videoId.startsWith('local-')) {
        setHistory(upsertWatchHistoryItem(next));
      }
      return next;
    });
    setPasteOpen(false);
    setPasteText('');
    setErrorMsg(null);
    setRightTab('transcript');
    toast.success(`Transkrip dimuat (${cues.length} kalimat)`);
  }, [pasteText, urlInput, prefs.lang]);

  // Save current sentence to Kata Saya
  const isCurrentSentenceSaved = useMemo(() => {
    if (!activeVideo || !activeCue) return false;
    return savedSentences.some(
      (s) => s.text === activeCue.text && s.videoId === activeVideo.videoId
    );
  }, [activeVideo, activeCue, savedSentences]);

  const handleToggleSaveSentence = useCallback(() => {
    if (!activeVideo || !activeCue) return;
    const { list, added } = toggleSaveSentence({
      videoId: activeVideo.videoId,
      videoTitle: activeVideo.title,
      startMs: activeCue.startMs,
      text: activeCue.text,
      translation: activeCue.translation,
    });
    setSavedSentences(list);
    toast.success(
      added
        ? 'Kalimat disimpan ke Kata Saya'
        : 'Kalimat dihapus dari Kata Saya'
    );
  }, [activeVideo, activeCue]);

  // Click any word -> optional pause + Yomitan popup
  const handleWordClick = useCallback(
    async (
      tok: JapaneseToken,
      tokenDomKey: string,
      e: React.MouseEvent<HTMLButtonElement>
    ) => {
      e.stopPropagation();
      if (prefs.pauseOnWordClick && isPlaying) {
        pausePlayback();
      }
      setSelectedTokenKey(tokenDomKey);
      const rect = e.currentTarget.getBoundingClientRect();
      const key = tok.lemma || tok.surface;
      const existingStatus = vocabMap[key]?.status ?? 'new';

      let dictResult: DictLookupResult;
      try {
        dictResult = await lookupWordInDictionaries(tok.lemma || tok.surface, {
          maxResults: 10,
        });
      } catch {
        dictResult = {
          queryText: tok.surface,
          matchedText: tok.surface,
          candidates: [tok.surface],
          entries: [],
          elapsedMs: 0,
        };
      }

      if (dictResult.entries.length === 0 && (tok.meaning || tok.reading)) {
        const fallbackGloss =
          tok.meaning ||
          'Pasang kamus Yomitan (JMdict / Daijisen) di Library → Reader → Kamus untuk definisi lengkap.';
        dictResult = {
          ...dictResult,
          matchedText: tok.surface,
          entries: [
            {
              expression: tok.lemma || tok.surface,
              reading: tok.reading || tok.surface,
              matchedSurface: tok.surface,
              dictId: 'philia-core',
              dictTitle: 'Core Lexicon (Philia)',
              dictPriority: 0,
              tags: tok.pos ? [tok.pos] : [],
              rules: [],
              score: 0,
              glossary: [fallbackGloss],
              display: {
                info: [],
                senses: [
                  {
                    tags: tok.pos ? [tok.pos] : [],
                    glosses: [fallbackGloss],
                    notes: [],
                    examples: [],
                    xrefs: [],
                  },
                ],
                notes: [],
                examples: [],
                xrefs: [],
              },
              pitches: typeof tok.pitchNum === 'number' ? [tok.pitchNum] : [],
              freqs: [],
            },
          ],
        };
      }

      setActiveLookup({
        result: dictResult,
        anchorRect: {
          top: rect.top,
          left: rect.left,
          bottom: rect.bottom,
          width: rect.width,
        },
        selectedStatus: existingStatus,
      });
    },
    [prefs.pauseOnWordClick, isPlaying, pausePlayback, vocabMap]
  );

  const handleSetVocabStatus = useCallback(
    (lemma: string, status: VocabStatus) => {
      const next = setWordVocabStatus(lemma, status);
      setVocabMap({ ...next });
      setActiveLookup((prev) =>
        prev ? { ...prev, selectedStatus: status } : null
      );
      toast.success(
        status === 'known'
          ? `"${lemma}" ditandai Hafal`
          : status === 'learning'
            ? `"${lemma}" disimpan ke Kata Saya`
            : `Status "${lemma}" diperbarui`
      );
    },
    []
  );

  // Render clickable tokens with colored underlines matching The Mars JLPT
  const renderInteractiveLine = (
    cue: TranscriptCue,
    variant: 'stage' | 'list'
  ) => {
    const tokens = tokenizedCues.get(cue.id) ?? [];
    let colorIdx = 0;
    return tokens.map((tok, i) => {
      if (!tok.isWord) {
        return (
          <span key={`${cue.id}-t-${i}`} className="text-slate-400">
            {tok.surface}
          </span>
        );
      }
      const isContent = tok.pos !== 'particle' && tok.pos !== 'other';
      const chunkColor =
        prefs.colorizeWords && isContent
          ? CHUNK_COLORS[colorIdx++ % CHUNK_COLORS.length]
          : undefined;
      const domKey = `${variant}-${cue.id}-${i}`;
      const isSelected = selectedTokenKey === domKey && Boolean(activeLookup);
      const showRuby =
        prefs.showFurigana && hasKanji(tok.surface) && tok.reading !== tok.surface;
      const inlineGloss =
        prefs.showGlossInline && tok.meaning && isContent
          ? tok.meaning.split(/[,;]/)[0]?.trim()
          : '';

      return (
        <button
          key={domKey}
          type="button"
          onClick={(e) => handleWordClick(tok, domKey, e)}
          style={
            chunkColor
              ? {
                  borderBottom: `2.5px solid ${chunkColor}`,
                  paddingBottom: '2px',
                }
              : undefined
          }
          className={`inline-flex flex-col items-center rounded-sm px-0.5 transition-colors cursor-pointer ${
            isSelected
              ? 'bg-blue-500/25 ring-1 ring-blue-400'
              : 'hover:bg-blue-500/15'
          } ${variant === 'stage' ? 'leading-[1.9]' : 'leading-[1.7]'}`}
        >
          {showRuby ? (
            <ruby className="ruby-align-center">
              {tok.surface}
              <rt className="text-[0.55em] font-normal text-slate-500 dark:text-slate-400 select-none">
                {tok.reading}
              </rt>
            </ruby>
          ) : (
            <span>{tok.surface}</span>
          )}
          {inlineGloss && (
            <span className="text-[10px] leading-tight text-slate-400 font-normal max-w-[90px] truncate">
              {inlineGloss}
            </span>
          )}
        </button>
      );
    });
  };

  // Chunk breakdown chips ("Arti per bagian")
  const getChunkChips = useCallback(
    (cueId: string) => {
      const tokens = tokenizedCues.get(cueId) ?? [];
      const chips: Array<{
        surface: string;
        meaning: string;
        color: string;
      }> = [];
      let colorIdx = 0;
      for (const tok of tokens) {
        if (!tok.isWord || tok.pos === 'particle' || tok.pos === 'other') {
          continue;
        }
        const color = CHUNK_COLORS[colorIdx++ % CHUNK_COLORS.length];
        const custom = vocabMap[tok.lemma || tok.surface]?.customMeaning;
        const meaning = (custom || tok.meaning || '')
          .split(/[,;]/)[0]
          ?.trim();
        if (!meaning) continue;
        chips.push({ surface: tok.surface, meaning, color });
        if (chips.length >= 8) break;
      }
      return chips;
    },
    [tokenizedCues, vocabMap]
  );

  // Shadowing microphone recording
  const toggleShadowRecording = useCallback(async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recordChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: 'audio/webm' });
        if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
        setRecordedAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      toast.error('Izin mikrofon ditolak atau perangkat tidak tersedia.');
    }
  }, [isRecording, recordedAudioUrl]);

  // Kata Saya entries
  const vocabEntries = useMemo(() => {
    const q = vocabSearch.trim().toLowerCase();
    return Object.entries(vocabMap)
      .filter(([, entry]) =>
        vocabFilter === 'all' ? true : entry.status === vocabFilter
      )
      .filter(([word, entry]) => {
        if (!q) return true;
        return (
          word.toLowerCase().includes(q) ||
          (entry.customMeaning || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  }, [vocabMap, vocabFilter, vocabSearch]);

  // Cloze quiz candidates from saved words inside active video cues
  const clozeItems = useMemo(() => {
    if (!activeVideo) return [];
    const savedWords = Object.keys(vocabMap).filter(
      (w) => vocabMap[w]?.status === 'learning' || vocabMap[w]?.status === 'due'
    );
    const items: Array<{ word: string; sentence: string; blanked: string }> =
      [];
    for (const word of savedWords) {
      const hit = activeVideo.cues.find((c) => c.text.includes(word));
      if (hit) {
        items.push({
          word,
          sentence: hit.text,
          blanked: hit.text.replace(word, '＿＿＿＿'),
        });
      }
      if (items.length >= 20) break;
    }
    return items;
  }, [activeVideo, vocabMap]);

  const practiceSummary = useMemo(
    () => computeWatchPracticeSummary(practiceLog),
    [practiceLog]
  );
  const maxChartMin = Math.max(
    1,
    ...practiceSummary.last7Days.map((d) => d.minutes)
  );

  const isDarkTheme =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');
  const dictPrefs = useMemo(() => loadDictPrefs(), [activeLookup]);

  const progressPct =
    activeVideo && activeVideo.cues.length > 0 && activeCueIndex >= 0
      ? Math.round(((activeCueIndex + 1) / activeVideo.cues.length) * 100)
      : 0;

  const togglePills: Array<{
    key: keyof WatchLearnPrefs;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'pausePerSentence',
      label: 'Jeda per kalimat',
      icon: <Pause className="w-3 h-3" />,
    },
    {
      key: 'repeatForever',
      label: 'Ulang terus',
      icon: <Repeat className="w-3 h-3" />,
    },
    {
      key: 'showFurigana',
      label: 'Furigana',
      icon: <Type className="w-3 h-3" />,
    },
    {
      key: 'showJlpt',
      label: 'JLPT',
      icon: <Layers className="w-3 h-3" />,
    },
    {
      key: 'showTranslation',
      label: 'Terjemahan',
      icon: <Eye className="w-3 h-3" />,
    },
    {
      key: 'showChunkBreakdown',
      label: 'Arti per bagian',
      icon: <List className="w-3 h-3" />,
    },
    {
      key: 'showGlossInline',
      label: 'Arti di bawah frasa',
      icon: <Languages className="w-3 h-3" />,
    },
    {
      key: 'pauseOnWordClick',
      label: 'Jeda saat ketuk kata',
      icon: <Pause className="w-3 h-3" />,
    },
    {
      key: 'showTimestampOnSub',
      label: 'Waktu subtitle',
      icon: <Clock className="w-3 h-3" />,
    },
    {
      key: 'colorizeWords',
      label: 'Warna kata',
      icon: <Subtitles className="w-3 h-3" />,
    },
    {
      key: 'largeText',
      label: 'Huruf besar',
      icon: <Type className="w-3.5 h-3.5" />,
    },
  ];

  const activeStageChips =
    activeCue && prefs.showChunkBreakdown ? getChunkChips(activeCue.id) : [];

  return (
    <div className="space-y-4">
      {/* HEADER matching The Mars JLPT */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <RetroTvIcon className="w-11 h-11 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight">
              Nonton <span className="text-blue-500">&amp;</span> Belajar
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {activeVideo
                ? activeVideo.title
                : 'Belajar bahasa dari video · ketuk kata di subtitle untuk melihat artinya'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Bahasa video"
            className="inline-flex items-center rounded-full bg-slate-100 dark:bg-[#1a1d24] border border-slate-200 dark:border-slate-700/70 p-0.5"
          >
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ lang: opt.id })}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                  prefs.lang === opt.id
                    ? 'bg-blue-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDataModalOpen(true)}
            title="Data & akun"
            className="relative w-9 h-9 rounded-full bg-slate-100 dark:bg-[#1a1d24] border border-slate-200 dark:border-slate-700/70 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-blue-500/50 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#1a1d24]" />
          </button>
        </div>
      </header>

      {/* MAIN 2-COLUMN GRID matching exact 1fr / 340-420px proportions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)] lg:items-start">
        {/* LEFT COLUMN */}
        <div className="space-y-4 min-w-0">
          {/* VIDEO / THEATER STAGE */}
          <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black shadow-lg">
            {localVideoUrl ? (
              <div className="relative aspect-video w-full bg-black">
                <video
                  ref={htmlVideoRef}
                  src={localVideoUrl}
                  controls
                  onTimeUpdate={(e) => {
                    setCurrentTimeSec(e.currentTarget.currentTime);
                  }}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  onRateChange={(e) => {
                    updatePrefs({
                      playbackRate: e.currentTarget.playbackRate,
                    });
                  }}
                  className="w-full h-full object-contain"
                />
              </div>
            ) : isEmbeddableYouTube && activeVideo ? (
              <div className="relative aspect-video w-full bg-[#0f172a]">
                <iframe
                  ref={ytIframeRef}
                  src={`https://www.youtube-nocookie.com/embed/${activeVideo.videoId}?enablejsapi=1&rel=0&modestbranding=1&start=${Math.floor(
                    activeVideo.lastPositionSec || 0
                  )}`}
                  title={activeVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="absolute inset-0 w-full h-full border-0"
                />
              </div>
            ) : (
              /* Theater curtain stage matching screenshot */
              <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-b from-[#17112b] via-[#21193b] to-[#110d1f] flex flex-col items-center justify-center px-6 py-8 text-center">
                {/* Side velvet curtains */}
                <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-20 bg-gradient-to-r from-[#8f1d3f] via-[#ab234d] to-transparent" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-20 bg-gradient-to-l from-[#8f1d3f] via-[#ab234d] to-transparent" />
                {/* Top scalloped valance */}
                <div
                  className="pointer-events-none absolute top-0 inset-x-0 h-8 opacity-95"
                  style={{
                    background:
                      'repeating-radial-gradient(circle at 28px 0px, #c02652 0px, #c02652 24px, #8f1d3f 25px, #8f1d3f 28px, transparent 29px)',
                  }}
                />
                {/* Spotlights */}
                <div className="pointer-events-none absolute -top-10 left-[22%] w-36 h-60 bg-amber-100/10 rotate-12 blur-2xl" />
                <div className="pointer-events-none absolute -top-10 right-[22%] w-36 h-60 bg-amber-100/10 -rotate-12 blur-2xl" />
                {/* Seat silhouettes at bottom */}
                <div className="pointer-events-none absolute bottom-0 inset-x-0 flex items-end justify-center gap-4 px-8 opacity-50">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div
                      key={i}
                      className="w-10 h-6 sm:h-8 rounded-t-2xl bg-[#19122e] border-t border-white/10"
                    />
                  ))}
                </div>

                <div className="relative z-10 max-w-lg w-full space-y-3">
                  <h2 className="text-lg sm:text-2xl font-extrabold text-white tracking-tight">
                    Tonton video Jepang, pahami setiap kata
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300/90 max-w-md mx-auto leading-relaxed">
                    Duduk santai, tempel link YouTube, atau pilih file video di
                    tab Video.
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleLoadYouTube();
                    }}
                    className="mx-auto mt-3 flex items-center gap-2 max-w-md rounded-2xl bg-[#10131c]/95 border border-white/15 pl-3.5 pr-1.5 py-1.5 shadow-2xl"
                  >
                    <span className="w-6 h-5 rounded-md bg-red-600 flex items-center justify-center shrink-0">
                      <Play className="w-3 h-3 fill-white text-white ml-0.5" />
                    </span>
                    <input
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="Tempel link YouTube…"
                      className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handlePasteClipboard}
                      className="text-xs font-semibold text-slate-300 hover:text-white px-2 py-1 cursor-pointer"
                    >
                      Tempel
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center justify-center rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-60 text-white text-xs font-bold px-4 py-2 transition cursor-pointer"
                    >
                      {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        'Muat'
                      )}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>

          {/* SUBTITLE & CONTROLS CARD (shown on both empty & loaded state!) */}
          <section
            aria-label="Subtitle"
            className="rounded-3xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161920] shadow-[0_4px_0_rgba(15,23,42,0.08)] dark:shadow-[0_4px_0_rgba(0,0,0,0.45)] p-5 sm:p-6 space-y-4"
          >
            {/* Top subtitle area */}
            {activeVideo && activeCue ? (
              <div className="space-y-3">
                {/* Status badge + Bookmark */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {isUpcomingPreview ? 'BERIKUTNYA' : 'SEKARANG'}
                    </span>
                    {prefs.showTimestampOnSub && (
                      <span className="text-[11px] font-mono text-slate-400">
                        {formatTimestamp(activeCue.startMs / 1000)}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleSaveSentence}
                    title="Simpan kalimat ini ke Kata Saya"
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      isCurrentSentenceSaved
                        ? 'text-blue-500 bg-blue-500/10'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
                    }`}
                  >
                    <Bookmark
                      className={`w-4 h-4 ${
                        isCurrentSentenceSaved ? 'fill-current' : ''
                      }`}
                    />
                  </button>
                </div>

                {/* Main Japanese clickable subtitle */}
                <div
                  className={`font-medium text-slate-900 dark:text-slate-100 flex flex-wrap items-end gap-x-1 gap-y-2 ${
                    prefs.largeText
                      ? 'text-2xl sm:text-3xl leading-[2.15]'
                      : 'text-xl sm:text-[1.35rem] leading-[2.1]'
                  }`}
                >
                  {renderInteractiveLine(activeCue, 'stage')}
                </div>

                {/* Indonesian Translation */}
                {prefs.showTranslation && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeCue.translation
                      ? activeCue.translation
                      : translatingActive
                        ? 'Menerjemahkan kalimat…'
                        : ''}
                  </p>
                )}

                {/* Phrase-chunk gloss chips ("Arti per bagian") */}
                {prefs.showChunkBreakdown && activeStageChips.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    {activeStageChips.map((chip, idx) => (
                      <div
                        key={`${chip.surface}-${idx}`}
                        style={{
                          boxShadow: `inset 0 -3px 0 ${chip.color}`,
                        }}
                        className="rounded-lg bg-slate-100 dark:bg-[#20242d] px-2.5 py-1 text-xs leading-tight"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {chip.surface}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {chip.meaning}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* JLPT / Dictionary status row */}
                {prefs.showJlpt && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-[#20242d] px-2.5 py-0.5 border border-slate-200 dark:border-slate-700/60">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isJitendexUpToDate
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                        }`}
                      />
                      {isJitendexUpToDate
                        ? 'Lookup: Jitendex JP-ID (2026.12.21.0)'
                        : jitendexInstalled
                          ? `Jitendex JP-ID lama (${jitendexInstalled.revision})`
                          : 'Kamus Jitendex JP-ID belum terpasang'}
                    </span>
                    {!isJitendexUpToDate && (
                      <button
                        type="button"
                        disabled={dictInstalling}
                        onClick={() => void handleInstallBuiltinDicts()}
                        className="inline-flex items-center gap-1 rounded-full bg-blue-500 hover:bg-blue-400 disabled:opacity-60 text-white px-2.5 py-0.5 font-semibold cursor-pointer"
                      >
                        {dictInstalling
                          ? `${dictProgress?.pct ?? 1}%`
                          : jitendexInstalled
                            ? 'Update kamus'
                            : 'Pasang Jitendex JP-ID'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Empty State matching screenshot */
              <div className="py-5 text-center space-y-3">
                <div className="relative w-28 h-24 mx-auto flex items-center justify-center">
                  <span className="absolute -top-0.5 left-1 w-7 h-7 rounded-lg bg-amber-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center -rotate-12">
                    あ
                  </span>
                  <span className="absolute top-0 right-1 w-7 h-7 rounded-lg bg-amber-200/80 dark:bg-amber-500/20 border border-amber-400/40 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center justify-center rotate-12">
                    A
                  </span>
                  <span className="absolute bottom-1 left-0 w-7 h-7 rounded-lg bg-emerald-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center rotate-6">
                    聞
                  </span>
                  <span className="absolute bottom-1 right-0 w-7 h-7 rounded-lg bg-sky-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center justify-center -rotate-6">
                    Ä
                  </span>
                  <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-inner">
                    <RetroTvIcon className="w-10 h-10" />
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {activeVideo && errorMsg
                    ? errorMsg
                    : 'Pilih video untuk mulai. Setiap kata di subtitle bisa diketuk.'}
                </p>
              </div>
            )}

            {/* Progress bar */}
            {activeVideo && activeVideo.cues.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[11px] font-mono text-slate-400">
                  {activeCueIndex >= 0 ? activeCueIndex + 1 : '–'} /{' '}
                  {activeVideo.cues.length}
                </div>
                <div className="h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Transport controls matching screenshot */}
            <div className="flex items-center justify-center gap-2 sm:gap-3 pt-1">
              <button
                type="button"
                disabled={!activeVideo || activeVideo.cues.length === 0}
                onClick={() => {
                  if (!activeVideo) return;
                  const prev = Math.max(0, activeCueIndex - 1);
                  seekToSeconds(activeVideo.cues[prev].startMs / 1000, isPlaying);
                }}
                title="Kalimat sebelumnya (←)"
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-blue-500/50 disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={!activeVideo}
                onClick={() => seekToSeconds(currentTimeSec - 3, isPlaying)}
                title="Mundur 3 detik (J)"
                className="h-9 px-3 rounded-full bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-500/50 disabled:opacity-40 cursor-pointer"
              >
                −3 dtk
              </button>

              <button
                type="button"
                disabled={!activeCue}
                onClick={() => {
                  if (activeCue) seekToSeconds(activeCue.startMs / 1000, true);
                }}
                title="Ulangi kalimat (R)"
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-blue-500/50 disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={!activeVideo}
                onClick={togglePlayPause}
                title="Putar / Jeda (Spasi)"
                className="w-12 h-12 rounded-full bg-blue-500 hover:bg-blue-400 disabled:opacity-50 text-white flex items-center justify-center shadow-lg shadow-blue-500/30 transition cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-white" />
                ) : (
                  <Play className="w-5 h-5 fill-white ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={cycleSpeed}
                title={`Kecepatan ${prefs.playbackRate}×, ketuk untuk ganti`}
                className="h-9 px-3 rounded-full bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-blue-500/50 cursor-pointer min-w-[44px]"
              >
                {prefs.playbackRate}×
              </button>

              <button
                type="button"
                disabled={!activeVideo || activeVideo.cues.length === 0}
                onClick={() => {
                  if (!activeVideo) return;
                  const next = Math.min(
                    activeVideo.cues.length - 1,
                    activeCueIndex + 1
                  );
                  seekToSeconds(activeVideo.cues[next].startMs / 1000, isPlaying);
                }}
                title="Kalimat berikutnya (→)"
                className="w-9 h-9 rounded-full bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-blue-500/50 disabled:opacity-40 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* 11 Toggle Pills matching screenshot */}
            <div className="flex flex-wrap justify-center gap-1.5 pt-2">
              {togglePills.map((pill) => {
                const active = Boolean(prefs[pill.key]);
                return (
                  <button
                    key={pill.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      updatePrefs({
                        [pill.key]: !prefs[pill.key],
                      } as Partial<WatchLearnPrefs>)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold border transition cursor-pointer ${
                      active
                        ? 'bg-blue-500/15 border-blue-500/60 text-blue-600 dark:text-blue-400'
                        : 'bg-slate-100/80 dark:bg-[#1e222b] border-slate-200 dark:border-slate-700/70 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {pill.icon}
                    <span>{pill.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT PANEL (STICKY 420px) matching The Mars JLPT */}
        <aside className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#161920] shadow-lg lg:sticky lg:top-20 lg:h-[calc(100dvh-6.5rem)]">
          {/* 4 Tabs */}
          <div
            role="tablist"
            className="grid grid-cols-4 gap-1 p-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#12151b]"
          >
            {(
              [
                { id: 'video', label: 'Video' },
                {
                  id: 'transcript',
                  label: 'Transkrip',
                  count: activeVideo?.cues.length || undefined,
                },
                { id: 'vocab', label: 'Kata Saya' },
                { id: 'practice', label: 'Latihan' },
              ] as Array<{ id: RightPanelTab; label: string; count?: number }>
            ).map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={rightTab === t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`py-2 px-1 rounded-full text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer truncate ${
                  rightTab === t.id
                    ? 'bg-white dark:bg-[#1f242e] text-slate-900 dark:text-white border border-blue-500/60 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                <span className="truncate">{t.label}</span>
                {typeof t.count === 'number' && t.count > 0 && (
                  <span className="rounded-md bg-blue-500/15 text-blue-600 dark:text-blue-400 px-1.5 py-0.5 text-[10px] font-mono">
                    {t.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Panel Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* ========== TAB 1: VIDEO ========== */}
            {rightTab === 'video' && (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleLoadYouTube();
                  }}
                  className="flex items-center gap-1.5 rounded-2xl bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 pl-2.5 pr-1.5 py-1.5"
                >
                  <span className="w-5 h-4 rounded bg-red-600 flex items-center justify-center shrink-0">
                    <Play className="w-2.5 h-2.5 fill-white text-white ml-0.5" />
                  </span>
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Tempel link YouTube…"
                    className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="text-[11px] font-semibold text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-1.5 cursor-pointer"
                  >
                    Tempel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-60 text-white text-xs font-bold px-3 py-1.5 cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      'Muat'
                    )}
                  </button>
                </form>

                {/* Lanjutkan menonton */}
                <div className="space-y-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Lanjutkan menonton
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Balik lagi ke adegan terakhirmu
                    </p>
                  </div>
                  {history.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada riwayat video. Tempel link YouTube di atas untuk
                      mulai.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {history.map((video) => (
                        <div
                          key={video.videoId}
                          onClick={() => handleOpenSavedVideo(video)}
                          className={`group flex items-center gap-3 rounded-2xl border p-2 transition cursor-pointer ${
                            activeVideo?.videoId === video.videoId
                              ? 'border-blue-500 bg-blue-500/5'
                              : 'border-slate-200 dark:border-slate-800 hover:border-blue-500/40 bg-slate-50/50 dark:bg-[#1b1f27]'
                          }`}
                        >
                          <div className="relative w-20 h-12 rounded-xl overflow-hidden bg-slate-800 shrink-0">
                            {video.thumbnailUrl ? (
                              <img
                                src={video.thumbnailUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-500">
                                <Play className="w-4 h-4" />
                              </div>
                            )}
                            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                              <span className="w-6 h-6 rounded-full bg-white/95 text-red-600 flex items-center justify-center shadow">
                                <Play className="w-3 h-3 fill-red-600 ml-0.5" />
                              </span>
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                              {video.title}
                            </p>
                            <p className="text-[10px] font-semibold text-blue-500 mt-0.5">
                              {video.lastPositionSec > 0
                                ? `Lanjut ${formatTimestamp(
                                    video.lastPositionSec
                                  )}${
                                    video.durationSec > 0
                                      ? ` / ${formatTimestamp(
                                          video.durationSec
                                        )}`
                                      : ''
                                  }`
                                : 'Mulai nonton'}
                              {video.cues.length > 0 &&
                                ` · ${video.cues.length} kalimat`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={(e) =>
                              handleDeleteSavedVideo(e, video.videoId)
                            }
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            title="Hapus"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* File sendiri (exact parity!) */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      File sendiri
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Putar video dan subtitle langsung dari perangkatmu
                    </p>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => localVideoInputRef.current?.click()}
                      className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#1e222b] hover:border-blue-500/50 px-3 py-2.5 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          File video
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {localVideoName || 'Belum dipilih'}
                        </div>
                      </div>
                      <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => localSubInputRef.current?.click()}
                      className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#1e222b] hover:border-blue-500/50 px-3 py-2.5 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Subtitle bahasa asli (.srt/.vtt/.ass)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {localSubName || 'Belum dipilih'}
                        </div>
                      </div>
                      <Subtitles className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => localIdSubInputRef.current?.click()}
                      className="w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#1e222b] hover:border-blue-500/50 px-3 py-2.5 text-left cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          Subtitle Indonesia (opsional)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {localIdSubName || 'Belum dipilih'}
                        </div>
                      </div>
                      <Languages className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPasteOpen(true)}
                      className="w-full rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500/50 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      Atau tempel transkrip manual…
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* ========== TAB 2: TRANSKRIP ========== */}
            {rightTab === 'transcript' && (
              <>
                {!activeVideo || activeVideo.cues.length === 0 ? (
                  <div className="py-16 px-4 text-center space-y-3">
                    <Subtitles className="w-8 h-8 mx-auto text-slate-400" />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Transkrip muncul setelah video &amp; subtitle dimuat.
                    </p>
                    <button
                      type="button"
                      onClick={() => localSubInputRef.current?.click()}
                      className="rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold px-4 py-2 cursor-pointer"
                    >
                      Import .srt / .vtt / .ass
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Search + Ikuti button */}
                    <div className="flex items-center gap-2">
                      <div className="flex-1 flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 px-3 py-2">
                        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          value={transcriptQuery}
                          onChange={(e) => setTranscriptQuery(e.target.value)}
                          placeholder="Cari di transkrip…"
                          className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                        />
                        {transcriptQuery && (
                          <button
                            type="button"
                            onClick={() => setTranscriptQuery('')}
                            className="text-slate-400 hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-pressed={prefs.autoScroll}
                        onClick={() =>
                          updatePrefs({ autoScroll: !prefs.autoScroll })
                        }
                        className={`rounded-xl px-3 py-2 text-xs font-bold border transition cursor-pointer shrink-0 ${
                          prefs.autoScroll
                            ? 'bg-blue-500 text-white border-blue-500'
                            : 'bg-slate-100 dark:bg-[#20242d] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Ikuti
                      </button>
                    </div>

                    {tracks.length > 1 && (
                      <select
                        value={activeVideo.languageCode}
                        onChange={(e) =>
                          handleLoadYouTube(
                            `https://www.youtube.com/watch?v=${activeVideo.videoId}`,
                            e.target.value
                          )
                        }
                        className="w-full rounded-xl bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 outline-none"
                      >
                        {tracks.map((tr, i) => (
                          <option
                            key={`${tr.languageCode}-${i}`}
                            value={tr.languageCode}
                          >
                            {tr.name} {tr.isAuto ? '(Auto)' : ''}
                          </option>
                        ))}
                      </select>
                    )}

                    {/* Video vocab stats card matching screenshot */}
                    <div className="rounded-2xl bg-slate-50 dark:bg-[#1e222b] border border-slate-200 dark:border-slate-700/70 p-3 space-y-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white">
                        Video ini · {videoVocabStats.total} kata unik
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${videoVocabStats.knownPct}%` }}
                        />
                        <div
                          className="h-full bg-amber-400"
                          style={{ width: `${videoVocabStats.learningPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          hafal {videoVocabStats.knownPct}%
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-amber-400" />
                          belajar {videoVocabStats.learningPct}%
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-slate-400" />
                          baru {videoVocabStats.newPct}%
                        </span>
                      </div>
                    </div>

                    {/* Cue list matching screenshot */}
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
                      {filteredCues.map((cue) => {
                        const isActive = activeCue?.id === cue.id;
                        const chips = prefs.showChunkBreakdown
                          ? getChunkChips(cue.id)
                          : [];
                        return (
                          <div
                            key={cue.id}
                            ref={isActive ? activeCueRef : undefined}
                            className={`py-3 px-2 -mx-2 rounded-xl transition ${
                              isActive
                                ? 'bg-blue-500/10 ring-1 ring-blue-500/30'
                                : 'hover:bg-slate-100/70 dark:hover:bg-[#1e222b]/70'
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  seekToSeconds(cue.startMs / 1000, true)
                                }
                                className="shrink-0 mt-1 text-[11px] font-mono text-slate-400 hover:text-blue-500 cursor-pointer w-9 text-left"
                              >
                                {formatTimestamp(cue.startMs / 1000)}
                              </button>
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="text-[15px] text-slate-900 dark:text-slate-100 flex flex-wrap items-end gap-x-0.5 gap-y-1">
                                  {renderInteractiveLine(cue, 'list')}
                                </div>
                                {prefs.showTranslation && cue.translation && (
                                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug">
                                    {cue.translation}
                                  </p>
                                )}
                                {chips.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {chips.slice(0, 5).map((ch, idx) => (
                                      <span
                                        key={`${cue.id}-ch-${idx}`}
                                        style={{
                                          borderBottom: `2px solid ${ch.color}`,
                                        }}
                                        className="rounded bg-slate-100 dark:bg-[#222733] px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300"
                                      >
                                        <strong className="text-slate-900 dark:text-white font-semibold">
                                          {ch.surface}
                                        </strong>{' '}
                                        {ch.meaning}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {filteredCues.length === 0 && (
                        <p className="text-center text-xs text-slate-400 py-8">
                          Tidak ada kalimat yang cocok.
                        </p>
                      )}
                    </div>
                  </>
                )}
              </>
            )}

            {/* ========== TAB 3: KATA SAYA ========== */}
            {rightTab === 'vocab' && (
              <>
                {vocabEntries.length === 0 &&
                savedSentences.length === 0 &&
                !vocabSearch &&
                vocabFilter === 'all' ? (
                  <div className="py-16 px-4 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl mx-auto bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-lg font-extrabold text-blue-500">
                      語
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                      Belum ada kata Jepang. Ketuk kata di subtitle atau
                      transkrip, lalu pilih{' '}
                      <strong className="text-slate-800 dark:text-slate-100">
                        Simpan kata
                      </strong>
                      .
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-[#20242d] border border-slate-200 dark:border-slate-700/70 px-3 py-1.5">
                      <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={vocabSearch}
                        onChange={(e) => setVocabSearch(e.target.value)}
                        placeholder="Cari kosakata…"
                        className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'all', label: 'Semua' },
                          { id: 'learning', label: 'Belajar' },
                          { id: 'known', label: 'Hafal' },
                          { id: 'new', label: 'Baru' },
                        ] as Array<{ id: 'all' | VocabStatus; label: string }>
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setVocabFilter(f.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer ${
                            vocabFilter === f.id
                              ? 'bg-blue-500 text-white border-blue-500'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {vocabEntries.length > 0 && (
                      <div className="space-y-1.5">
                        {vocabEntries.slice(0, 80).map(([word, entry]) => {
                          const badge = STATUS_BADGE_MAP[entry.status];
                          return (
                            <div
                              key={word}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#1e222b] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                  {word}
                                </div>
                                {entry.customMeaning && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                    {entry.customMeaning}
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => speakJapaneseText(word)}
                                  className="p-1 text-slate-400 hover:text-blue-500 cursor-pointer"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                </button>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${badge.className}`}
                                >
                                  {badge.label}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSetVocabStatus(word, 'new')
                                  }
                                  className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Saved Sentences */}
                    {savedSentences.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                          Kalimat Tersimpan ({savedSentences.length})
                        </div>
                        {savedSentences.map((s) => (
                          <div
                            key={s.id}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#1e222b] p-2.5 space-y-1"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                                {s.text}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setSavedSentences(removeSavedSentence(s.id))
                                }
                                className="text-slate-400 hover:text-rose-500 shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                            {s.translation && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {s.translation}
                              </p>
                            )}
                            <div className="flex items-center justify-between text-[10px] text-slate-400 pt-0.5">
                              <span className="truncate">{s.videoTitle}</span>
                              <button
                                type="button"
                                onClick={() => speakJapaneseText(s.text)}
                                className="inline-flex items-center gap-1 hover:text-blue-500 cursor-pointer"
                              >
                                <Volume2 className="w-3 h-3" />
                                Audio
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {/* ========== TAB 4: LATIHAN ========== */}
            {rightTab === 'practice' && (
              <>
                {practiceMode === 'menu' ? (
                  <div className="space-y-3">
                    {/* FSRS status card */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1e222b] p-3.5 space-y-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {clozeItems.length > 0
                          ? `${clozeItems.length} kata siap dilatih`
                          : 'Tidak ada ulangan hari ini'}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Kartu hafalan dari Kata Saya · terhubung dengan video
                        aktif
                      </p>
                    </div>

                    {/* 3 Mode Cards matching screenshot */}
                    <button
                      type="button"
                      onClick={() => {
                        setPracticeMode('dictation');
                        setDictationInput('');
                        setDictationChecked(false);
                      }}
                      className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1b1f27] hover:border-blue-500/50 p-3.5 text-left transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center shrink-0">
                        <Subtitles className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Dikte
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Dengarkan kalimat yang sedang diputar, lalu tulis
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPracticeMode('shadowing')}
                      className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1b1f27] hover:border-blue-500/50 p-3.5 text-left transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                        <Mic className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Shadowing
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Rekam suaramu menirukan kalimat, lalu bandingkan
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setPracticeMode('cloze');
                        setClozeIdx(0);
                        setClozeInput('');
                        setClozeRevealed(false);
                      }}
                      className="w-full flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1b1f27] hover:border-blue-500/50 p-3.5 text-left transition cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-500 flex items-center justify-center shrink-0">
                        <Layers className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white">
                          Kuis isian
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Tebak kata simpanan di kalimat aslinya
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>

                    {/* Progress & 7-day chart matching screenshot */}
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#1b1f27] p-3.5 space-y-3.5">
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2.5 text-center space-y-1">
                          <Flame className="w-4 h-4 mx-auto text-amber-500" />
                          <div className="text-base font-extrabold text-slate-900 dark:text-white">
                            {practiceSummary.streakDays}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                            hari beruntun
                          </div>
                        </div>
                        <div className="rounded-xl bg-sky-500/10 border border-sky-500/20 p-2.5 text-center space-y-1">
                          <Clock className="w-4 h-4 mx-auto text-sky-500" />
                          <div className="text-base font-extrabold text-slate-900 dark:text-white">
                            {practiceSummary.todayMinutes}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                            menit hari ini
                          </div>
                        </div>
                        <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/20 p-2.5 text-center space-y-1">
                          <Hourglass className="w-4 h-4 mx-auto text-indigo-500" />
                          <div className="text-base font-extrabold text-slate-900 dark:text-white">
                            {practiceSummary.totalMinutes}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                            menit total
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          Ulangan &amp; latihan 7 hari
                        </div>
                        <div className="grid grid-cols-7 gap-1.5 items-end h-16 pt-2">
                          {practiceSummary.last7Days.map((d, i) => (
                            <div
                              key={i}
                              className="flex flex-col items-center gap-1 h-full justify-end"
                            >
                              <div
                                className={`w-full rounded-t-md ${
                                  d.minutes > 0
                                    ? 'bg-blue-500'
                                    : 'bg-slate-200 dark:bg-slate-700/70'
                                }`}
                                style={{
                                  height:
                                    d.minutes > 0
                                      ? `${Math.max(
                                          18,
                                          Math.round(
                                            (d.minutes / maxChartMin) * 100
                                          )
                                        )}%`
                                      : '4px',
                                }}
                                title={`${d.minutes} menit`}
                              />
                              <span className="text-[10px] text-slate-400 font-semibold">
                                {d.label}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Active Practice View */
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setPracticeMode('menu')}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Kembali ke Latihan
                    </button>

                    {practiceMode === 'dictation' && (
                      <div className="space-y-3">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          Dikte Kalimat
                        </h4>
                        {!activeCue ? (
                          <p className="text-xs text-slate-500">
                            Muat video &amp; subtitle terlebih dahulu.
                          </p>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => speakJapaneseText(activeCue.text)}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold py-2.5 cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                              Putar Audio Kalimat
                            </button>
                            <textarea
                              rows={3}
                              value={dictationInput}
                              onChange={(e) => {
                                setDictationInput(e.target.value);
                                setDictationChecked(false);
                              }}
                              placeholder="Tulis kalimat Jepang yang kamu dengar…"
                              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1e222b] p-3 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
                            />
                            <button
                              type="button"
                              onClick={() => setDictationChecked(true)}
                              className="w-full rounded-xl border border-blue-500 text-blue-500 text-xs font-bold py-2 cursor-pointer"
                            >
                              Periksa Jawaban
                            </button>
                            {dictationChecked && (
                              <div className="rounded-xl bg-slate-100 dark:bg-[#1e222b] p-3 space-y-1 text-xs">
                                <div className="font-bold text-slate-500">
                                  Jawaban asli:
                                </div>
                                <div className="text-sm text-slate-900 dark:text-white font-semibold">
                                  {activeCue.text}
                                </div>
                                {activeCue.translation && (
                                  <div className="text-slate-500 dark:text-slate-400">
                                    {activeCue.translation}
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {practiceMode === 'shadowing' && (
                      <div className="space-y-3">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          Shadowing
                        </h4>
                        {!activeCue ? (
                          <p className="text-xs text-slate-500">
                            Muat video &amp; subtitle terlebih dahulu.
                          </p>
                        ) : (
                          <>
                            <div className="rounded-xl bg-slate-100 dark:bg-[#1e222b] p-3 text-sm font-medium text-slate-900 dark:text-white leading-relaxed">
                              {activeCue.text}
                            </div>
                            <button
                              type="button"
                              onClick={() => speakJapaneseText(activeCue.text)}
                              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold py-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                            >
                              <Volume2 className="w-4 h-4" />
                              Dengar Contoh
                            </button>
                            <button
                              type="button"
                              onClick={toggleShadowRecording}
                              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl text-white text-xs font-bold py-2.5 cursor-pointer ${
                                isRecording
                                  ? 'bg-rose-600 animate-pulse'
                                  : 'bg-blue-500 hover:bg-blue-400'
                              }`}
                            >
                              {isRecording ? (
                                <>
                                  <Square className="w-4 h-4 fill-white" />
                                  Stop Rekam
                                </>
                              ) : (
                                <>
                                  <Mic className="w-4 h-4" />
                                  Rekam Suaramu
                                </>
                              )}
                            </button>
                            {recordedAudioUrl && (
                              <div className="space-y-1">
                                <div className="text-[11px] font-semibold text-slate-400">
                                  Rekamanmu:
                                </div>
                                <audio
                                  src={recordedAudioUrl}
                                  controls
                                  className="w-full h-9"
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {practiceMode === 'cloze' && (
                      <div className="space-y-3">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          Kuis Isian
                        </h4>
                        {clozeItems.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Simpan minimal 1 kata dengan status{' '}
                            <strong>Belajar</strong> dari video yang sedang
                            aktif untuk membuat kuis isian otomatis.
                          </p>
                        ) : (
                          (() => {
                            const item =
                              clozeItems[clozeIdx % clozeItems.length];
                            const correct =
                              clozeInput.trim() === item.word.trim();
                            return (
                              <div className="space-y-3">
                                <div className="text-[11px] text-slate-400">
                                  Soal {(clozeIdx % clozeItems.length) + 1} /{' '}
                                  {clozeItems.length}
                                </div>
                                <div className="rounded-xl bg-slate-100 dark:bg-[#1e222b] p-3.5 text-sm leading-relaxed text-slate-900 dark:text-white">
                                  {clozeRevealed ? item.sentence : item.blanked}
                                </div>
                                <input
                                  type="text"
                                  value={clozeInput}
                                  onChange={(e) => {
                                    setClozeInput(e.target.value);
                                    setClozeRevealed(false);
                                  }}
                                  placeholder="Ketik kata yang hilang…"
                                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#1e222b] px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:border-blue-500"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setClozeRevealed(true)}
                                    className="rounded-xl bg-blue-500 hover:bg-blue-400 text-white text-xs font-bold py-2 cursor-pointer"
                                  >
                                    Cek
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setClozeIdx((i) => i + 1);
                                      setClozeInput('');
                                      setClozeRevealed(false);
                                    }}
                                    className="rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold py-2 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  >
                                    Berikutnya
                                  </button>
                                </div>
                                {clozeRevealed && (
                                  <div
                                    className={`text-xs font-semibold ${
                                      correct
                                        ? 'text-emerald-500'
                                        : 'text-amber-500'
                                    }`}
                                  >
                                    {correct
                                      ? `Benar! Jawabannya "${item.word}".`
                                      : `Jawabannya: "${item.word}".`}
                                  </div>
                                )}
                              </div>
                            );
                          })()
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={localVideoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={handlePickLocalVideo}
      />
      <input
        ref={localSubInputRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.txt"
        className="hidden"
        onChange={handlePickOriginalSub}
      />
      <input
        ref={localIdSubInputRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.txt"
        className="hidden"
        onChange={handlePickIndonesianSub}
      />

      {/* Manual Paste Transcript Modal */}
      {pasteOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161920] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tempel Transkrip / Subtitle
              </h3>
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mendukung <strong>.SRT</strong>, <strong>.VTT</strong>,{' '}
              <strong>.ASS</strong>, maupun teks Jepang biasa (1 kalimat per
              baris).
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={8}
              placeholder={'例:\n今日はいい天気ですね。\n一緒に勉強しましょう。'}
              className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#101318] p-3 text-xs text-slate-900 dark:text-white outline-none focus:border-blue-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyPastedTranscript}
                className="rounded-xl bg-blue-500 hover:bg-blue-400 text-white px-4 py-2 text-xs font-bold cursor-pointer"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gear Modal: "Data & akun" matching screenshot */}
      {dataModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161920] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Data &amp; akun
              </h3>
              <button
                type="button"
                onClick={() => setDataModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-[#1e222b] border border-slate-200 dark:border-slate-700/70 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900 dark:text-white">
                  Kamus Lookup (Jitendex JP-ID)
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    isJitendexUpToDate
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {isJitendexUpToDate
                    ? 'Aktif · 2026.12.21.0'
                    : jitendexInstalled
                      ? `Lama · ${jitendexInstalled.revision}`
                      : 'Belum terpasang'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Memakai kamus bawaan <code>jitendex-jp-id.zip</code> (revisi{' '}
                <code>2026.12.21.0</code>) + <code>jlpt.zip</code> langsung di
                browser.
              </p>
              {dictInstalling && dictProgress && (
                <div className="space-y-1">
                  <div className="text-[11px] text-blue-500 font-semibold truncate">
                    {dictProgress.message} ({dictProgress.pct}%)
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all"
                      style={{ width: `${dictProgress.pct}%` }}
                    />
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={dictInstalling || isJitendexUpToDate}
                onClick={() => void handleInstallBuiltinDicts()}
                className="w-full rounded-xl bg-blue-500 hover:bg-blue-400 disabled:opacity-50 text-white text-xs font-bold py-2 cursor-pointer"
              >
                {dictInstalling
                  ? 'Memasang kamus...'
                  : isJitendexUpToDate
                    ? 'Sudah versi terbaru (2026.12.21.0)'
                    : jitendexInstalled
                      ? 'Update ke Jitendex JP-ID 2026.12.21.0'
                      : 'Pasang Jitendex JP-ID 2026.12.21.0'}
              </button>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-[#1e222b] border border-slate-200 dark:border-slate-700/70 p-3.5 space-y-1.5 text-xs">
              <div className="font-bold text-slate-900 dark:text-white">
                Ringkasan tersimpan lokal
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {history.length} video · {Object.keys(vocabMap).length} kata ·{' '}
                {savedSentences.length} kalimat
              </div>
            </div>

            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-3.5 space-y-2">
              <div className="text-xs font-bold text-rose-500">
                Hapus data Nonton &amp; Belajar
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Menghapus riwayat video, kalimat tersimpan, cache terjemahan,
                dan statistik latihan di browser ini. Kosakata di vocab store
                utama tetap aman.
              </p>
              <button
                type="button"
                onClick={() => {
                  clearAllWatchData();
                  setHistory([]);
                  setSavedSentences([]);
                  setPracticeLog({ dailySeconds: {}, totalSeconds: 0 });
                  setActiveVideo(null);
                  setDataModalOpen(false);
                  toast.success('Data Nonton & Belajar dibersihkan');
                }}
                className="w-full rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold py-2 cursor-pointer"
              >
                Hapus semua data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Yomitan Dictionary Popup */}
      {activeLookup && (
        <ReaderDictPopup
          lookup={activeLookup}
          panelClassName="bg-white/95 dark:bg-[#181b22]/95 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          subtleBtnClass="hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
          mutedTextClass="text-slate-500 dark:text-slate-400"
          isDark={isDarkTheme}
          popupPrefs={dictPrefs.popup}
          onSetStatus={handleSetVocabStatus}
          onSpeakWord={(w) => void speakJapaneseText(w)}
          onOpenDictSettings={() =>
            toast(
              'Buka Library → Reader → Kamus untuk mengelola kamus Yomitan.'
            )
          }
          onClose={() => {
            setActiveLookup(null);
            setSelectedTokenKey(null);
          }}
        />
      )}
    </div>
  );
};
