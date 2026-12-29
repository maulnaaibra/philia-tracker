import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  ArrowUpDown,
  BookOpen,
  ClipboardCheck,
  ClipboardList,
  Copy,
  Eraser,
  Loader2,
  Minus,
  Pause,
  Play,
  Plus,
  Plug,
  PlugZap,
  Save,
  Timer as TimerIcon,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import toast from 'react-hot-toast';
import { useCatalog } from '../lib/catalogLoader';
import { searchLiveCatalogMedia } from '../lib/liveCatalogSearch';
import {
  composeLogNotesWithMeta,
  countJapaneseReadingStats,
} from '../lib/mediaLogos';
import { supabase } from '../lib/supabase';
import { logXp } from '../utils/xp';
import type { PrimaryMediaCategory } from '../types';

interface TexthookerSectionProps {
  userId?: string;
  onSaved?: () => void;
}

interface HookLineEntry {
  id: string;
  text: string;
  chars: number;
  words: number;
  elapsedSec: number;
  createdAt: number;
}

type WsStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const LINES_STORAGE_KEY = 'philia_texthooker_lines_v2';
const LEGACY_TEXT_KEY = 'philia_texthooker_text_v1';
const META_STORAGE_KEY = 'philia_texthooker_meta_v2';
const WS_URL_STORAGE_KEY = 'philia_texthooker_ws_url_v1';

const CATEGORIES: Array<{ id: PrimaryMediaCategory; label: string }> = [
  { id: 'manga', label: 'Manga' },
  { id: 'visual_novel', label: 'Visual Novel' },
  { id: 'light_novel', label: 'Light Novel / Novel' },
  { id: 'book', label: 'Buku' },
];

const FONT_OPTIONS = [
  {
    id: 'gothic',
    label: 'Noto Sans JP',
    stack: '"Noto Sans JP", "Hiragino Kaku Gothic ProN", sans-serif',
  },
  {
    id: 'mincho',
    label: 'Noto Serif JP',
    stack: '"Noto Serif JP", "Yu Mincho", serif',
  },
  {
    id: 'system',
    label: 'Sans Sistem',
    stack: 'system-ui, -apple-system, sans-serif',
  },
] as const;

