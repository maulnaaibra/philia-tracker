import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BookOpen,
  Check,
  ChevronRight,
  ClipboardPaste,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Settings,
  Subtitles,
  Trash2,
  Tv,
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
  loadDictPrefs,
  lookupWordInDictionaries,
  type DictLookupResult,
} from '../lib/yomitanDictStore';
import {
  DEFAULT_WATCH_PREFS,
  extractYouTubeVideoId,
  fetchYouTubeTranscriptViaCompanion,
  formatTimestamp,
  getYouTubeThumbnailUrl,
  loadWatchHistory,
  loadWatchPrefs,
  parseSubtitleText,
  removeWatchHistoryItem,
  saveWatchPrefs,
  updateWatchProgress,
  upsertWatchHistoryItem,
  type SavedWatchVideo,
  type TranscriptTrackInfo,
  type WatchLearnPrefs,
} from '../lib/youtubeTranscript';

type RightPanelTab = 'video' | 'transcript' | 'vocab' | 'practice';

const LANG_OPTIONS: Array<{ id: WatchLearnPrefs['lang']; label: string }> = [
  { id: 'ja', label: '日本語' },
  { id: 'en', label: 'English' },
  { id: 'de', label: 'Deutsch' },
];

const STATUS_BADGE_MAP: Record<
  VocabStatus,
  { label: string; className: string }
> = {
  new: {
    label: 'Baru',
    className:
      'bg-teal-500/15 text-teal-600 dark:text-teal-300 border-teal-500/30',
  },
  learning: {
    label: 'Belajar',
    className:
      'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 border-indigo-500/30',
  },
  due: {
    label: 'Ulas',
    className:
      'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30',
  },
  known: {
    label: 'Hafal',
    className:
      'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
  },
  ignored: {
    label: 'Abaikan',
    className:
      'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30',
  },
};

async function speakJapaneseText(text: string): Promise<void> {
  const clean = text.trim();
  if (!clean) return;
  try {
    const audioUrl = await resolvePhiliaWordAudioUrl(clean);
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      await audio.play();
      return;
    }
  } catch {
    // fallback below
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'ja-JP';
    u.rate = 0.92;
    window.speechSynthesis.speak(u);
  }
}

