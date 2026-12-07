import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link2, RefreshCw, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import {
  buildAniListLogs,
  fetchAniListAnime,
  type AniListEntry,
} from '../lib/anilistAutoSync';
import type { ImmersionLog } from '../types';

const USER_KEY = 'philia_anilist_user_v1';
const LAST_SYNC_KEY = 'philia_anilist_last_sync_v1';
const SYNC_INTERVAL_MS = 5 * 60 * 1000;

interface AniListSyncCardProps {
  logs: ImmersionLog[];
  userId: string;
  onSaved: () => void;
}

export const AniListSyncCard: React.FC<AniListSyncCardProps> = ({
  logs,
  userId,
  onSaved,
}) => {
  const [username, setUsername] = useState(() => {
    try {
      return window.localStorage.getItem(USER_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [entries, setEntries] = useState<AniListEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(LAST_SYNC_KEY);
    } catch {
      return null;
    }
  });
  const [createdCount, setCreatedCount] = useState(0);

  const logsRef = useRef(logs);
  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);

  const runSync = useCallback(
    async (name: string, silent = false) => {
      const trimmed = name.trim();
      if (!trimmed || !userId) return;
      setBusy(true);
      try {
        const result = await fetchAniListAnime(trimmed);
        if (!result.ok) {
          if (!silent) toast.error(result.error ?? 'AniList gagal dibaca');
          return;
        }
        setEntries(result.entries);

        const drafts = buildAniListLogs(
          result.entries,
          logsRef.current.map((log) => log.title)
        );

        let created = 0;
        for (const draft of drafts) {
          const { error } = await supabase.from('immersion_logs').insert({
            user_id: userId,
            title: draft.title,
            category: 'anime',
            duration_minutes: draft.duration_minutes,
            cards_mined: 0,
            notes: draft.notes,
            logged_date: draft.logged_date,
          });
          if (!error) created += 1;
        }

        setCreatedCount(created);
        const stamp = new Date().toISOString();
        setLastSync(stamp);
        try {
          window.localStorage.setItem(USER_KEY, trimmed);
          window.localStorage.setItem(LAST_SYNC_KEY, stamp);
        } catch {
          // ignore
        }

        if (created > 0) {
          onSaved();
          if (!silent) {
            toast.success(`${created} episode baru tercatat dari AniList`);
          }
        } else if (!silent) {
          toast.success('AniList tersinkron, belum ada episode baru');
        }
      } catch (error) {
        if (!silent) {
          toast.error(
            error instanceof Error ? error.message : 'Gagal sync AniList'
          );
        }
      } finally {
        setBusy(false);
      }
    },
    [onSaved, userId]
  );

  // Auto sync saat username sudah tersimpan.
  useEffect(() => {
    if (!username || !userId) return;
    const lastIso = (() => {
      try {
        return window.localStorage.getItem(LAST_SYNC_KEY) ?? '';
      } catch {
        return '';
      }
    })();
    const lastMs = lastIso ? new Date(lastIso).getTime() : 0;
    if (!Number.isFinite(lastMs) || Date.now() - lastMs > SYNC_INTERVAL_MS) {
      void runSync(username, true);
    }
    const timer = window.setInterval(() => {
      void runSync(username, true);
    }, SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [username, userId]);

  const connected = Boolean(username);

  return (
    <div className="card-pro p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-sky-600" />
          <h3 className="font-extrabold text-slate-900 text-sm">
            Auto-Log AniList
          </h3>
          {connected && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
              @{username}
            </span>
          )}
        </div>
        <span className="text-[11px] text-slate-500">
          Episode yang kamu tandai di AniList otomatis jadi log
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username AniList (mis. ibrauhuy)"
          className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-sky-500 focus:bg-white"
        />
        <button
          type="button"
          disabled={busy || !username.trim()}
          onClick={() => void runSync(username)}
          className="px-3.5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
        >
          {busy ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
          {connected ? 'Sync Sekarang' : 'Hubungkan'}
        </button>
      </div>

      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          {entries.length > 0
            ? `${entries.length} anime terbaca`
            : 'Belum ada data'}
        </span>
        {createdCount > 0 && (
          <span className="text-emerald-600 font-semibold">
            +{createdCount} log episode
          </span>
        )}
        {lastSync && (
          <span className="font-mono">
            sync terakhir{' '}
            {new Date(lastSync).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        )}
        <span>auto tiap 5 menit</span>
      </div>
    </div>
  );
};
