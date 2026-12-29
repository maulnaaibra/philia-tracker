import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Minus,
  Pause,
  Play,
  Plus,
  Save,
  Square,
  Timer,
  Trash2,
  Type,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppIcon } from './AppIcon';
import { MediaCover } from './MediaCover';
import { TagSelector } from './TagSelector';
import type { CompanionStatus } from '../lib/companionClient';
import type { ExtensionLiveSession } from '../lib/localBridge';
import {
  composeLogNotesWithMeta,
  countJapaneseReadingStats,
  detectCurrentBrowserBadgeId,
} from '../lib/mediaLogos';
import { supabase } from '../lib/supabase';
import { notifyDiscordSession } from '../lib/discordNotify';
import { getLocalDateString } from '../utils/stats';
import { logXp } from '../utils/xp';
import {
  ALL_LOG_CATEGORIES,
  CATEGORY_META,
  type ImmersionCategory,
  type ImmersionLog,
} from '../types';
import { sanitizeLogTags } from '../lib/tags';

const STORAGE_KEY = 'philia_live_session_v1';

const EPISODE_CATEGORIES = new Set<string>([
  'anime',
  'video',
  'movie',
  'manga',
  'light_novel',
  'book',
]);

const CHAPTER_CATEGORIES = new Set<string>(['manga', 'light_novel', 'book']);
const READING_CATEGORIES = new Set<string>([
  'manga',
  'light_novel',
  'visual_novel',
  'book',
  'reading',
]);

interface LiveSessionState {
  title: string;
  category: ImmersionCategory;
  episode: number;
  startedAt: number;
  logId: string | null;
  savedMinutes: number;
  loggedDate: string;
  paused: boolean;
  pausedMs: number;
  charactersRead?: number;
  wordsRead?: number;
  pagesRead?: number;
  tags?: string[];
}

interface LiveSessionCardProps {
  logs: ImmersionLog[];
  userId: string;
  onSaved: () => void;
  extensionLive?: ExtensionLiveSession | null;
  companionStatus?: CompanionStatus | null;
  onFlushExtension?: () => Promise<void>;
  onFlushCompanion?: () => Promise<void>;
  onOpenTexthooker?: () => void;
  onOpenDevices?: () => void;
  resumeRequest?: {
    title: string;
    category: ImmersionCategory;
    nonce: number;
  } | null;
}

