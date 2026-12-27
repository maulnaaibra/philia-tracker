import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link2, RefreshCw } from 'lucide-react';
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
    <section className="db-section space-y-3">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <div className="flex items-baseline gap-2 flex-wrap">
          <h3 className="db-section-title">Auto-Log AniList</h3>
          {connected && (
            <span className="db-muted">· @{username}</span>
          )}
        </div>
        <span className="db-muted">
          Episode yang ditandai di AniList otomatis tercatat
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username AniList (mis. ibrauhuy)"
          className="db-input flex-1 min-w-0"
        />
        <button
          type="button"
          disabled={busy || !username.trim()}
          onClick={() => void runSync(username)}
          className="db-btn-secondary shrink-0"
        >
          {busy ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Link2 className="w-3.5 h-3.5" />
          )}
          <span>{connected ? 'Sync sekarang' : 'Hubungkan'}</span>
        </button>
      </div>

      <div className="db-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>
          {entries.length > 0
            ? `${entries.length} anime terbaca`
            : 'Belum ada data'}
        </span>
        {createdCount > 0 && (
          <>
            <span>·</span>
            <span className="db-delta-pos">+{createdCount} log episode</span>
          </>
        )}
        {lastSync && (
          <>
            <span>·</span>
            <span>
              Sync terakhir{' '}
              {new Date(lastSync).toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </>
        )}
        <span>· auto tiap 5 menit</span>
      </div>
    </section>
  );
};