function isKatakanaOrKanji(surface: string, reading: string): boolean {
  if (!reading || reading === surface) return false;
  return /[\u4E00-\u9FAF\u3400-\u4DBF々ヶ]/.test(surface);
}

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
  const [tracks, setTracks] = useState<TranscriptTrackInfo[]>([]);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [transcriptQuery, setTranscriptQuery] = useState('');

  // Settings popover & manual paste modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dictionary popup & vocab store
  const [vocabMap, setVocabMap] = useState<VocabDictionaryMap>(() =>
    loadVocabStore()
  );
  const [activeLookup, setActiveLookup] = useState<ActiveDictLookup | null>(
    null
  );
  const [vocabFilter, setVocabFilter] = useState<'all' | VocabStatus>('all');
  const [vocabSearch, setVocabSearch] = useState('');

  // Practice mini-flashcard state
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [practiceRevealed, setPracticeRevealed] = useState(false);
  const [practiceMeaning, setPracticeMeaning] = useState<string | null>(null);

  // YouTube iframe ref & active cue scroll ref
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeCueRef = useRef<HTMLDivElement | null>(null);
  const lastSavedSecRef = useRef<number>(0);

  // Sync prefs
  const updatePrefs = useCallback((patch: Partial<WatchLearnPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveWatchPrefs(next);
      return next;
    });
  }, []);

  // Listen to vocab changes from anywhere in app
  useEffect(() => {
    const onVocabChanged = () => setVocabMap({ ...loadVocabStore() });
    window.addEventListener(VOCAB_CHANGED_EVENT, onVocabChanged);
    return () =>
      window.removeEventListener(VOCAB_CHANGED_EVENT, onVocabChanged);
  }, []);

  // Listen to YouTube iframe postMessage time updates
  useEffect(() => {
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
        if (
          data?.event === 'infoDelivery' &&
          typeof data?.info?.currentTime === 'number'
        ) {
          const sec = data.info.currentTime;
          setCurrentTimeSec(sec);
          if (
            activeVideo &&
            Math.abs(sec - lastSavedSecRef.current) >= 8
          ) {
            lastSavedSecRef.current = sec;
            setHistory(updateWatchProgress(activeVideo.videoId, sec));
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeVideo]);

  // Periodically ask YouTube iframe for state subscription
  useEffect(() => {
    if (!activeVideo) return;
    const sendListening = () => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 'philia-yt' }),
        '*'
      );
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'addEventListener',
          args: ['onStateChange'],
        }),
        '*'
      );
    };
    const t1 = window.setTimeout(sendListening, 800);
    const t2 = window.setTimeout(sendListening, 2200);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [activeVideo?.videoId]);

  const seekToSeconds = useCallback((sec: number) => {
    const safeSec = Math.max(0, Math.floor(sec));
    setCurrentTimeSec(safeSec);
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage(
        JSON.stringify({
          event: 'command',
          func: 'seekTo',
          args: [safeSec, true],
        }),
        '*'
      );
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        '*'
      );
    }
  }, []);

  // Active cue index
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

  // Auto-scroll active cue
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

  // Tokenized cues cache
  const tokenizedCues = useMemo(() => {
    if (!activeVideo) return new Map<string, JapaneseToken[]>();
    const map = new Map<string, JapaneseToken[]>();
    for (const cue of activeVideo.cues) {
      map.set(cue.id, tokenizeJapaneseText(cue.text));
    }
    return map;
  }, [activeVideo]);

  const filteredCues = useMemo(() => {
    if (!activeVideo) return [];
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return activeVideo.cues;
    return activeVideo.cues.filter((c) => c.text.toLowerCase().includes(q));
  }, [activeVideo, transcriptQuery]);

  // Load video from URL / videoId
  const handleLoadYouTube = useCallback(
    async (raw?: string, overrideLang?: string) => {
      const input = (raw ?? urlInput).trim();
      const videoId = extractYouTubeVideoId(input);
      if (!videoId) {
        toast.error('Link atau ID YouTube tidak valid.');
        return;
      }

      setLoading(true);
      setErrorMsg(null);
      const targetLang = overrideLang || prefs.lang;

      // Always open the video immediately even if companion is offline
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
        toast.success(`Transkrip dimuat (${res.cues.length} baris)`);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Companion lokal belum aktif.';
        setErrorMsg(
          `${msg} Video tetap bisa diputar — kamu juga bisa import file .srt/.vtt/.ass atau tempel transkrip manual.`
        );
        setHistory(upsertWatchHistoryItem(baseVideo));
        if (baseVideo.cues.length > 0) {
          setRightTab('transcript');
        }
      } finally {
        setLoading(false);
      }
    },
    [urlInput, prefs.lang, history]
  );

  const handlePasteFromClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrlInput(text.trim());
        toast.success('Link ditempel');
      }
    } catch {
      toast.error('Tidak bisa membaca clipboard. Tempel manual (Ctrl+V).');
    }
  }, []);

  const handleOpenSavedVideo = useCallback((video: SavedWatchVideo) => {
    setActiveVideo(video);
    setUrlInput(`https://www.youtube.com/watch?v=${video.videoId}`);
    setCurrentTimeSec(video.lastPositionSec || 0);
    lastSavedSecRef.current = video.lastPositionSec || 0;
    setErrorMsg(null);
    setRightTab(video.cues.length > 0 ? 'transcript' : 'video');
  }, []);

  const handleDeleteSavedVideo = useCallback(
    (e: React.MouseEvent, videoId: string) => {
      e.stopPropagation();
      const next = removeWatchHistoryItem(videoId);
      setHistory(next);
      if (activeVideo?.videoId === videoId) {
        setActiveVideo(null);
      }
      toast.success('Video dihapus dari riwayat');
    },
    [activeVideo]
  );

  const handleImportSubtitleFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const text = await file.text();
      const cues = parseSubtitleText(text);
      if (cues.length === 0) {
        toast.error('Tidak ditemukan baris subtitle yang valid.');
        return;
      }
      const targetVideo: SavedWatchVideo = activeVideo
        ? { ...activeVideo, cues, updatedAt: Date.now() }
        : {
            videoId: extractYouTubeVideoId(urlInput) || `local-${Date.now()}`,
            title: file.name.replace(/\.(srt|vtt|ass|ssa|txt)$/i, ''),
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
      setActiveVideo(targetVideo);
      if (!targetVideo.videoId.startsWith('local-')) {
        setHistory(upsertWatchHistoryItem(targetVideo));
      }
      setErrorMsg(null);
      setRightTab('transcript');
      toast.success(`Subtitle "${file.name}" dimuat (${cues.length} baris)`);
    },
    [activeVideo, urlInput, prefs.lang]
  );

  const handleApplyPastedTranscript = useCallback(() => {
    const cues = parseSubtitleText(pasteText);
    if (cues.length === 0) {
      toast.error('Teks transkrip masih kosong.');
      return;
    }
    const targetVideo: SavedWatchVideo = activeVideo
      ? { ...activeVideo, cues, updatedAt: Date.now() }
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
    setActiveVideo(targetVideo);
    if (!targetVideo.videoId.startsWith('local-')) {
      setHistory(upsertWatchHistoryItem(targetVideo));
    }
    setPasteOpen(false);
    setPasteText('');
    setErrorMsg(null);
    setRightTab('transcript');
    toast.success(`Transkrip dimuat (${cues.length} baris)`);
  }, [pasteText, activeVideo, urlInput, prefs.lang]);

  // Click any Japanese word -> Yomitan dictionary lookup popup
  const handleWordClick = useCallback(
    async (tok: JapaneseToken, e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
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

      // If no Yomitan dictionary installed yet, show core lexicon fallback
      if (dictResult.entries.length === 0 && (tok.meaning || tok.reading)) {
        const fallbackGloss =
          tok.meaning ||
          'Buka Library → Reader → Pengaturan Kamus untuk memasang kamus Yomitan (JMdict / Daijisen).';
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
    [vocabMap]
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
            ? `"${lemma}" ditambahkan ke Kata Saya`
            : `Status "${lemma}" diperbarui`
      );
    },
    []
  );

  const renderInteractiveTokens = (cueId: string, large?: boolean) => {
    const tokens = tokenizedCues.get(cueId) ?? [];
    return tokens.map((tok, i) => {
      if (!tok.isWord) {
        return (
          <span key={`${cueId}-${i}`} className="text-slate-400">
            {tok.surface}
          </span>
        );
      }
      const key = tok.lemma || tok.surface;
      const status = vocabMap[key]?.status;
      const statusDot =
        status === 'learning'
          ? 'underline decoration-indigo-400 decoration-2 underline-offset-4'
          : status === 'known'
            ? 'underline decoration-emerald-400/70 decoration-dotted underline-offset-4'
            : '';

      const showRuby =
        prefs.showFurigana && isKatakanaOrKanji(tok.surface, tok.reading);

      return (
        <button
          key={`${cueId}-${i}`}
          type="button"
          onClick={(e) => handleWordClick(tok, e)}
          className={`inline-flex items-baseline rounded px-0.5 py-0.5 transition-colors hover:bg-sky-500/20 hover:text-sky-600 dark:hover:text-sky-300 cursor-pointer ${statusDot} ${
            large ? 'leading-[1.9]' : 'leading-[1.75]'
          }`}
        >
          {showRuby ? (
            <ruby className="ruby-align-center">
              {tok.surface}
              <rt className="text-[0.56em] font-normal text-slate-500 dark:text-slate-400 select-none">
                {tok.reading}
              </rt>
            </ruby>
          ) : (
            tok.surface
          )}
        </button>
      );
    });
  };

  // Kata Saya list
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

  // Practice deck (learning + new + due first)
  const practiceDeck = useMemo(() => {
    return Object.entries(vocabMap)
      .filter(
        ([, entry]) =>
          entry.status === 'learning' ||
          entry.status === 'due' ||
          entry.status === 'new'
      )
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  }, [vocabMap]);

  const currentPracticeCard =
    practiceDeck.length > 0
      ? practiceDeck[practiceIdx % practiceDeck.length]
      : null;

  useEffect(() => {
    if (!practiceRevealed || !currentPracticeCard) {
      setPracticeMeaning(null);
      return;
    }
    const [word, entry] = currentPracticeCard;
    if (entry.customMeaning) {
      setPracticeMeaning(entry.customMeaning);
      return;
    }
    let cancelled = false;
    lookupWordInDictionaries(word, { maxResults: 1 })
      .then((res) => {
        if (cancelled) return;
        const first = res.entries[0];
        const txt =
          first?.display?.senses?.[0]?.glosses?.[0] ||
          first?.glossary?.[0] ||
          'Belum ada definisi di kamus.';
        setPracticeMeaning(txt);
      })
      .catch(() => {
        if (!cancelled) setPracticeMeaning('Tidak bisa memuat definisi.');
      });
    return () => {
      cancelled = true;
    };
  }, [practiceRevealed, currentPracticeCard]);

  const isDarkTheme =
    typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark');
  const activeCue =
    activeVideo && activeCueIndex >= 0
      ? activeVideo.cues[activeCueIndex]
      : null;
  const featuredContinueVideo = activeVideo ?? history[0] ?? null;
  const dictPrefs = useMemo(() => loadDictPrefs(), [activeLookup]);

  const isEmbeddableYouTube =
    activeVideo && !activeVideo.videoId.startsWith('local-');

  return (
    <div className="space-y-4">
      {/* Header matching The Mars JLPT Nonton & Belajar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-500">
            <Tv className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Nonton <span className="text-sky-500">&amp; Belajar</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Belajar bahasa dari video: ketuk kata di subtitle untuk melihat
              artinya
            </p>
          </div>
        </div>

        {/* Right Controls: Language pills + Settings */}
        <div className="flex items-center gap-2 relative">
          <div className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 p-0.5">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updatePrefs({ lang: opt.id })}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  prefs.lang === opt.id
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/70 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-sky-500/40 cursor-pointer"
            title="Pengaturan Subtitle"
          >
            <Settings className="w-4 h-4" />
          </button>

          {settingsOpen && (
            <div className="absolute right-0 top-10 z-30 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3.5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Pengaturan Subtitle
                </span>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(false)}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-600 dark:text-slate-300">
                  Tampilkan Furigana
                </span>
                <input
                  type="checkbox"
                  checked={prefs.showFurigana}
                  onChange={(e) =>
                    updatePrefs({ showFurigana: e.target.checked })
                  }
                  className="accent-sky-500"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-slate-600 dark:text-slate-300">
                  Auto-scroll transkrip
                </span>
                <input
                  type="checkbox"
                  checked={prefs.autoScroll}
                  onChange={(e) =>
                    updatePrefs({ autoScroll: e.target.checked })
                  }
                  className="accent-sky-500"
                />
              </label>
              <div className="space-y-1">
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Ukuran subtitle</span>
                  <span>{prefs.subtitleScale}%</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={140}
                  step={5}
                  value={prefs.subtitleScale}
                  onChange={(e) =>
                    updatePrefs({ subtitleScale: Number(e.target.value) })
                  }
                  className="w-full accent-sky-500"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Video Theater Stage + Active Subtitle */}
        <div className="lg:col-span-8 space-y-3">
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 shadow-lg">
            {isEmbeddableYouTube ? (
              <div className="relative aspect-video w-full bg-black">
                <iframe
                  ref={iframeRef}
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
              /* Cinema Curtain Stage matching screenshot */
              <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-b from-[#17122b] via-[#22193d] to-[#120e21] flex flex-col items-center justify-center p-5 sm:p-8">
                {/* Side curtains */}
                <div className="pointer-events-none absolute inset-y-0 left-0 w-10 sm:w-16 bg-gradient-to-r from-[#8b1538] via-[#a31c44] to-transparent opacity-90" />
                <div className="pointer-events-none absolute inset-y-0 right-0 w-10 sm:w-16 bg-gradient-to-l from-[#8b1538] via-[#a31c44] to-transparent opacity-90" />
                {/* Top curtain valance */}
                <div className="pointer-events-none absolute top-0 inset-x-0 h-6 bg-gradient-to-b from-[#9d174d] to-transparent opacity-80" />
                {/* Spotlight glow */}
                <div className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 w-[70%] h-48 bg-amber-100/10 blur-3xl rounded-full" />

                <div className="relative z-10 w-full max-w-md space-y-4">
                  {/* Featured continue watching card */}
                  {featuredContinueVideo && (
                    <button
                      type="button"
                      onClick={() =>
                        handleOpenSavedVideo(featuredContinueVideo)
                      }
                      className="w-full flex items-center gap-3 rounded-2xl bg-slate-900/85 hover:bg-slate-900 border border-white/15 backdrop-blur-md p-2.5 text-left transition-all shadow-xl cursor-pointer"
                    >
                      <div className="relative w-20 h-12 rounded-lg overflow-hidden bg-slate-800 shrink-0">
                        {featuredContinueVideo.thumbnailUrl ? (
                          <img
                            src={featuredContinueVideo.thumbnailUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-400">
                            <Tv className="w-5 h-5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-sky-400">
                          Lanjutkan menonton
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-white truncate">
                          {featuredContinueVideo.title}
                        </div>
                      </div>
                      <div className="w-9 h-9 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shrink-0 shadow-md">
                        <Play className="w-4 h-4 fill-white ml-0.5" />
                      </div>
                    </button>
                  )}

                  {/* Centered YouTube Link Input */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleLoadYouTube();
                    }}
                    className="flex items-center gap-2 rounded-full bg-slate-900/90 border border-white/15 backdrop-blur-md pl-3.5 pr-1.5 py-1.5 shadow-xl"
                  >
                    <div className="w-6 h-6 rounded-md bg-red-600/90 text-white flex items-center justify-center shrink-0">
                      <Play className="w-3 h-3 fill-white ml-0.5" />
                    </div>
                    <input
                      type="text"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="Tempel link YouTube..."
                      className="min-w-0 flex-1 bg-transparent text-xs sm:text-sm text-white placeholder:text-slate-400 outline-none"
                    />
                    <button
                      type="button"
                      onClick={handlePasteFromClipboard}
                      className="hidden sm:inline-flex text-xs font-medium text-slate-300 hover:text-white px-2 py-1 cursor-pointer"
                    >
                      Tempel
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-white text-xs font-semibold px-4 py-1.5 transition-colors cursor-pointer"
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

          {/* Interactive Active Subtitle Bar */}
          <div className="card-pro rounded-2xl p-4 sm:p-5 min-h-[120px] flex flex-col justify-center">
            {activeVideo ? (
              activeCue ? (
                <div className="space-y-2 text-center">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {formatTimestamp(activeCue.startMs / 1000)}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => speakJapaneseText(activeCue.text)}
                        className="inline-flex items-center gap-1 hover:text-sky-500 cursor-pointer"
                        title="Dengarkan kalimat"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>Audio</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePrefs({ showFurigana: !prefs.showFurigana })
                        }
                        className="inline-flex items-center gap-1 hover:text-sky-500 cursor-pointer"
                      >
                        {prefs.showFurigana ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5" />
                        )}
                        <span>Furigana</span>
                      </button>
                    </div>
                  </div>
                  <div
                    className="font-medium text-slate-900 dark:text-white tracking-wide flex flex-wrap justify-center gap-x-0.5"
                    style={{
                      fontSize: `${Math.round(20 * (prefs.subtitleScale / 100))}px`,
                    }}
                  >
                    {renderInteractiveTokens(activeCue.id, true)}
                  </div>
                </div>
              ) : (
                <div className="text-center space-y-2 py-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {activeVideo.cues.length > 0
                      ? 'Tekan Play pada video atau klik baris di tab Transkrip'
                      : 'Subtitle belum dimuat untuk video ini'}
                  </p>
                  {errorMsg && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 max-w-xl mx-auto">
                      {errorMsg}
                    </p>
                  )}
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import .srt / .vtt / .ass
                    </button>
                    <button
                      type="button"
                      onClick={() => setPasteOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Tempel Transkrip
                    </button>
                  </div>
                </div>
              )
            ) : (
              <div className="text-center space-y-2 py-3">
                <div className="w-12 h-12 rounded-2xl mx-auto bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-500">
                  <Subtitles className="w-6 h-6" />
                </div>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Pilih video atau tempel link YouTube untuk mulai. Setiap kata
                  di subtitle bisa diketuk untuk melihat arti &amp; menyimpannya.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: 4-Tab Panel (Video | Transkrip | Kata Saya | Latihan) */}
        <div className="lg:col-span-4 card-pro rounded-2xl overflow-hidden flex flex-col max-h-[680px]">
          {/* 4 Tabs Header */}
          <div className="grid grid-cols-4 border-b border-slate-200 dark:border-slate-800 p-1.5 gap-1 bg-slate-50/70 dark:bg-slate-900/60">
            {(
              [
                { id: 'video', label: 'Video' },
                { id: 'transcript', label: 'Transkrip' },
                { id: 'vocab', label: 'Kata Saya' },
                { id: 'practice', label: 'Latihan' },
              ] as Array<{ id: RightPanelTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`py-2 px-1 rounded-xl text-[11px] sm:text-xs font-semibold transition-all cursor-pointer truncate ${
                  rightTab === t.id
                    ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
            {rightTab === 'video' && (
              <>
                {/* Compact YouTube URL input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleLoadYouTube();
                  }}
                  className="flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 pl-3 pr-1 py-1"
                >
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="Tempel link YouTube..."
                    className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    title="Tempel dari clipboard"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="rounded-full bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-white text-xs font-semibold px-3 py-1 cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      'Muat'
                    )}
                  </button>
                </form>

                {/* Manual subtitle import actions */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500/50 py-2 px-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import Sub
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasteOpen(true)}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500/50 py-2 px-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Tempel Teks
                  </button>
                </div>

                {/* Continue watching grid */}
                <div className="space-y-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Lanjutkan menonton
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Balik lagi ke adegan terakhirmu
                    </p>
                  </div>

                  {history.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Belum ada riwayat video. Tempel link YouTube di atas untuk
                      mulai menonton.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {history.map((video) => (
                        <div
                          key={video.videoId}
                          onClick={() => handleOpenSavedVideo(video)}
                          className={`group rounded-xl overflow-hidden border transition-all cursor-pointer ${
                            activeVideo?.videoId === video.videoId
                              ? 'border-sky-500 ring-1 ring-sky-500/40'
                              : 'border-slate-200 dark:border-slate-800 hover:border-sky-500/40'
                          }`}
                        >
                          <div className="relative aspect-video bg-slate-800">
                            {video.thumbnailUrl ? (
                              <img
                                src={video.thumbnailUrl}
                                alt={video.title}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-500">
                                <Tv className="w-5 h-5" />
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={(e) =>
                                handleDeleteSavedVideo(e, video.videoId)
                              }
                              className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 p-1 rounded-md bg-black/70 text-white hover:bg-red-600 transition-opacity cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                            <div className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow">
                              <Play className="w-3 h-3 fill-white ml-0.5" />
                            </div>
                          </div>
                          <div className="p-2 space-y-1">
                            <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 line-clamp-2 leading-snug">
                              {video.title}
                            </p>
                            <div className="text-[10px] font-medium text-rose-500 dark:text-rose-400">
                              {video.lastPositionSec > 0
                                ? `▶ Lanjut ${formatTimestamp(
                                    video.lastPositionSec
                                  )}${
                                    video.durationSec > 0
                                      ? ` / ${formatTimestamp(
                                          video.durationSec
                                        )}`
                                      : ''
                                  }`
                                : '▶ Mulai nonton'}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {rightTab === 'transcript' && (
              <>
                {/* Search + Track info */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={transcriptQuery}
                      onChange={(e) => setTranscriptQuery(e.target.value)}
                      placeholder="Cari kata di transkrip..."
                      className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none"
                    />
                    {transcriptQuery && (
                      <button
                        type="button"
                        onClick={() => setTranscriptQuery('')}
                        className="text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {tracks.length > 1 && activeVideo && (
                    <select
                      value={activeVideo.languageCode}
                      onChange={(e) =>
                        handleLoadYouTube(
                          `https://www.youtube.com/watch?v=${activeVideo.videoId}`,
                          e.target.value
                        )
                      }
                      className="w-full rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 outline-none"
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
                </div>

                {!activeVideo || activeVideo.cues.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center space-y-2.5">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Belum ada transkrip yang dimuat.
                    </p>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold py-2 px-3 cursor-pointer"
                      >
                        Import .srt / .vtt / .ass
                      </button>
                      <button
                        type="button"
                        onClick={() => setPasteOpen(true)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold py-2 px-3 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        Tempel Transkrip Manual
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredCues.map((cue) => {
                      const isActive = activeCue?.id === cue.id;
                      return (
                        <div
                          key={cue.id}
                          ref={isActive ? activeCueRef : undefined}
                          className={`rounded-xl p-2.5 border transition-colors ${
                            isActive
                              ? 'bg-sky-500/12 border-sky-500/40'
                              : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              onClick={() => seekToSeconds(cue.startMs / 1000)}
                              className="shrink-0 mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold bg-slate-200/80 dark:bg-slate-800 text-sky-600 dark:text-sky-400 hover:bg-sky-500 hover:text-white cursor-pointer"
                            >
                              {formatTimestamp(cue.startMs / 1000)}
                            </button>
                            <div className="min-w-0 flex-1 text-sm text-slate-900 dark:text-slate-100 flex flex-wrap gap-x-0.5">
                              {renderInteractiveTokens(cue.id)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {filteredCues.length === 0 && (
                      <p className="text-center text-xs text-slate-400 py-6">
                        Tidak ada baris yang cocok.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {rightTab === 'vocab' && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 px-3 py-1.5">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={vocabSearch}
                      onChange={(e) => setVocabSearch(e.target.value)}
                      placeholder="Cari kosakata tersimpan..."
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
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                          vocabFilter === f.id
                            ? 'bg-sky-500 text-white border-sky-500'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {vocabEntries.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 text-center space-y-1.5">
                    <BookOpen className="w-6 h-6 mx-auto text-slate-400" />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Belum ada kosakata. Ketuk kata di transkrip lalu pilih
                      status <strong>Belajar</strong> / <strong>Hafal</strong>.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {vocabEntries.slice(0, 100).map(([word, entry]) => {
                      const badge = STATUS_BADGE_MAP[entry.status];
                      return (
                        <div
                          key={word}
                          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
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
                              className="p-1 text-slate-400 hover:text-sky-500 cursor-pointer"
                              title="Audio"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleSetVocabStatus(word, 'new')}
                              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {rightTab === 'practice' && (
              <div className="space-y-3">
                {!currentPracticeCard ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
                    <GraduationCap className="w-8 h-8 mx-auto text-sky-500" />
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Belum ada kartu latihan
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Simpan kata dengan status <strong>Belajar</strong> dari
                      transkrip untuk mulai latihan flashcard.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        Kartu {(practiceIdx % practiceDeck.length) + 1} /{' '}
                        {practiceDeck.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPracticeIdx(0);
                          setPracticeRevealed(false);
                        }}
                        className="inline-flex items-center gap-1 hover:text-sky-500 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Ulang
                      </button>
                    </div>

                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 p-6 text-center space-y-4">
                      <div className="text-3xl font-bold text-slate-900 dark:text-white tracking-wider">
                        {currentPracticeCard[0]}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          speakJapaneseText(currentPracticeCard[0])
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-slate-200 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-sky-500/20 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Dengarkan
                      </button>

                      {practiceRevealed ? (
                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                          {practiceMeaning || 'Memuat arti...'}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPracticeRevealed(true)}
                          className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold py-2.5 cursor-pointer"
                        >
                          Lihat Arti
                        </button>
                      )}
                    </div>

                    {practiceRevealed && (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            handleSetVocabStatus(
                              currentPracticeCard[0],
                              'learning'
                            );
                            setPracticeRevealed(false);
                            setPracticeIdx((i) => i + 1);
                          }}
                          className="flex items-center justify-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 text-xs font-semibold py-2.5 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                          Masih Belajar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSetVocabStatus(
                              currentPracticeCard[0],
                              'known'
                            );
                            setPracticeRevealed(false);
                            setPracticeIdx((i) => i + 1);
                          }}
                          className="flex items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 text-xs font-semibold py-2.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Sudah Hafal
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hidden subtitle file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".srt,.vtt,.ass,.ssa,.txt"
        className="hidden"
        onChange={handleImportSubtitleFile}
      />

      {/* Manual Paste Transcript Modal */}
      {pasteOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-2xl">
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
              Mendukung format <strong>.SRT</strong>, <strong>.VTT</strong>,{' '}
              <strong>.ASS</strong>, maupun teks Jepang biasa (1 kalimat per
              baris).
            </p>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={8}
              placeholder={'例:\n今日はいい天気ですね。\n一緒に勉強しましょう。'}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleApplyPastedTranscript}
                className="rounded-lg bg-sky-500 hover:bg-sky-400 text-white px-4 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Terapkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Existing Yomitan Dictionary Popup */}
      {activeLookup && (
        <ReaderDictPopup
          lookup={activeLookup}
          panelClassName="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          subtleBtnClass="hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
          mutedTextClass="text-slate-500 dark:text-slate-400"
          isDark={isDarkTheme}
          popupPrefs={dictPrefs.popup}
          onSetStatus={handleSetVocabStatus}
          onSpeakWord={speakJapaneseText}
          onOpenDictSettings={() =>
            toast(
              'Buka Library → Reader → Kamus untuk mengelola kamus Yomitan.'
            )
          }
          onClose={() => setActiveLookup(null)}
        />
      )}
    </div>
  );
};
