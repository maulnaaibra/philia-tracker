import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  EyeOff,
  Link2,
  Loader2,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  isDashboardAudioRoute,
  parseYouTubeVideoId,
} from '../config/audio';
import { useAudio } from '../context/audioContextStore';
import {
  CURATED_VIDEOS_BY_LANG,
  searchYouTubeViaCompanion,
  type YouTubeSearchResult,
} from '../lib/youtubeTranscript';

const EQ_DELAYS = [0, 180, 340] as const;

const FLOAT_POS_STORAGE_KEY = 'philia_audio_float_pos_v1';
const FLOAT_RESTORE_POS_STORAGE_KEY = 'philia_audio_restore_pos_v1';
const FLOAT_HIDDEN_STORAGE_KEY = 'philia_audio_float_hidden_v1';
const FLOAT_EDGE_MARGIN = 8;
const DRAG_THRESHOLD_PX = 5;

function getMinBottomInset(onDashboard: boolean, readerIsOpen: boolean): number {
  if (typeof window === 'undefined') return FLOAT_EDGE_MARGIN;
  if (onDashboard && !readerIsOpen && window.innerWidth < 1024) {
    const navEl = document.querySelector('[data-mobile-bottom-nav="true"]');
    const navHeight = navEl ? navEl.getBoundingClientRect().height : 0;
    return Math.max(88, Math.ceil(navHeight) + 14);
  }
  return FLOAT_EDGE_MARGIN;
}