function readStored(): LiveSessionState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LiveSessionState;
    if (!parsed || typeof parsed.startedAt !== 'number' || !parsed.title) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function baseTitleOf(title: string): string {
  return title
    .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, '')
    .trim();
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const LiveSessionCard: React.FC<LiveSessionCardProps> = ({
  logs,
  userId,
  onSaved,
  extensionLive,
  companionStatus,
  onFlushExtension,
  onFlushCompanion,
  onOpenTexthooker,
  onOpenDevices,
  resumeRequest,
}) => {
  const [session, setSession] = useState<LiveSessionState | null>(() => readStored());
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [snippetDraft, setSnippetDraft] = useState('');

  // Form state (dipakai saat belum ada sesi manual berjalan)
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] =
    useState<ImmersionCategory>('anime');
  const [draftEpisode, setDraftEpisode] = useState('');
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [episodeTouched, setEpisodeTouched] = useState(false);

  const savingRef = useRef(false);
  const handledResumeNonceRef = useRef(0);

  useEffect(() => {
    if (!session) {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore
    }
  }, [session]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Respond to Play/Resume button from ActivityLogList
  useEffect(() => {
    if (!resumeRequest || resumeRequest.nonce === handledResumeNonceRef.current) {
      return;
    }
    handledResumeNonceRef.current = resumeRequest.nonce;
    if (session) {
      toast('Selesaikan atau batalkan sesi manual yang sedang aktif dulu.');
      return;
    }
    const clean = baseTitleOf(resumeRequest.title);
    setDraftTitle(clean);
    setDraftCategory(resumeRequest.category);
    setEpisodeTouched(false);
    toast.success(`Siap lanjutkan "${clean}"`);
  }, [resumeRequest, session]);

  const elapsedSec = useMemo(() => {
    if (!session) return 0;
    const end = session.paused ? session.pausedMs : Date.now();
    return Math.max(0, Math.floor((end - session.startedAt) / 1000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, tick]);

  const episodeAllowed = EPISODE_CATEGORIES.has(String(draftCategory));
  const unitLabel = CHAPTER_CATEGORIES.has(String(draftCategory))
    ? 'Chapter'
    : 'Episode';

  const autoEpisode = useMemo(() => {
    const base = draftTitle.trim().toLowerCase();
    if (!base) return 1;
    let max = 0;
    for (const log of logs) {
      const match = /\((?:episode|chapter|bab)\s*(\d+)\)/i.exec(log.title);
      if (!match) continue;
      if (baseTitleOf(log.title).toLowerCase() !== base) continue;
      max = Math.max(max, Number(match[1]));
    }
    return max + 1;
  }, [draftTitle, logs]);

  const titleSuggestions = useMemo(() => {
    const seen = new Map<string, ImmersionCategory>();
    for (const log of logs) {
      const base = baseTitleOf(log.title);
      if (!base) continue;
      if (!seen.has(base)) seen.set(base, log.category);
    }
    return Array.from(seen.entries())
      .slice(0, 40)
      .map(([title, category]) => ({ title, category }));
  }, [logs]);

  const handleTitleChange = (value: string) => {
    setDraftTitle(value);
    setEpisodeTouched(false);
    const match = titleSuggestions.find(
      (item) => item.title.toLowerCase() === value.trim().toLowerCase()
    );
    if (match) setDraftCategory(match.category);
  };

  const persistMinutes = useCallback(
    async (target: LiveSessionState, minutes: number, final: boolean) => {
      if (!target) return;
      const safe = Math.max(1, Math.min(1440, Math.round(minutes)));
      const chars = Math.max(0, Math.round(target.charactersRead || 0));
      const words =
        target.wordsRead && target.wordsRead > 0
          ? target.wordsRead
          : chars > 0
            ? Math.max(1, Math.round(chars / 2.7))
            : 0;
      const pages = Math.max(0, Math.round(target.pagesRead || 0));
      const appId =
        target.category === 'visual_novel'
          ? 'texthooker'
          : detectCurrentBrowserBadgeId();
      const notes = composeLogNotesWithMeta('Live session (timer otomatis)', {
        appId,
        wordsRead: words > 0 ? words : null,
        pagesRead: pages > 0 ? pages : null,
      });

      if (target.logId) {
        const updatePayload: Record<string, unknown> = {
          duration_minutes: safe,
          notes,
          tags: sanitizeLogTags(target.tags),
          ...(chars > 0 ? { characters_read: chars } : {}),
        };
        let { error } = await supabase
          .from('immersion_logs')
          .update(updatePayload)
          .eq('id', target.logId);
        if (error && error.message.toLowerCase().includes('characters_read')) {
          const retry = await supabase
            .from('immersion_logs')
            .update({ duration_minutes: safe, notes })
            .eq('id', target.logId);
          error = retry.error;
        }
        if (error) throw error;
      } else {
        const insertPayload: Record<string, unknown> = {
          user_id: userId,
          title: target.title,
          category: target.category,
          duration_minutes: safe,
          cards_mined: 0,
          notes,
          logged_date: target.loggedDate,
          tags: sanitizeLogTags(target.tags),
          ...(chars > 0 ? { characters_read: chars } : {}),
        };
        let { data, error } = await supabase
          .from('immersion_logs')
          .insert(insertPayload)
          .select()
          .single();
        if (error && error.message.toLowerCase().includes('characters_read')) {
          const { characters_read: _omit, ...fallback } = insertPayload;
          const retry = await supabase
            .from('immersion_logs')
            .insert(fallback)
            .select()
            .single();
          data = retry.data;
          error = retry.error;
        }
        if (error) throw error;
        if (data?.id) {
          setSession((prev) =>
            prev ? { ...prev, logId: String(data.id), savedMinutes: safe } : prev
          );
        }
      }

      if (final || !target.logId) onSaved();
      if (final && safe > 0) {
        void notifyDiscordSession({
          title: target.title,
          category: target.category,
          duration_minutes: safe,
          characters_read: chars > 0 ? chars : null,
          notes,
          logged_date: target.loggedDate,
        });
      }
    },
    [onSaved, userId]
  );

  // Auto-save setiap menit penuh supaya progres kelihatan real-time.
  useEffect(() => {
    if (!session || session.paused) return;
    const minutes = Math.floor(elapsedSec / 60);
    if (minutes < 1) return;
    if (minutes <= session.savedMinutes) return;
    if (savingRef.current) return;
    savingRef.current = true;
    void persistMinutes(session, minutes, false)
      .catch(() => {})
      .finally(() => {
        savingRef.current = false;
        setSession((prev) =>
          prev
            ? { ...prev, savedMinutes: Math.max(prev.savedMinutes, minutes) }
            : prev
        );
      });
  }, [elapsedSec, session, persistMinutes]);

  const startSession = () => {
    const title = draftTitle.trim();
    if (!title) {
      toast.error('Isi judul media dulu');
      return;
    }
    const episodeValue = episodeTouched
      ? Number(draftEpisode)
      : episodeAllowed
        ? autoEpisode
        : 0;
    const ep = Number.isFinite(episodeValue) ? Math.max(0, episodeValue) : 0;
    const finalTitle =
      episodeAllowed && ep > 0
        ? `${baseTitleOf(title)} (${unitLabel} ${ep})`
        : baseTitleOf(title);

    setSession({
      title: finalTitle,
      category: draftCategory,
      episode: ep,
      startedAt: Date.now(),
      logId: null,
      savedMinutes: 0,
      loggedDate: getLocalDateString(),
      paused: false,
      pausedMs: 0,
      charactersRead: 0,
      wordsRead: 0,
      pagesRead: 0,
      tags: sanitizeLogTags(draftTags),
    });
    toast.success('Sesi dimulai — menit dihitung otomatis');
  };

  const togglePause = () => {
    setSession((prev) => {
      if (!prev) return prev;
      if (prev.paused) {
        const pausedFor = Date.now() - prev.pausedMs;
        return {
          ...prev,
          paused: false,
          pausedMs: 0,
          startedAt: prev.startedAt + pausedFor,
        };
      }
      return { ...prev, paused: true, pausedMs: Date.now() };
    });
  };

  const updateSessionTags = (next: string[]) => {
    const clean = sanitizeLogTags(next);
    setSession((prev) => (prev ? { ...prev, tags: clean } : prev));
    const activeLogId = session?.logId;
    if (activeLogId) {
      void supabase
        .from('immersion_logs')
        .update({ tags: clean })
        .eq('id', activeLogId);
    }
  };

  const handleAddSnippet = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = snippetDraft.trim();
    if (!clean || !session) return;
    const st = countJapaneseReadingStats(clean);
    const addedChars =
      st.chars > 0 ? st.chars : (clean.match(/[^\s]/g) ?? []).length;
    const addedWords =
      st.words > 0 ? st.words : Math.max(1, Math.round(addedChars / 3));
    setSession((prev) =>
      prev
        ? {
            ...prev,
            charactersRead: (prev.charactersRead ?? 0) + addedChars,
            wordsRead: (prev.wordsRead ?? 0) + addedWords,
          }
        : prev
    );
    setSnippetDraft('');
    toast.success(`+${addedChars} kar • +${addedWords} kata`);
  };

  const finishSession = async () => {
    if (!session || busy) return;
    setBusy(true);
    const minutes = Math.max(1, Math.round(elapsedSec / 60));
    try {
      await persistMinutes(session, minutes, true);
      toast.success(`Sesi tersimpan: ${minutes} menit`);
    } catch {
      toast.error('Gagal menyimpan sesi');
    } finally {
      setSession(null);
      setDraftTitle('');
      setDraftEpisode('');
      setDraftTags([]);
      setEpisodeTouched(false);
      setSnippetDraft('');
      setBusy(false);
    }
  };

  const cancelSession = async () => {
    if (!session || busy) return;
    setBusy(true);
    try {
      if (session.logId) {
        await supabase.from('immersion_logs').delete().eq('id', session.logId);
        onSaved();
      }
    } catch {
      // ignore
    } finally {
      setSession(null);
      setSnippetDraft('');
      setBusy(false);
    }
  };

  // Auto-Detected Live Strip (prefer Extension live reading/video, fallback PC Companion)
  const companionActive =
    companionStatus?.ok && companionStatus.trackingEnabled
      ? companionStatus.activeSession
      : null;
  const hasExtensionActive = Boolean(extensionLive && extensionLive.active);
  const autoLiveSource = hasExtensionActive
    ? 'extension'
    : companionActive
      ? 'companion'
      : null;

  const autoStrip = useMemo(() => {
    if (autoLiveSource === 'extension' && extensionLive) {
      const staleSec = extensionLive.updatedAt
        ? Math.max(0, Math.floor((Date.now() - extensionLive.updatedAt) / 1000))
        : 0;
      const liveSec =
        (extensionLive.activeSeconds || 0) +
        (extensionLive.active ? Math.min(10, staleSec) : 0);
      return {
        source: 'extension' as const,
        badgeLabel:
          extensionLive.mode === 'reading'
            ? 'LIVE BACA MANGA / NOVEL'
            : extensionLive.playing
              ? 'LIVE NONTON VIDEO'
              : 'EXTENSI AKTIF',
        title: extensionLive.title,
        category: extensionLive.category || 'anime',
        processName: extensionLive.browser || 'chrome',
        siteLabel: extensionLive.site || extensionLive.browser || 'Browser',
        seconds: liveSec,
        chars: extensionLive.chars || 0,
        words: extensionLive.words || 0,
        pages: extensionLive.pages || 0,
      };
    }
    if (autoLiveSource === 'companion' && companionActive) {
      const elapsedSinceSeen = companionActive.lastSeenAt
        ? Math.max(
            0,
            Math.floor((Date.now() - Date.parse(companionActive.lastSeenAt)) / 1000)
          )
        : 0;
      return {
        source: 'companion' as const,
        badgeLabel: 'AUTO-TRACK PC AKTIF',
        title: companionActive.title,
        category: companionActive.category,
        processName: companionActive.browser || companionActive.process,
        siteLabel: companionActive.site || companionActive.process,
        seconds: (companionActive.activeSeconds || 0) + Math.min(5, elapsedSinceSeen),
        chars: companionActive.charactersRead || 0,
        words: companionActive.wordsRead || 0,
        pages: companionActive.pagesRead || 0,
      };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLiveSource, extensionLive, companionActive, tick]);

  const handleFlushAutoLive = async () => {
    if (!autoStrip || autoBusy) return;
    setAutoBusy(true);
    try {
      if (autoStrip.source === 'extension' && onFlushExtension) {
        await onFlushExtension();
      } else if (autoStrip.source === 'companion' && onFlushCompanion) {
        await onFlushCompanion();
      }
    } finally {
      setAutoBusy(false);
    }
  };

  if (session) {
    const minutes = Math.floor(elapsedSec / 60);
    const isReading = READING_CATEGORIES.has(String(session.category));
    const chars = session.charactersRead ?? 0;
    const words = session.wordsRead ?? 0;
    const pages = session.pagesRead ?? 0;
    const activeHours = Math.max(1 / 60, elapsedSec / 3600);
    const charsPerHour = chars > 0 ? Math.round(chars / activeHours) : 0;
    const previewXp = logXp({
      id: 'live',
      user_id: userId,
      title: session.title,
      category: session.category,
      duration_minutes: Math.max(1, Math.round(elapsedSec / 60)),
      cards_mined: 0,
      characters_read: chars,
      notes: null,
      logged_date: session.loggedDate,
      created_at: '',
    });

    return (
      <section
        className="py-5 border-b space-y-3.5"
        style={{ borderColor: 'var(--border-subtle, #333537)' }}
      >
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap db-muted tabular-nums">
              <span
                className="db-status-dot"
                data-tone={session.paused ? 'warn' : 'accent'}
              />
              <span style={{ color: 'var(--db-ink)', fontWeight: 600 }}>
                {session.paused ? 'Sesi dijeda' : 'Sesi sedang berjalan'}
              </span>
              <span>· {CATEGORY_META[session.category]?.label ?? session.category}</span>
              {session.episode > 0 && (
                <span>
                  · {CHAPTER_CATEGORIES.has(String(session.category))
                    ? 'Chapter'
                    : 'Episode'}{' '}
                  {session.episode}
                </span>
              )}
              <span>· +{previewXp} EXP</span>
            </div>
            <div
              className="text-sm font-semibold truncate"
              style={{ color: 'var(--db-ink)' }}
            >
              {session.title}
            </div>

            <div className="pt-0.5">
              <TagSelector
                compact
                selected={session.tags ?? []}
                onChange={updateSessionTags}
                userId={userId}
              />
            </div>
          </div>

          <div className="text-right">
            <div className="db-metric-lg tabular-nums">
              {formatClock(elapsedSec)}
            </div>
            <div className="db-muted tabular-nums">
              {minutes} menit tercatat
            </div>
          </div>
        </div>

        {isReading && (
          <div
            className="pt-3 space-y-2.5"
            style={{ borderTop: '1px solid var(--db-border)' }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs tabular-nums">
              <div className="flex items-center gap-2 flex-wrap db-muted">
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--db-ink)', fontWeight: 600 }}>
                  <Type className="w-3.5 h-3.5" style={{ color: 'var(--db-ink-muted)' }} />
                  {chars.toLocaleString('id-ID')} kar
                </span>
                <span>· ~{words.toLocaleString('id-ID')} kata</span>
                {charsPerHour > 0 && (
                  <span>· {charsPerHour.toLocaleString('id-ID')} kar/jam</span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="db-muted">Hal:</span>
                <button
                  type="button"
                  onClick={() =>
                    setSession((p) =>
                      p ? { ...p, pagesRead: Math.max(0, (p.pagesRead ?? 0) - 1) } : p
                    )
                  }
                  className="db-icon-btn w-6 h-6"
                  style={{ border: '1px solid var(--db-border)' }}
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span
                  className="text-xs font-semibold min-w-[2ch] text-center tabular-nums"
                  style={{ color: 'var(--db-ink)' }}
                >
                  {pages}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSession((p) =>
                      p ? { ...p, pagesRead: (p.pagesRead ?? 0) + 1 } : p
                    )
                  }
                  className="db-icon-btn w-6 h-6"
                  style={{ border: '1px solid var(--db-border)' }}
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>

            <form onSubmit={handleAddSnippet} className="flex gap-2">
              <input
                value={snippetDraft}
                onChange={(e) => setSnippetDraft(e.target.value)}
                placeholder="Tempel teks Jepang / balon manga untuk hitung karakter..."
                className="db-input flex-1 min-w-0 font-japanese"
              />
              <button type="submit" className="db-btn-secondary shrink-0">
                + Hitung
              </button>
            </form>
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap pt-1">
          <button type="button" onClick={togglePause} className="db-btn-secondary">
            {session.paused ? (
              <>
                <Play className="w-3.5 h-3.5" /> Lanjutkan
              </>
            ) : (
              <>
                <Pause className="w-3.5 h-3.5" /> Jeda
              </>
            )}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void finishSession()}
            className="db-btn-secondary"
          >
            <Square className="w-3.5 h-3.5" /> Selesai &amp; simpan
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void cancelSession()}
            className="db-btn-text px-2"
          >
            <Trash2 className="w-3.5 h-3.5" /> Batalkan
          </button>

          <span className="db-faint ml-auto">
            Disimpan otomatis tiap 1 menit
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      className="py-5 border-b space-y-4"
      style={{ borderColor: 'var(--border-subtle, #333537)' }}
    >
      {/* Live Auto-Detected Browser / PC Tracking Strip */}
      {autoStrip && (
        <div
          data-testid="live-autodetect-strip"
          className="p-3 rounded-[6px] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--db-surface-subtle)',
            border: '1px solid var(--db-border)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <AppIcon
              processName={autoStrip.processName}
              title={autoStrip.siteLabel || autoStrip.title}
              sizeClass="w-8 h-8"
              roundedClass="rounded-[6px]"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap db-muted">
                <span className="db-status-dot" />
                <span style={{ color: 'var(--db-ink)', fontWeight: 600 }}>
                  {autoStrip.badgeLabel}
                </span>
                <span>
                  · {CATEGORY_META[autoStrip.category as ImmersionCategory]?.shortLabel ??
                    autoStrip.category}
                </span>
                <span>· {autoStrip.siteLabel}</span>
              </div>
              <div
                className="text-sm font-semibold truncate mt-0.5"
                style={{ color: 'var(--db-ink)' }}
              >
                {autoStrip.title}
              </div>
              {(autoStrip.chars > 0 || autoStrip.words > 0 || autoStrip.pages > 0) && (
                <div className="db-muted tabular-nums mt-0.5">
                  {autoStrip.chars > 0 &&
                    `${autoStrip.chars.toLocaleString('id-ID')} kar`}
                  {autoStrip.chars > 0 && autoStrip.words > 0 && ' · '}
                  {autoStrip.words > 0 &&
                    `${autoStrip.words.toLocaleString('id-ID')} kata`}
                  {autoStrip.pages > 0 && ` · Hal ${autoStrip.pages}`}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            <span className="db-metric-md tabular-nums">
              {formatClock(autoStrip.seconds)}
            </span>
            <button
              type="button"
              disabled={autoBusy}
              onClick={() => void handleFlushAutoLive()}
              className="db-btn-secondary"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan ke log
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Timer className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--db-ink-muted)' }} />
          <h3 className="text-sm font-semibold" style={{ color: 'var(--db-ink)' }}>
            Live session
          </h3>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {onOpenTexthooker && (
            <button
              type="button"
              onClick={onOpenTexthooker}
              className="db-btn-text"
            >
              <BookOpen className="w-3.5 h-3.5" strokeWidth={1.5} />
              Texthooker / OCR
            </button>
          )}
          {!autoStrip && onOpenDevices && (
            <button
              type="button"
              onClick={onOpenDevices}
              className="db-btn-text"
            >
              Pasang ekstensi auto-track
            </button>
          )}
          {autoStrip && (
            <span className="db-muted">
              Menit, kata &amp; episode dihitung otomatis
            </span>
          )}
        </div>
      </div>

      <div className="flex items-start gap-3">
        <MediaCover
          title={draftTitle || 'Katalog'}
          category={draftCategory}
          className="w-12 h-16 rounded-[6px] shrink-0"
        />
        <div className="flex-1 min-w-0 space-y-2">
          <input
            list="philia-live-title-suggestions"
            value={draftTitle}
            onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="Judul media..."
            style={{
              backgroundColor: 'var(--bg-elevated, #282a2c)',
              borderColor: 'var(--border-subtle, #333537)',
              color: 'var(--text-primary, #e3e3e3)',
            }}
            className="db-input w-full text-ellipsis"
          />
          <datalist id="philia-live-title-suggestions">
            {titleSuggestions.map((item) => (
              <option key={item.title} value={item.title} />
            ))}
          </datalist>

          <div className="flex flex-wrap items-center gap-1">
            {ALL_LOG_CATEGORIES.map((cat) => {
              const meta = CATEGORY_META[cat];
              const active = draftCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-active={active ? 'true' : 'false'}
                  onClick={() => setDraftCategory(cat)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft, rgba(168, 199, 250, 0.14))',
                          color: 'var(--accent, #a8c7fa)',
                          borderColor: 'transparent',
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-secondary, #c4c7c5)',
                          borderColor: 'transparent',
                        }
                  }
                  className="px-2.5 py-1 rounded-md text-xs font-medium transition hover:bg-[var(--bg-elevated,#282a2c)] cursor-pointer"
                >
                  {meta?.shortLabel ?? cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="flex items-end gap-3 flex-wrap">
        <div>
          <label className="db-label block mb-1">{unitLabel}</label>
          <input
            type="number"
            min={0}
            max={9999}
            disabled={!episodeAllowed}
            value={
              episodeAllowed
                ? episodeTouched
                  ? draftEpisode
                  : String(autoEpisode)
                : ''
            }
            onChange={(e) => {
              setEpisodeTouched(true);
              setDraftEpisode(e.target.value);
            }}
            placeholder={unitLabel}
            title={`${unitLabel} otomatis dari riwayat`}
            style={{
              backgroundColor: 'var(--bg-elevated, #282a2c)',
              borderColor: 'var(--border-subtle, #333537)',
              color: 'var(--text-primary, #e3e3e3)',
            }}
            className="db-input w-24 tabular-nums disabled:opacity-50"
          />
        </div>

        {episodeAllowed && (
          <span className="db-faint pb-2">
            otomatis {autoEpisode} dari riwayat
          </span>
        )}

        <button
          type="button"
          onClick={startSession}
          className="db-btn-secondary ml-auto"
        >
          <Play className="w-3.5 h-3.5" /> Mulai timer
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="db-label">Tag sesi</div>
        <TagSelector
          compact
          selected={draftTags}
          onChange={setDraftTags}
          userId={userId}
        />
      </div>

      {episodeAllowed && draftTitle.trim() && (
        <p className="db-faint tabular-nums">
          {unitLabel} terdeteksi:{' '}
          <strong style={{ color: 'var(--db-ink)' }}>{autoEpisode}</strong>
        </p>
      )}
    </section>
  );
};