function extractLineTextFromWs(rawData: unknown): string {
  const str = typeof rawData === 'string' ? rawData.trim() : '';
  if (!str) return '';
  if (str.startsWith('{')) {
    try {
      const parsed = JSON.parse(str) as Record<string, unknown>;
      const cand =
        parsed.sentence ?? parsed.text ?? parsed.line ?? parsed.content;
      if (typeof cand === 'string') return cand.trim();
    } catch {
      // plain string fallback below
    }
  }
  return str;
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h.toString().padStart(2, '0')}:${m
    .toString()
    .padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const TexthookerSection: React.FC<TexthookerSectionProps> = ({
  userId,
  onSaved,
}) => {
  const [lines, setLines] = useState<HookLineEntry[]>(() => {
    try {
      const raw = localStorage.getItem(LINES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as HookLineEntry[];
        if (Array.isArray(parsed)) return parsed;
      }
      const legacy = localStorage.getItem(LEGACY_TEXT_KEY);
      if (legacy && legacy.trim()) {
        const parts = legacy
          .split(/\n+/)
          .map((s) => s.trim())
          .filter(Boolean);
        return parts.map((p, idx) => {
          const st = countJapaneseReadingStats(p);
          return {
            id: `legacy-${Date.now()}-${idx}`,
            text: p,
            chars: st.chars,
            words: st.words,
            elapsedSec: 0,
            createdAt: Date.now() - (parts.length - idx) * 1000,
          };
        });
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const savedMeta = useMemo(() => {
    try {
      const raw = localStorage.getItem(META_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, []);

  const [removedStack, setRemovedStack] = useState<HookLineEntry[]>([]);
  const [elapsedBase, setElapsedBase] = useState<number>(
    () => Number(savedMeta.elapsedBase) || 0
  );
  const [runStart, setRunStart] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [lastActivityAt, setLastActivityAt] = useState<number>(() =>
    Date.now()
  );

  const [title, setTitle] = useState<string>(() =>
    typeof savedMeta.title === 'string' ? savedMeta.title : ''
  );
  const [category, setCategory] = useState<PrimaryMediaCategory>(() =>
    CATEGORIES.some((c) => c.id === savedMeta.category)
      ? (savedMeta.category as PrimaryMediaCategory)
      : 'manga'
  );
  const [pagesRead, setPagesRead] = useState<number>(
    () => Number(savedMeta.pagesRead) || 0
  );

  // WebSocket state
  const [wsUrl, setWsUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(WS_URL_STORAGE_KEY) || 'ws://localhost:6677';
    } catch {
      return 'ws://localhost:6677';
    }
  });
  const [wsEnabled, setWsEnabled] = useState(false);
  const [wsAutoReconnect, setWsAutoReconnect] = useState(true);
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');

  // Clipboard OCR watcher & manual box
  const [clipboardWatch, setClipboardWatch] = useState(false);
  const [showManualBox, setShowManualBox] = useState(false);
  const [manualDraft, setManualDraft] = useState('');
  const lastClipTextRef = useRef('');

  // Reader settings & analytics chart
  const [fontSize, setFontSize] = useState<number>(
    () => Number(savedMeta.fontSize) || 20
  );
  const [fontId, setFontId] = useState<string>(() =>
    typeof savedMeta.fontId === 'string' ? savedMeta.fontId : 'gothic'
  );
  const [newestFirst, setNewestFirst] = useState<boolean>(
    () => savedMeta.newestFirst !== false
  );
  const [idlePauseSec, setIdlePauseSec] = useState<number>(() =>
    typeof savedMeta.idlePauseSec === 'number' ? savedMeta.idlePauseSec : 60
  );
  const [showSpeedChart, setShowSpeedChart] = useState(false);
  const [autoPausedNotice, setAutoPausedNotice] = useState(false);
  const [saving, setSaving] = useState(false);

  // Title autocomplete
  const [titleFocused, setTitleFocused] = useState(false);
  const [liveTitleResults, setLiveTitleResults] = useState<
    Array<{ id: string; title: string; category: PrimaryMediaCategory }>
  >([]);

  const elapsedMs =
    elapsedBase + (runStart !== null ? Math.max(0, now - runStart) : 0);

  const elapsedMsRef = useRef(elapsedMs);
  elapsedMsRef.current = elapsedMs;
  const runStartRef = useRef(runStart);
  runStartRef.current = runStart;

  // Persist lines & meta
  useEffect(() => {
    try {
      localStorage.setItem(LINES_STORAGE_KEY, JSON.stringify(lines.slice(-1500)));
    } catch {
      // ignore quota error
    }
  }, [lines]);

  useEffect(() => {
    try {
      localStorage.setItem(
        META_STORAGE_KEY,
        JSON.stringify({
          title,
          category,
          pagesRead,
          elapsedBase: elapsedMs,
          fontSize,
          fontId,
          newestFirst,
          idlePauseSec,
        })
      );
    } catch {
      // ignore quota error
    }
  }, [
    title,
    category,
    pagesRead,
    elapsedMs,
    fontSize,
    fontId,
    newestFirst,
    idlePauseSec,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(WS_URL_STORAGE_KEY, wsUrl);
    } catch {
      // ignore
    }
  }, [wsUrl]);

  // Live clock + idle auto-pause monitor
  useEffect(() => {
    const timer = window.setInterval(() => {
      const tNow = Date.now();
      setNow(tNow);
      if (
        runStartRef.current !== null &&
        idlePauseSec > 0 &&
        tNow - lastActivityAt >= idlePauseSec * 1000
      ) {
        setElapsedBase(
          (prev) => prev + Math.max(0, tNow - runStartRef.current!)
        );
        setRunStart(null);
        setAutoPausedNotice(true);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [idlePauseSec, lastActivityAt]);

  const appendHookText = useCallback((rawText: string) => {
    const cleaned = rawText.trim();
    if (!cleaned) return false;
    const stats = countJapaneseReadingStats(cleaned);
    const charFallback = stats.chars > 0 ? stats.chars : (cleaned.match(/[^\s]/g) ?? []).length;
    const wordFallback = stats.words > 0 ? stats.words : Math.max(1, Math.round(charFallback / 3));

    let added = false;
    setLines((prev) => {
      const latest = prev[prev.length - 1];
      if (latest && latest.text === cleaned) {
        return prev;
      }
      added = true;
      return [
        ...prev,
        {
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          text: cleaned,
          chars: charFallback,
          words: wordFallback,
          elapsedSec: Math.floor(elapsedMsRef.current / 1000),
          createdAt: Date.now(),
        },
      ];
    });

    if (added) {
      const tNow = Date.now();
      setLastActivityAt(tNow);
      setNow(tNow);
      setAutoPausedNotice(false);
      if (runStartRef.current === null) {
        setRunStart(tNow);
      }
    }
    return added;
  }, []);

  // WebSocket listener with optional auto-reconnect
  useEffect(() => {
    if (!wsEnabled) {
      setWsStatus('disconnected');
      return;
    }

    let closedByUser = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByUser) return;
      try {
        setWsStatus('connecting');
        ws = new WebSocket(wsUrl.trim());
        ws.onopen = () => {
          if (closedByUser) {
            ws?.close();
            return;
          }
          setWsStatus('connected');
        };
        ws.onmessage = (ev) => {
          const text = extractLineTextFromWs(ev.data);
          if (text) appendHookText(text);
        };
        ws.onerror = () => {
          setWsStatus('error');
        };
        ws.onclose = () => {
          if (closedByUser) {
            setWsStatus('disconnected');
            return;
          }
          setWsStatus('disconnected');
          if (wsAutoReconnect) {
            reconnectTimer = window.setTimeout(connect, 3000);
          }
        };
      } catch {
        setWsStatus('error');
        if (wsAutoReconnect && !closedByUser) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      }
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [wsEnabled, wsUrl, wsAutoReconnect, appendHookText]);

  // Clipboard OCR watcher & window paste shortcut
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const activeTag = (
        document.activeElement?.tagName || ''
      ).toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;
      const pasted = e.clipboardData?.getData('text')?.trim();
      if (pasted) {
        e.preventDefault();
        lastClipTextRef.current = pasted;
        if (appendHookText(pasted)) {
          toast.success('Teks dari clipboard ditambahkan');
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [appendHookText]);

  useEffect(() => {
    if (!clipboardWatch || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void navigator.clipboard
        .readText()
        .then((clip) => {
          const clean = clip.trim();
          if (!clean || clean === lastClipTextRef.current) return;
          lastClipTextRef.current = clean;
          const st = countJapaneseReadingStats(clean);
          if (st.chars >= 1) {
            appendHookText(clean);
          }
        })
        .catch(() => {
          // ignore permission denied when window isn't focused
        });
    }, 1200);
    return () => window.clearInterval(timer);
  }, [clipboardWatch, appendHookText]);

  const { items: catalogEntries } = useCatalog<{
    id?: string;
    title?: string;
    romajiTitle?: string;
    category?: string;
  }>();

  // Title autocomplete
  const localTitleSuggestions = useMemo(() => {
    const q = title.trim().toLowerCase();
    if (!q) return [];
    const out: Array<{
      id: string;
      title: string;
      category: PrimaryMediaCategory;
    }> = [];
    for (const item of catalogEntries) {
      const tStr = item.title?.trim() || '';
      const rStr = item.romajiTitle?.trim() || '';
      if (
        tStr.toLowerCase().includes(q) ||
        rStr.toLowerCase().includes(q)
      ) {
        const mapped: PrimaryMediaCategory =
          item.category === 'manga' ||
          item.category === 'visual_novel' ||
          item.category === 'light_novel' ||
          item.category === 'book'
            ? item.category
            : 'manga';
        out.push({ id: `loc-${item.id || tStr}`, title: tStr, category: mapped });
        if (out.length >= 5) break;
      }
    }
    return out;
  }, [title, catalogEntries]);

  useEffect(() => {
    const q = title.trim();
    if (!titleFocused || q.length < 2) {
      setLiveTitleResults([]);
      return;
    }
    let alive = true;
    const tmr = window.setTimeout(() => {
      void searchLiveCatalogMedia(q, 'Semua')
        .then((res) => {
          if (!alive) return;
          setLiveTitleResults(
            res
              .filter((r) =>
                ['manga', 'light_novel', 'visual_novel', 'book'].includes(
                  r.category
                )
              )
              .slice(0, 5)
              .map((r) => ({
                id: `live-${r.id}`,
                title: r.title,
                category: (r.category as PrimaryMediaCategory) || 'manga',
              }))
          );
        })
        .catch(() => {});
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(tmr);
    };
  }, [titleFocused, title]);

  const titleSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const merged = [...localTitleSuggestions, ...liveTitleResults];
    return merged.filter((item) => {
      const k = item.title.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [localTitleSuggestions, liveTitleResults]);

  // Metrics & Intelligence data
  const metrics = useMemo(() => {
    let chars = 0;
    let words = 0;
    const uniqueSet = new Set<string>();
    for (const l of lines) {
      chars += l.chars;
      words += l.words;
      for (const ch of l.text) {
        if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(ch)) {
          uniqueSet.add(ch);
        }
      }
    }
    const activeMinutes = elapsedMs / 60000;
    const safeMin = Math.max(1, Math.round(activeMinutes));
    const charsPerHour =
      activeMinutes > 0.2 ? Math.round((chars * 60) / activeMinutes) : 0;
    const wordsPerMin =
      activeMinutes > 0.2 ? Math.round(words / activeMinutes) : 0;
    const previewXp = logXp({
      id: 'texthooker-preview',
      user_id: userId || 'preview',
      title: title || 'Texthooker',
      category,
      duration_minutes: safeMin,
      cards_mined: 0,
      characters_read: chars,
      notes: null,
      logged_date: '',
      created_at: '',
    });
    return {
      chars,
      words,
      uniqueChars: uniqueSet.size,
      minutes: Math.floor(activeMinutes),
      charsPerHour,
      wordsPerMin,
      previewXp,
    };
  }, [lines, elapsedMs, userId, title, category]);

  const speedBuckets = useMemo(() => {
    if (lines.length === 0) return [];
    const byMinute = new Map<number, number>();
    let maxMin = 0;
    for (const l of lines) {
      const m = Math.max(1, Math.floor((l.elapsedSec || 0) / 60) + 1);
      maxMin = Math.max(maxMin, m);
      byMinute.set(m, (byMinute.get(m) ?? 0) + l.chars);
    }
    const data: Array<{ minute: string; chars: number; speedHour: number }> = [];
    for (let m = 1; m <= maxMin; m += 1) {
      const c = byMinute.get(m) ?? 0;
      data.push({
        minute: `${m}m`,
        chars: c,
        speedHour: c * 60,
      });
    }
    return data;
  }, [lines]);

  const handleToggleTimer = () => {
    setAutoPausedNotice(false);
    if (runStart !== null) {
      setElapsedBase((prev) => prev + Math.max(0, Date.now() - runStart));
      setRunStart(null);
      setNow(Date.now());
    } else {
      const tNow = Date.now();
      setRunStart(tNow);
      setNow(tNow);
      setLastActivityAt(tNow);
    }
  };

  const handleToggleClipboardWatch = async () => {
    if (clipboardWatch) {
      setClipboardWatch(false);
      return;
    }
    try {
      const initial = await navigator.clipboard.readText();
      lastClipTextRef.current = initial.trim();
      setClipboardWatch(true);
      toast.success(
        'Pemantau Clipboard OCR aktif! Salin teks dari Fushi/Mokuro/Yomitan untuk masuk otomatis.'
      );
    } catch {
      toast.error(
        'Izinkan akses clipboard di browser atau klik kanan -> Paste (Ctrl+V) di halaman ini.'
      );
      setClipboardWatch(true);
    }
  };

  const handleAddManualText = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = manualDraft
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    let addedCount = 0;
    for (const p of parts) {
      if (appendHookText(p)) addedCount += 1;
    }
    if (addedCount > 0) {
      setManualDraft('');
      toast.success(`+${addedCount} baris ditambahkan`);
    }
  };

  const handleDeleteLine = (id: string) => {
    setLines((prev) => {
      const target = prev.find((l) => l.id === id);
      if (target) {
        setRemovedStack((st) => [...st.slice(-19), target]);
      }
      return prev.filter((l) => l.id !== id);
    });
  };

  const handleUndoDelete = () => {
    const last = removedStack[removedStack.length - 1];
    if (!last) return;
    setRemovedStack((st) => st.slice(0, -1));
    setLines((prev) =>
      [...prev, last].sort((a, b) => a.createdAt - b.createdAt)
    );
  };

  const handleClear = () => {
    if (
      lines.length > 0 &&
      !window.confirm('Hapus semua baris teks dan reset timer sesi ini?')
    ) {
      return;
    }
    setLines([]);
    setRemovedStack([]);
    setElapsedBase(0);
    setRunStart(null);
    setPagesRead(0);
    setAutoPausedNotice(false);
    setNow(Date.now());
  };

  const handleSave = async () => {
    if (!userId) {
      toast.error('Sesi belum siap. Coba muat ulang.');
      return;
    }
    if (metrics.chars < 1) {
      toast.error('Belum ada teks Jepang yang tercatat.');
      return;
    }
    const durationMinutes = Math.max(1, Math.round(elapsedMs / 60000));
    setSaving(true);
    try {
      const today = new Date();
      const loggedDate = `${today.getFullYear()}-${String(
        today.getMonth() + 1
      ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const composedNotes = composeLogNotesWithMeta('Texthooker Live', {
        appId: 'texthooker',
        wordsRead: metrics.words,
        pagesRead: pagesRead > 0 ? pagesRead : null,
      });

      const baseRow = {
        user_id: userId,
        title: title.trim() || `Texthooker — ${category === 'manga' ? 'Manga' : 'Visual Novel'}`,
        category,
        duration_minutes: durationMinutes,
        cards_mined: 0,
        characters_read: metrics.chars,
        notes: composedNotes,
        logged_date: loggedDate,
      };

      let { error } = await supabase.from('immersion_logs').insert(baseRow);
      if (error && error.message.toLowerCase().includes('characters_read')) {
        const { characters_read: _omit, ...fallbackRow } = baseRow;
        const retry = await supabase.from('immersion_logs').insert(fallbackRow);
        error = retry.error;
      }
      if (error) throw error;

      toast.success(
        `Tersimpan: ${durationMinutes} mnt • ${metrics.chars.toLocaleString(
          'id-ID'
        )} kar • ~${metrics.words.toLocaleString('id-ID')} kata`
      );
      onSaved?.();
      setLines([]);
      setRemovedStack([]);
      setElapsedBase(0);
      setRunStart(null);
      setPagesRead(0);
      setAutoPausedNotice(false);
      setNow(Date.now());
      setTitle('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan sesi.');
    } finally {
      setSaving(false);
    }
  };

  const displayedLines = useMemo(
    () => (newestFirst ? [...lines].reverse() : lines),
    [lines, newestFirst]
  );

  const activeFontStack =
    FONT_OPTIONS.find((f) => f.id === fontId)?.stack ?? FONT_OPTIONS[0].stack;

  return (
    <div className="space-y-4 animate-tab-in">
      {/* Header & Live Connections */}
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2
                className="text-base sm:text-lg font-semibold"
                style={{ color: 'var(--text-primary, #e3e3e3)' }}
              >
                Texthooker &amp; OCR
              </h2>
              <span
                className="inline-flex items-center gap-1.5 text-[11px] font-medium"
                style={{
                  color:
                    wsStatus === 'connected'
                      ? 'var(--accent, #a8c7fa)'
                      : 'var(--text-secondary, #c4c7c5)',
                }}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${wsStatus === 'connected' || wsStatus === 'connecting' ? 'animate-pulse' : ''}`}
                  style={{
                    backgroundColor:
                      wsStatus === 'connected'
                        ? 'var(--accent, #a8c7fa)'
                        : wsStatus === 'connecting'
                          ? '#f59e0b'
                          : 'rgba(148, 163, 184, 0.55)',
                  }}
                />
                {wsStatus === 'connected'
                  ? 'WebSocket aktif'
                  : wsStatus === 'connecting'
                    ? 'Menyambung...'
                    : 'WebSocket mati'}
              </span>
              {autoPausedNotice && (
                <span
                  className="text-[11px] font-medium"
                  style={{ color: '#f59e0b' }}
                >
                  · Dijeda otomatis (idle)
                </span>
              )}
            </div>
            <p
              className="text-xs mt-0.5"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Tangkap teks lewat WebSocket, Clipboard OCR, atau Ctrl+V.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium tabular-nums inline-flex items-center gap-1.5"
            >
              <TimerIcon className="w-3.5 h-3.5 opacity-75" />
              {formatDuration(elapsedMs)}
            </span>
            <button
              type="button"
              onClick={handleToggleTimer}
              style={{
                backgroundColor:
                  runStart !== null
                    ? 'var(--bg-elevated, #282a2c)'
                    : 'var(--accent, #a8c7fa)',
                color:
                  runStart !== null
                    ? 'var(--text-primary, #e3e3e3)'
                    : 'var(--accent-on, #062e6f)',
                borderColor:
                  runStart !== null ? 'var(--border-subtle, #333537)' : 'transparent',
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:brightness-105 transition"
            >
              {runStart !== null ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {runStart !== null ? 'Jeda' : elapsedBase > 0 ? 'Lanjut' : 'Mulai'}
            </button>
            {removedStack.length > 0 && (
              <button
                type="button"
                onClick={handleUndoDelete}
                style={{
                  backgroundColor: 'var(--bg-surface, #1e1f20)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
                className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                title="Kembalikan baris terakhir yang dihapus"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={handleClear}
              style={{
                backgroundColor: 'var(--bg-surface, #1e1f20)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-secondary, #c4c7c5)',
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:opacity-100"
            >
              <Eraser className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Flat WebSocket & Clipboard OCR Toolbar (no nested wrapper box) */}
        <div
          className="flex flex-col lg:flex-row gap-2.5 lg:items-center justify-between pt-3 border-t"
          style={{ borderColor: 'var(--border-subtle, #333537)' }}
        >
          <div className="flex items-center gap-2 flex-wrap flex-1">
            <input
              type="text"
              value={wsUrl}
              onChange={(e) => setWsUrl(e.target.value)}
              disabled={wsEnabled}
              aria-label="URL WebSocket Texthooker"
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="h-8 px-2.5 rounded-lg border text-xs w-44 focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setWsEnabled((v) => !v)}
              style={{
                backgroundColor: wsEnabled
                  ? 'var(--accent-soft, rgba(168,199,250,0.14))'
                  : 'var(--bg-elevated, #282a2c)',
                borderColor: wsEnabled
                  ? 'var(--accent, #a8c7fa)'
                  : 'var(--border-subtle, #333537)',
                color: wsEnabled
                  ? 'var(--accent, #a8c7fa)'
                  : 'var(--text-primary, #e3e3e3)',
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              {wsEnabled ? (
                <>
                  <PlugZap className="w-3.5 h-3.5" /> Putus WS
                </>
              ) : (
                <>
                  <Plug className="w-3.5 h-3.5" /> Hubungkan WS
                </>
              )}
            </button>
            <label
              className="inline-flex items-center gap-1.5 text-xs cursor-pointer"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              <input
                type="checkbox"
                checked={wsAutoReconnect}
                onChange={(e) => setWsAutoReconnect(e.target.checked)}
                style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                className="rounded cursor-pointer"
              />
              Auto-reconnect
            </label>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => void handleToggleClipboardWatch()}
              style={{
                backgroundColor: clipboardWatch
                  ? 'var(--accent, #a8c7fa)'
                  : 'var(--bg-surface, #1e1f20)',
                borderColor: clipboardWatch
                  ? 'var(--accent, #a8c7fa)'
                  : 'var(--border-subtle, #333537)',
                color: clipboardWatch
                  ? 'var(--accent-on, #062e6f)'
                  : 'var(--text-primary, #e3e3e3)',
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              {clipboardWatch ? (
                <ClipboardCheck className="w-3.5 h-3.5" />
              ) : (
                <ClipboardList className="w-3.5 h-3.5 opacity-75" />
              )}
              {clipboardWatch ? 'Pantau Clipboard: ON' : 'Pantau Clipboard'}
            </button>

            <button
              type="button"
              onClick={() => setShowManualBox((v) => !v)}
              style={{
                backgroundColor: 'var(--bg-surface, #1e1f20)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer hover:opacity-90"
            >
              {showManualBox ? 'Tutup Input' : '+ Tempel Teks'}
            </button>
          </div>
        </div>

        {/* Single Flat Inline Metrics Strip (no 6 boxes, no sparkles, no font-mono) */}
        <div
          className="flex flex-wrap items-center gap-x-6 gap-y-2 py-2.5 border-y"
          style={{ borderColor: 'var(--border-subtle, #333537)' }}
        >
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
              Karakter JP
            </span>
            <span
              className="text-sm font-semibold tabular-nums"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {metrics.chars.toLocaleString('id-ID')}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
              Kata
            </span>
            <span
              className="text-sm font-semibold tabular-nums"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {metrics.words.toLocaleString('id-ID')}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
              Baris / Kanji unik
            </span>
            <span
              className="text-sm font-semibold tabular-nums"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {lines.length}{' '}
              <span className="text-xs font-normal" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                ({metrics.uniqueChars})
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
              Halaman
            </span>
            <button
              type="button"
              onClick={() => setPagesRead((p) => Math.max(0, p - 1))}
              aria-label="Kurangi halaman"
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="w-5 h-5 rounded border flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span
              className="text-sm font-semibold tabular-nums min-w-[2ch] text-center"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {pagesRead}
            </span>
            <button
              type="button"
              onClick={() => setPagesRead((p) => p + 1)}
              aria-label="Tambah halaman"
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="w-5 h-5 rounded border flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
              Kecepatan
            </span>
            <span
              className="text-sm font-semibold tabular-nums"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {metrics.charsPerHour.toLocaleString('id-ID')}{' '}
              <span className="text-[11px] font-normal" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
                kar/j
              </span>
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px]" style={{ color: 'var(--text-secondary, #c4c7c5)' }}>
              Estimasi EXP
            </span>
            <span
              className="text-sm font-semibold tabular-nums"
              style={{ color: 'var(--accent, #a8c7fa)' }}
            >
              +{metrics.previewXp}
            </span>
          </div>
        </div>

        {/* Display & Reader Controls */}
        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <label
              className="inline-flex items-center gap-1.5 text-xs"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Font
              <select
                value={fontId}
                onChange={(e) => setFontId(e.target.value)}
                style={{
                  backgroundColor: 'var(--bg-elevated, #282a2c)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
                className="h-7 px-2 rounded-lg border text-xs font-medium"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>

            <label
              className="inline-flex items-center gap-1.5 text-xs tabular-nums"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Ukuran {fontSize}px
              <input
                type="range"
                min={14}
                max={32}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                className="w-20 cursor-pointer"
              />
            </label>

            <label
              className="inline-flex items-center gap-1.5 text-xs"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Auto-pause idle
              <select
                value={idlePauseSec}
                onChange={(e) => setIdlePauseSec(Number(e.target.value))}
                style={{
                  backgroundColor: 'var(--bg-elevated, #282a2c)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
                className="h-7 px-2 rounded-lg border text-xs font-medium"
              >
                <option value={30}>30 dtk</option>
                <option value={60}>60 dtk</option>
                <option value={120}>120 dtk</option>
                <option value={0}>Off</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNewestFirst((v) => !v)}
              style={{
                backgroundColor: 'var(--bg-surface, #1e1f20)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="h-7 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="w-3 h-3 opacity-75" />
              {newestFirst ? 'Terbaru di Atas' : 'Terbaru di Bawah'}
            </button>
            <button
              type="button"
              onClick={() => setShowSpeedChart((v) => !v)}
              style={{
                backgroundColor: showSpeedChart
                  ? 'var(--accent-soft, rgba(168,199,250,0.14))'
                  : 'var(--bg-surface, #1e1f20)',
                borderColor: showSpeedChart
                  ? 'var(--accent, #a8c7fa)'
                  : 'var(--border-subtle, #333537)',
                color: showSpeedChart
                  ? 'var(--accent, #a8c7fa)'
                  : 'var(--text-primary, #e3e3e3)',
              }}
              className="h-7 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Activity className="w-3 h-3 opacity-75" />
              Grafik Kecepatan
            </button>
          </div>
        </div>

        {/* Session Speed Chart */}
        {showSpeedChart && speedBuckets.length > 0 && (
          <div
            className="pt-3 border-t"
            style={{ borderColor: 'var(--border-subtle, #333537)' }}
          >
            <div
              className="text-xs font-medium mb-2"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Kecepatan Karakter / Jam
            </div>
            <div className="h-36">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={speedBuckets}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="minute" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} width={46} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="speedHour"
                    name="Karakter/jam"
                    stroke="var(--accent, #a8c7fa)"
                    fill="var(--accent, #a8c7fa)"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Collapsible Manual Input */}
        {showManualBox && (
          <form onSubmit={handleAddManualText} className="space-y-2">
            <textarea
              rows={3}
              value={manualDraft}
              onChange={(e) => setManualDraft(e.target.value)}
              placeholder="Tempel teks Jepang di sini..."
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="w-full p-3 rounded-xl border text-sm focus:outline-none font-japanese"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                style={{
                  backgroundColor: 'var(--accent, #a8c7fa)',
                  color: 'var(--accent-on, #062e6f)',
                }}
                className="h-8 px-3.5 rounded-lg text-xs font-medium cursor-pointer"
              >
                Tambahkan ke Sesi
              </button>
            </div>
          </form>
        )}

        {/* Interactive Lines Feed */}
        <div
          style={{
            backgroundColor: 'var(--bg-surface, #1e1f20)',
            borderColor: 'var(--border-subtle, #333537)',
          }}
          className="rounded-xl border min-h-[260px] max-h-[420px] overflow-y-auto p-3 divide-y"
        >
          {displayedLines.length === 0 ? (
            <div
              className="py-16 text-center space-y-1.5"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              <p className="text-sm font-medium" style={{ color: 'var(--text-primary, #e3e3e3)' }}>
                Belum ada teks masuk di sesi ini.
              </p>
              <p className="text-xs">
                Aktifkan Pantau Clipboard, hubungkan WebSocket, atau tekan Ctrl+V.
              </p>
            </div>
          ) : (
            displayedLines.map((line) => (
              <div
                key={line.id}
                style={{ borderColor: 'var(--border-subtle, #333537)' }}
                className="group py-2.5 px-1.5 flex items-start justify-between gap-2 transition"
              >
                <p
                  className="leading-relaxed select-text break-words flex-1 font-japanese"
                  style={{
                    fontSize: `${fontSize}px`,
                    fontFamily: activeFontStack,
                    color: 'var(--text-primary, #e3e3e3)',
                  }}
                >
                  {line.text}
                </p>
                <div className="flex items-center gap-1 shrink-0 opacity-70 group-hover:opacity-100">
                  <span
                    className="text-[11px] tabular-nums mr-1"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    {line.chars}k
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(line.text);
                      toast.success('Disalin');
                    }}
                    title="Salin baris"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    className="p-1 rounded-md hover:bg-current/[0.08] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLine(line.id)}
                    title="Hapus baris"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    className="p-1 rounded-md hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Save Bar with Media Autocomplete */}
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <div className="flex-1 space-y-1 relative">
            <span
              className="text-[11px] font-medium"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Judul Manga / Novel / VN
            </span>
            <input
              value={title}
              onFocus={() => setTitleFocused(true)}
              onBlur={() => {
                window.setTimeout(() => setTitleFocused(false), 180);
              }}
              onChange={(e) => {
                setTitle(e.target.value);
                setTitleFocused(true);
              }}
              placeholder="Mis. よつばと! / Steins;Gate"
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="w-full h-9 px-3 rounded-lg border text-xs focus:outline-none"
            />
            {titleFocused && titleSuggestions.length > 0 && (
              <div
                style={{
                  backgroundColor: 'var(--bg-surface, #1e1f20)',
                  borderColor: 'var(--border-subtle, #333537)',
                }}
                className="philia-solid-popover absolute z-30 left-0 right-0 bottom-full mb-1 rounded-xl border shadow-xl max-h-48 overflow-y-auto divide-y"
              >
                {titleSuggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      setTitle(s.title);
                      setCategory(s.category);
                      setTitleFocused(false);
                    }}
                    style={{
                      color: 'var(--text-primary, #e3e3e3)',
                      borderColor: 'var(--border-subtle, #333537)',
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium hover:bg-current/[0.06] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate">{s.title}</span>
                    <span
                      className="text-[10.5px] shrink-0"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      {s.category}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="space-y-1">
            <span
              className="block text-[11px] font-medium"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Kategori
            </span>
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as PrimaryMediaCategory)
              }
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="h-9 px-3 rounded-lg border text-xs font-medium focus:outline-none cursor-pointer"
            >
              {CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            disabled={saving || metrics.chars < 1}
            onClick={() => void handleSave()}
            style={{
              backgroundColor: 'var(--accent, #a8c7fa)',
              color: 'var(--accent-on, #062e6f)',
            }}
            className="h-9 px-4 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer hover:brightness-105 transition"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Simpan ke Log ({metrics.chars.toLocaleString('id-ID')} kar)
          </button>
        </div>
      </div>

      <div className="card-pro p-4 text-[11px] text-slate-500 flex items-start gap-2">
        <BookOpen className="w-4 h-4 text-rose-600 shrink-0" />
        <p>
          Mode NihongoTracker Live: timer berjalan otomatis begitu teks pertama
          masuk dan otomatis jeda saat Anda berhenti membaca ({idlePauseSec}s).
          Setiap kalimat dirender sebagai teks interaktif agar popup kamus{' '}
          <strong>Yomitan</strong> langsung berfungsi.
        </p>
      </div>
    </div>
  );
};