function readFloatHidden(): boolean {
  try {
    return window.localStorage.getItem(FLOAT_HIDDEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

type FloatPos = { right: number; bottom: number };

function readStoredPos(key: string): FloatPos | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FloatPos>;
    if (
      typeof parsed.right !== 'number' ||
      typeof parsed.bottom !== 'number' ||
      !Number.isFinite(parsed.right) ||
      !Number.isFinite(parsed.bottom)
    ) {
      return null;
    }
    return { right: parsed.right, bottom: parsed.bottom };
  } catch {
    return null;
  }
}

function FloatingAudioControlInner() {
  const location = useLocation();
  const {
    activeTrack,
    status,
    errorMessage,
    errorCode,
    isPlaying,
    volume,
    isMuted,
    isIos,
    isCustomTrack,
    isExpanded,
    setExpanded,
    preloadApi,
    togglePlay,
    retry,
    setCustomTrack,
    clearCustomTrack,
    setVolume,
    toggleMute,
    registerPlayerHost,
  } = useAudio();

  const [customLink, setCustomLink] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>(
    []
  );
  const searchReqRef = useRef(0);
  const [floatPos, setFloatPos] = useState<FloatPos | null>(() =>
    readStoredPos(FLOAT_POS_STORAGE_KEY)
  );
  const [restorePos, setRestorePos] = useState<FloatPos | null>(() =>
    readStoredPos(FLOAT_RESTORE_POS_STORAGE_KEY)
  );
  const [floatHidden, setFloatHidden] = useState<boolean>(() =>
    readFloatHidden()
  );
  const [readerOpen, setReaderOpen] = useState(false);
  const floatRootRef = useRef<HTMLDivElement | null>(null);
  const restoreTabRef = useRef<HTMLButtonElement | null>(null);
  const suppressClickRef = useRef(false);
  const suppressRestoreClickRef = useRef(false);
  const restoreDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseRight: number;
    baseBottom: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    baseRight: number;
    baseBottom: number;
    width: number;
    height: number;
    moved: boolean;
  } | null>(null);

  const onDashboardRoute = isDashboardAudioRoute(location.pathname);

  // Deteksi modal reader (fullscreen) yang di-portal langsung ke body supaya
  // kontrol backsound bisa naik di atasnya dan tidak nabrak tombol Prev/Lanjut.
  // Jalankan hanya pada rute dashboard agar /login dan / tidak dibebani observer.
  useEffect(() => {
    if (typeof document === 'undefined' || !onDashboardRoute) {
      setReaderOpen(false);
      return;
    }
    const check = () => {
      const open = Boolean(
        document.querySelector('[data-novel-reader="true"]')
      );
      setReaderOpen((prev) => (prev === open ? prev : open));
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, [onDashboardRoute]);

  // Simpan posisi hasil geser ke localStorage.
  useEffect(() => {
    try {
      if (floatPos) {
        window.localStorage.setItem(
          FLOAT_POS_STORAGE_KEY,
          JSON.stringify(floatPos)
        );
      }
    } catch {
      // ignore storage errors (private mode / quota)
    }
  }, [floatPos]);

  // Simpan status sembunyi/tampil widget.
  useEffect(() => {
    try {
      window.localStorage.setItem(
        FLOAT_HIDDEN_STORAGE_KEY,
        floatHidden ? '1' : '0'
      );
    } catch {
      // ignore storage errors
    }
  }, [floatHidden]);

  // Simpan posisi tab pemuncul (saat widget disembunyikan).
  useEffect(() => {
    try {
      if (restorePos) {
        window.localStorage.setItem(
          FLOAT_RESTORE_POS_STORAGE_KEY,
          JSON.stringify(restorePos)
        );
      }
    } catch {
      // ignore storage errors
    }
  }, [restorePos]);

  // Jaga widget tetap di dalam layar saat ukuran viewport berubah atau panel
  // dibuka (panel tumbuh ke atas, jadi tepi atasnya bisa keluar layar).
  useLayoutEffect(() => {
    const el = floatRootRef.current;
    if (!el || floatHidden) return;
    const clamp = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minBottom = getMinBottomInset(onDashboardRoute, readerOpen);
      const maxRight = Math.max(
        FLOAT_EDGE_MARGIN,
        vw - rect.width - FLOAT_EDGE_MARGIN
      );
      const maxBottom = Math.max(
        minBottom,
        vh - rect.height - FLOAT_EDGE_MARGIN
      );
      const currentRight = vw - rect.right;
      const currentBottom = vh - rect.bottom;
      const nextRight = Math.min(
        Math.max(currentRight, FLOAT_EDGE_MARGIN),
        maxRight
      );
      const nextBottom = Math.min(
        Math.max(currentBottom, minBottom),
        maxBottom
      );
      if (
        Math.abs(nextRight - currentRight) > 0.5 ||
        Math.abs(nextBottom - currentBottom) > 0.5
      ) {
        setFloatPos({
          right: Math.round(nextRight),
          bottom: Math.round(nextBottom),
        });
      }
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [isExpanded, onDashboardRoute, readerOpen, floatPos, floatHidden]);

  const handleHideControl = () => {
    setExpanded(false);
    setFloatHidden(true);
  };

  const handlePillPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = floatRootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseRight: window.innerWidth - rect.right,
      baseBottom: window.innerHeight - rect.bottom,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
  };

  const handlePillPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      // Capture baru diambil setelah benar-benar drag, supaya tap/klik tombol
      // di dalam pill tetap mendarat ke tombol aslinya.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minBottom = getMinBottomInset(onDashboardRoute, readerOpen);
    const maxRight = Math.max(
      FLOAT_EDGE_MARGIN,
      vw - drag.width - FLOAT_EDGE_MARGIN
    );
    const maxBottom = Math.max(
      minBottom,
      vh - drag.height - FLOAT_EDGE_MARGIN
    );
    const nextRight = Math.min(
      Math.max(drag.baseRight - dx, FLOAT_EDGE_MARGIN),
      maxRight
    );
    const nextBottom = Math.min(
      Math.max(drag.baseBottom - dy, minBottom),
      maxBottom
    );
    setFloatPos({
      right: Math.round(nextRight),
      bottom: Math.round(nextBottom),
    });
  };

  const handlePillPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.moved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
  };

  const handlePillClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  // Tab pemuncul (saat widget disembunyikan) juga bisa digeser bebas dan
  // posisinya dijaga tetap di dalam layar.
  useLayoutEffect(() => {
    const el = restoreTabRef.current;
    if (!el || !floatHidden || !restorePos) return;
    const clamp = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minBottom = getMinBottomInset(onDashboardRoute, readerOpen);
      const maxRight = Math.max(
        FLOAT_EDGE_MARGIN,
        vw - rect.width - FLOAT_EDGE_MARGIN
      );
      const maxBottom = Math.max(
        minBottom,
        vh - rect.height - FLOAT_EDGE_MARGIN
      );
      const currentRight = vw - rect.right;
      const currentBottom = vh - rect.bottom;
      const nextRight = Math.min(
        Math.max(currentRight, FLOAT_EDGE_MARGIN),
        maxRight
      );
      const nextBottom = Math.min(
        Math.max(currentBottom, minBottom),
        maxBottom
      );
      if (
        Math.abs(nextRight - currentRight) > 0.5 ||
        Math.abs(nextBottom - currentBottom) > 0.5
      ) {
        setRestorePos({
          right: Math.round(nextRight),
          bottom: Math.round(nextBottom),
        });
      }
    };
    clamp();
    window.addEventListener('resize', clamp);
    return () => window.removeEventListener('resize', clamp);
  }, [floatHidden, restorePos, onDashboardRoute, readerOpen]);

  const handleRestorePointerDown = (
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = restoreTabRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    restoreDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseRight: window.innerWidth - rect.right,
      baseBottom: window.innerHeight - rect.bottom,
      width: rect.width,
      height: rect.height,
      moved: false,
    };
  };

  const handleRestorePointerMove = (
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    const drag = restoreDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      drag.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const minBottom = getMinBottomInset(onDashboardRoute, readerOpen);
    const maxRight = Math.max(
      FLOAT_EDGE_MARGIN,
      vw - drag.width - FLOAT_EDGE_MARGIN
    );
    const maxBottom = Math.max(
      minBottom,
      vh - drag.height - FLOAT_EDGE_MARGIN
    );
    const nextRight = Math.min(
      Math.max(drag.baseRight - dx, FLOAT_EDGE_MARGIN),
      maxRight
    );
    const nextBottom = Math.min(
      Math.max(drag.baseBottom - dy, minBottom),
      maxBottom
    );
    setRestorePos({
      right: Math.round(nextRight),
      bottom: Math.round(nextBottom),
    });
  };

  const handleRestorePointerEnd = (
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    const drag = restoreDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    restoreDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.moved) {
      suppressRestoreClickRef.current = true;
      window.setTimeout(() => {
        suppressRestoreClickRef.current = false;
      }, 0);
    }
  };

  const handleRestoreClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (suppressRestoreClickRef.current) {
      suppressRestoreClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    setFloatHidden(false);
  };
  const effectiveVolume = isMuted ? 0 : volume;
  const eqRunning = isPlaying && !isMuted && effectiveVolume > 0;
  const displayLabel = activeTrack.label;
  const displayUrl = activeTrack.url;
  const isEmbedRestricted = errorCode === 101 || errorCode === 150;

  const statusText =
    status === 'playing'
      ? 'Memutar'
      : status === 'loading'
        ? 'Memuat...'
        : status === 'blocked'
          ? 'Klik Play'
          : status === 'error'
            ? errorCode !== null
              ? `Error ${errorCode}`
              : 'Terblokir'
            : 'Dijeda';

  const handleToggleExpand = () => {
    preloadApi();
    setExpanded((prev) => !prev);
  };

  const handleTogglePlay = () => {
    if (status === 'error') {
      setExpanded(true);
      if (!isEmbedRestricted) retry();
      return;
    }
    togglePlay();
  };

  const isDirectLinkInput = Boolean(parseYouTubeVideoId(customLink));

  const handleSubmitCustomLink = async (e: FormEvent) => {
    e.preventDefault();
    const raw = customLink.trim();
    if (!raw) {
      setLinkError('Tempel link YouTube atau ketik judul untuk mencari.');
      return;
    }

    // 1) Link / video ID langsung
    if (parseYouTubeVideoId(raw)) {
      const result = setCustomTrack(raw);
      if (!result.ok) {
        setLinkError(result.error ?? 'Link YouTube tidak valid');
        return;
      }
      searchReqRef.current += 1;
      setIsSearching(false);
      setSearchResults([]);
      setLinkError(null);
      setCustomLink('');
      return;
    }

    // 2) Mirip URL tapi tidak valid -> jangan cari judul
    if (
      /^(https?:\/\/|www\.)/i.test(raw) ||
      /youtu\.?be/i.test(raw)
    ) {
      setLinkError('Link YouTube tidak valid. Contoh: https://youtu.be/xxxxxxxxxxx');
      return;
    }

    // 3) Cari judul langsung lewat youtube-proxy
    const reqId = ++searchReqRef.current;
    setIsSearching(true);
    setLinkError(null);
    setSearchResults([]);
    const lang: 'ja' | 'en' = /[\u3040-\u30ff\u3400-\u9fff]/.test(raw)
      ? 'ja'
      : 'en';
    try {
      const results = await searchYouTubeViaCompanion(raw, lang);
      if (reqId !== searchReqRef.current) return;
      const top = results.slice(0, 6);
      if (top.length === 0) {
        setLinkError('Video tidak ditemukan. Coba kata kunci lain.');
      } else {
        setSearchResults(top);
      }
    } catch {
      if (reqId !== searchReqRef.current) return;
      const needle = raw.toLowerCase();
      const fallback = CURATED_VIDEOS_BY_LANG[lang].filter(
        (item) =>
          item.title.toLowerCase().includes(needle) ||
          item.channel.toLowerCase().includes(needle)
      );
      if (fallback.length > 0) {
        setSearchResults(fallback.slice(0, 6));
      } else {
        setLinkError(
          'Pencarian YouTube gagal. Coba lagi atau tempel link langsung.'
        );
      }
    } finally {
      if (reqId === searchReqRef.current) setIsSearching(false);
    }
  };

  const handlePickSearchResult = (item: YouTubeSearchResult) => {
    const result = setCustomTrack(item.videoId, { label: item.title });
    if (!result.ok) {
      setLinkError(result.error ?? 'Link YouTube tidak valid');
      return;
    }
    searchReqRef.current += 1;
    setIsSearching(false);
    setSearchResults([]);
    setLinkError(null);
    setCustomLink('');
  };

  const handleClearCustomLink = () => {
    searchReqRef.current += 1;
    setIsSearching(false);
    setSearchResults([]);
    clearCustomTrack();
    setLinkError(null);
    setCustomLink('');
  };

  const isLoginRoute =
    location.pathname.startsWith('/login') ||
    location.pathname.startsWith('/auth/callback');
  if (isLoginRoute) return null;

  return (
    <>
      {floatHidden && (
        <button
          ref={restoreTabRef}
          type="button"
          data-floating-audio-restore="true"
          onPointerDown={handleRestorePointerDown}
          onPointerMove={handleRestorePointerMove}
          onPointerUp={handleRestorePointerEnd}
          onPointerCancel={handleRestorePointerEnd}
          onClick={handleRestoreClick}
          style={
            restorePos
              ? { right: `${restorePos.right}px`, bottom: `${restorePos.bottom}px` }
              : undefined
          }
          aria-label="Tampilkan backsound"
          title="Tampilkan backsound (bisa digeser)"
          className={`fixed z-[240] h-14 w-5 bg-[#1e1f20]/85 hover:bg-[#1e1f20] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] shadow-[0_8px_24px_rgba(2,10,20,0.55)] flex items-center justify-center select-none touch-none cursor-grab active:cursor-grabbing transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${
            restorePos
              ? 'rounded-full'
              : 'right-0 top-1/2 -translate-y-1/2 rounded-l-full border-r-0'
          }`}
        >
          <Music2
            className={`w-3 h-3 ${restorePos ? '' : '-translate-x-[1px]'}`}
            aria-hidden="true"
          />
        </button>
      )}
      <div
        ref={floatRootRef}
        data-floating-audio-control="true"
        data-floating-audio-hidden={floatHidden ? 'true' : 'false'}
        aria-hidden={floatHidden || undefined}
        onPointerEnter={preloadApi}
        onFocus={preloadApi}
        style={
          floatHidden
            ? { left: '-9999px', top: 0 }
            : floatPos
              ? { right: `${floatPos.right}px`, bottom: `${floatPos.bottom}px` }
              : undefined
        }
        className={
          floatHidden
            ? 'fixed z-[45] flex flex-col items-end pointer-events-none opacity-0'
            : `fixed right-2.5 sm:right-5 ${
                readerOpen ? 'z-[240]' : 'z-[45]'
              } flex flex-col items-end pointer-events-none ${
                readerOpen
                  ? 'bottom-[calc(5rem+env(safe-area-inset-bottom,0px))]'
                  : onDashboardRoute
                    ? 'bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] lg:bottom-5'
                    : 'bottom-4 sm:bottom-5'
              }`
        }
      >
      {/* Keep single YouTube iframe mounted offscreen when collapsed (never display: none) */}
      <div
        aria-hidden={!isExpanded}
        className={`mb-2 w-[272px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#1e1f20]/95 border border-[var(--border-subtle,#333537)] shadow-[inset_0_1px_0_rgba(125,211,252,0.12),0_16px_36px_rgba(2,10,20,0.65)] p-3 space-y-2.5 text-white transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
          isExpanded
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 pointer-events-none fixed -left-[9999px] top-0'
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {displayLabel}
            </div>
            <div
              className={`text-[10px] font-medium ${
                status === 'error' ? 'text-amber-300' : 'text-[var(--accent,#a8c7fa)]'
              }`}
            >
              {statusText}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={displayUrl}
              target="_blank"
              rel="noopener noreferrer"
              tabIndex={isExpanded ? undefined : -1}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#131314] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[10px] font-semibold text-[var(--accent,#a8c7fa)] shrink-0 transition-colors"
            >
              <span>YouTube</span>
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={handleHideControl}
              tabIndex={isExpanded ? undefined : -1}
              aria-label="Sembunyikan backsound"
              title="Sembunyikan backsound"
              className="w-6 h-6 rounded-lg bg-[#131314] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <EyeOff className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Valid 16:9 YouTube IFrame host (keeps controls & attribution accessible) */}
        <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-[#131314] border border-[var(--border-subtle,#333537)]">
          <div ref={registerPlayerHost} className="w-full h-full" />
          {status === 'idle' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#131314]/85 text-center px-3">
              <span className="text-[11px] font-semibold text-slate-200">
                {displayLabel}
              </span>
              <span className="text-[10px] text-slate-400">
                Klik Play untuk memutar via YouTube
              </span>
            </div>
          )}
          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#131314]/95 text-center px-3 py-2">
              <AlertCircle
                className="w-4 h-4 text-amber-300 shrink-0"
                aria-hidden="true"
              />
              <p className="text-[10.5px] leading-snug font-medium text-slate-200">
                {errorMessage ?? 'Script YouTube API gagal dimuat'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={retry}
                  tabIndex={isExpanded ? undefined : -1}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[10px] font-semibold text-[var(--accent,#a8c7fa)] cursor-pointer"
                >
                  <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>Coba Lagi</span>
                </button>
                <a
                  href={displayUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  tabIndex={isExpanded ? undefined : -1}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1e1f20] hover:bg-white/[0.08] border border-[var(--border-subtle,#333537)] text-[10px] font-semibold text-slate-200"
                >
                  <span>Buka di YouTube</span>
                </a>
                {isEmbedRestricted && (
                  <p className="text-[9.5px] leading-snug text-amber-200/90">
                    Tempel link atau cari judul lain di kolom bawah.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Custom YouTube link / title search */}
        <form onSubmit={handleSubmitCustomLink} className="space-y-1">
          <div className="flex items-center gap-1.5">
            {isDirectLinkInput ? (
              <Link2
                className="w-3 h-3 text-[var(--accent,#a8c7fa)] shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Search
                className="w-3 h-3 text-[var(--accent,#a8c7fa)] shrink-0"
                aria-hidden="true"
              />
            )}
            <input
              type="search"
              inputMode="search"
              value={customLink}
              onChange={(e) => {
                setCustomLink(e.target.value);
                if (linkError) setLinkError(null);
                if (searchResults.length > 0) {
                  searchReqRef.current += 1;
                  setIsSearching(false);
                  setSearchResults([]);
                }
              }}
              tabIndex={isExpanded ? undefined : -1}
              placeholder={
                isCustomTrack
                  ? 'Ganti link atau cari judul...'
                  : 'Tempel link / cari judul YouTube...'
              }
              aria-label="Link atau judul YouTube"
              className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-[#131314] border border-[var(--border-subtle,#333537)] text-[10px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[var(--border-subtle,#333537)]"
            />
            <button
              type="submit"
              disabled={isSearching}
              tabIndex={isExpanded ? undefined : -1}
              className="h-7 px-2.5 rounded-lg bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] disabled:opacity-60 border border-[var(--border-subtle,#333537)] text-[10px] font-semibold text-[var(--accent,#a8c7fa)] shrink-0 cursor-pointer transition-colors inline-flex items-center gap-1"
            >
              {isSearching && (
                <Loader2 className="w-2.5 h-2.5 animate-spin" aria-hidden="true" />
              )}
              <span>
                {isSearching ? 'Mencari' : isDirectLinkInput ? 'Pakai' : 'Cari'}
              </span>
            </button>
          </div>
          {linkError && (
            <p className="text-[9.5px] leading-snug text-amber-300">
              {linkError}
            </p>
          )}
          {searchResults.length > 0 && (
            <div className="max-h-44 overflow-y-auto rounded-lg border border-[var(--border-subtle,#333537)] bg-[#131314] divide-y divide-sky-400/10">
              {searchResults.map((item) => (
                <button
                  key={item.videoId}
                  type="button"
                  onClick={() => handlePickSearchResult(item)}
                  tabIndex={isExpanded ? undefined : -1}
                  className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] cursor-pointer transition-colors"
                >
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    loading="lazy"
                    className="w-14 h-8 rounded object-cover shrink-0 bg-black/40"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[10px] font-semibold text-slate-100">
                      {item.title}
                    </span>
                    <span className="block truncate text-[9px] text-[var(--accent,#a8c7fa)]">
                      {item.channel}
                      {item.durationText ? ` · ${item.durationText}` : ''}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {isCustomTrack && (
            <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--accent,#a8c7fa)] bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] rounded-lg px-2 py-1">
              <span className="truncate">Mode link kustom aktif</span>
              <button
                type="button"
                onClick={handleClearCustomLink}
                tabIndex={isExpanded ? undefined : -1}
                className="font-semibold text-[var(--accent,#a8c7fa)] hover:underline shrink-0 cursor-pointer"
              >
                Pakai Bawaan
              </button>
            </div>
          )}
        </form>

        {/* Smooth volume slider & mute control */}
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={toggleMute}
              tabIndex={isExpanded ? undefined : -1}
              aria-label={isMuted || volume === 0 ? 'Aktifkan suara' : 'Bisukan suara'}
              className="w-7 h-7 rounded-lg bg-[#131314] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)]" aria-hidden="true" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={effectiveVolume}
              tabIndex={isExpanded ? undefined : -1}
              aria-label="Volume backsound"
              onChange={(e) => setVolume(Number(e.target.value))}
              style={{
                background: `linear-gradient(to right, #38bdf8 0%, #38bdf8 ${effectiveVolume}%, rgba(255, 255, 255, 0.16) ${effectiveVolume}%, rgba(255, 255, 255, 0.16) 100%)`,
              }}
              className="landing-calc-slider flex-1 min-w-0 cursor-pointer"
            />

            <span className="w-8 text-right text-[11px] font-semibold tabular-nums text-[var(--accent,#a8c7fa)] shrink-0">
              {effectiveVolume}%
            </span>
          </div>
          {isIos && (
            <p className="text-[10px] text-slate-400 leading-tight px-0.5">
              Di iOS, gunakan tombol volume fisik perangkat.
            </p>
          )}
        </div>
      </div>

      {/* Compact dark-glass floating pill (bisa digeser, posisi tersimpan) */}
      <div
        onPointerDown={handlePillPointerDown}
        onPointerMove={handlePillPointerMove}
        onPointerUp={handlePillPointerEnd}
        onPointerCancel={handlePillPointerEnd}
        onClickCapture={handlePillClickCapture}
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[#1e1f20]/95 border border-[var(--border-subtle,#333537)] shadow-[inset_0_1px_0_rgba(125,211,252,0.12),0_12px_28px_rgba(2,10,20,0.55)] px-2 py-1.5 text-white select-none touch-none cursor-grab active:cursor-grabbing"
      >
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-pressed={isPlaying}
          aria-label={
            status === 'error'
              ? 'Coba lagi backsound'
              : isPlaying
                ? 'Jeda backsound'
                : 'Putar backsound'
          }
          title={
            status === 'error'
              ? errorMessage ?? 'Coba lagi backsound'
              : isPlaying
                ? 'Jeda backsound'
                : 'Putar backsound'
          }
          className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${
            status === 'error'
              ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/45 text-amber-300'
              : 'bg-[var(--accent-soft,rgba(168,199,250,0.12))] hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] border-[var(--border-subtle,#333537)] text-[var(--accent,#a8c7fa)]'
          }`}
        >
          {status === 'loading' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : status === 'error' ? (
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          ) : isPlaying ? (
            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5 translate-x-[0.5px]" aria-hidden="true" />
          )}
        </button>

        {/* Mini 3-bar equalizer */}
        <span
          aria-hidden="true"
          className="inline-flex items-end gap-[2px] h-3.5 px-0.5 shrink-0"
        >
          {EQ_DELAYS.map((delay, idx) => (
            <span
              key={idx}
              style={{
                animationDelay: `${delay}ms`,
                animationPlayState: eqRunning ? 'running' : 'paused',
              }}
              className={`w-[2.5px] h-full rounded-full origin-bottom will-change-transform ${
                eqRunning
                  ? 'editorial-anim-eq-bar bg-[var(--accent,#a8c7fa)]'
                  : 'scale-y-[0.35] bg-slate-500/70'
              }`}
            />
          ))}
        </span>

        {/* Concise track / error / autoplay status label */}
        <button
          type="button"
          onClick={handleToggleExpand}
          className="text-left pr-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 rounded"
        >
          <span
            className={`hidden sm:inline text-[11px] font-semibold whitespace-nowrap ${
              status === 'error' ? 'text-amber-200' : 'text-slate-200'
            }`}
          >
            {status === 'blocked'
              ? 'Klik Play'
              : status === 'error'
                ? errorCode !== null
                  ? `Error ${errorCode}`
                  : 'Audio Terblokir'
                : displayLabel}
          </span>
          <span
            className={`inline sm:hidden text-[11px] font-semibold whitespace-nowrap ${
              status === 'error' ? 'text-amber-200' : 'text-slate-200'
            }`}
          >
            {status === 'blocked'
              ? 'Play'
              : status === 'error'
                ? errorCode !== null
                  ? `Err ${errorCode}`
                  : 'Error'
                : isCustomTrack
                  ? 'Kustom'
                  : activeTrack.shortLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleMute}
          aria-pressed={isMuted || volume === 0}
          aria-label={isMuted || volume === 0 ? 'Aktifkan suara' : 'Bisukan suara'}
          title={isMuted || volume === 0 ? 'Aktifkan suara' : 'Bisukan suara'}
          className="w-7 h-7 rounded-full hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-slate-300 hover:text-[var(--accent,#a8c7fa)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {isMuted || volume === 0 ? (
            <VolumeX className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[var(--accent,#a8c7fa)]" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={handleHideControl}
          aria-label="Sembunyikan backsound"
          title="Sembunyikan backsound"
          className="w-7 h-7 rounded-full hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-slate-300 hover:text-[var(--accent,#a8c7fa)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleToggleExpand}
          aria-expanded={isExpanded}
          aria-label={isExpanded ? 'Tutup kontrol volume' : 'Buka kontrol volume & player'}
          title={isExpanded ? 'Tutup kontrol volume' : 'Buka kontrol volume & player'}
          className="w-7 h-7 rounded-full hover:bg-[var(--accent-soft,rgba(168,199,250,0.12))] text-slate-300 hover:text-[var(--accent,#a8c7fa)] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          {isExpanded ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
      </div>
    </>
  );
}

export const FloatingAudioControl = memo(FloatingAudioControlInner);
