import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Square, Timer, Trash2, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { getLocalDateString } from '../utils/stats';
import {
  ALL_LOG_CATEGORIES,
  CATEGORY_META,
  type ImmersionCategory,
  type ImmersionLog,
} from '../types';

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
}

interface LiveSessionCardProps {
  logs: ImmersionLog[];
  userId: string;
  onSaved: () => void;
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
}) => {
  const [session, setSession] = useState<LiveSessionState | null>(() => readStored());
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);

  // Form state (dipakai saat belum ada sesi berjalan)
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] =
    useState<ImmersionCategory>('anime');
  const [draftEpisode, setDraftEpisode] = useState('');
  const [episodeTouched, setEpisodeTouched] = useState(false);

  const savingRef = useRef(false);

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

  // Episode berikutnya otomatis dari riwayat log dengan judul sama.
  const autoEpisode = useMemo(() => {
    const base = draftTitle.trim().toLowerCase();
    if (!base) return 1;
    let max = 0;
    for (const log of logs) {
      const match = /\((?:episode|chapter)\s*(\d+)\)/i.exec(log.title);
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
      const notes = target.logId
        ? undefined
        : 'Live session (timer otomatis)';

      if (target.logId) {
        const { error } = await supabase
          .from('immersion_logs')
          .update({ duration_minutes: safe })
          .eq('id', target.logId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('immersion_logs')
          .insert({
            user_id: userId,
            title: target.title,
            category: target.category,
            duration_minutes: safe,
            cards_mined: 0,
            notes,
            logged_date: target.loggedDate,
          })
          .select()
          .single();
        if (error) throw error;
        if (data?.id) {
          setSession((prev) =>
            prev ? { ...prev, logId: String(data.id), savedMinutes: safe } : prev
          );
        }
      }

      if (final || !target.logId) onSaved();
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
          prev ? { ...prev, savedMinutes: Math.max(prev.savedMinutes, minutes) } : prev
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
      setEpisodeTouched(false);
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
      setBusy(false);
    }
  };

  if (session) {
    const minutes = Math.floor(elapsedSec / 60);
    return (
      <div className="card-pro p-5 space-y-3 border-rose-200/90">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  session.paused ? 'bg-amber-500' : 'bg-rose-500 animate-pulse'
                }`}
              />
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                {session.paused ? 'Sesi Dijeda' : 'Sesi Sedang Berjalan'}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                {CATEGORY_META[session.category]?.label ?? session.category}
              </span>
              {session.episode > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {unitLabel} {session.episode}
                </span>
              )}
            </div>
            <div className="text-sm font-bold text-slate-900 mt-1 truncate">
              {session.title}
            </div>
          </div>

          <div className="text-right">
            <div
              className={`text-3xl sm:text-4xl font-mono font-extrabold tabular-nums tracking-tight ${
                session.paused ? 'text-amber-600' : 'text-rose-600'
              }`}
            >
              {formatClock(elapsedSec)}
            </div>
            <div className="text-[11px] text-slate-500 font-mono">
              {minutes} menit tercatat otomatis
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={togglePause}
            className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-amber-300 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
          >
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
            className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Square className="w-3.5 h-3.5" /> Selesai &amp; Simpan
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void cancelSession()}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-red-600 text-xs font-bold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Batalkan
          </button>

          <span className="text-[11px] text-slate-500 ml-auto">
            Disimpan ke log setiap 1 menit
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="card-pro p-5 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Timer className="w-4 h-4 text-rose-600" />
          <h3 className="font-extrabold text-slate-900 text-sm">
            Mulai Sesi (timer otomatis)
          </h3>
        </div>
        <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
          <Zap className="w-3 h-3 text-amber-500" />
          Menit &amp; episode dihitung otomatis
        </span>
      </div>

      <div className="grid sm:grid-cols-12 gap-2">
        <div className="sm:col-span-5">
          <input
            list="philia-live-title-suggestions"
            value={draftTitle}
            onChange={(e) => handleTitleChange(e.target.value)}
            placeholder="Judul anime / novel / manga…"
            className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
          />
          <datalist id="philia-live-title-suggestions">
            {titleSuggestions.map((item) => (
              <option key={item.title} value={item.title} />
            ))}
          </datalist>
        </div>

        <div className="sm:col-span-3">
          <select
            value={draftCategory}
            onChange={(e) =>
              setDraftCategory(e.target.value as ImmersionCategory)
            }
            className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
          >
            {ALL_LOG_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_META[cat]?.label ?? cat}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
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
            className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white disabled:opacity-50"
          />
        </div>

        <div className="sm:col-span-2">
          <button
            type="button"
            onClick={startSession}
            className="btn-crimson w-full px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-white" /> Mulai
          </button>
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        Tekan <strong>Mulai</strong> saat kamu mulai menonton/membaca. Timer
        berjalan real-time dan otomatis menyimpan menit ke log tiap 1 menit.
        {episodeAllowed && draftTitle.trim() && (
          <>
            {' '}
            {unitLabel} terdeteksi: <strong>{autoEpisode}</strong>
          </>
        )}
      </p>
    </div>
  );
};
