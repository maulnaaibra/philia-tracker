import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ExternalLink,
  Flame,
  Layers,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import { UserAvatar } from './UserAvatar';
import {
  fetchAstraLeaderboard,
  type AstraApiLevel,
  type AstraApiResponse,
  type AstraBoard,
} from '../lib/astraApi';

const BOARDS: Array<{ id: AstraBoard; label: string; icon: React.ReactNode }> = [
  { id: 'jlpt', label: 'Ujian JLPT', icon: <Trophy className="w-3.5 h-3.5" /> },
  { id: 'week', label: 'Minggu Ini', icon: <Flame className="w-3.5 h-3.5" /> },
  { id: 'cards', label: 'Kartu Latihan', icon: <Layers className="w-3.5 h-3.5" /> },
];

const LEVELS: AstraApiLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

interface AstraLiveLeaderboardProps {
  defaultBoard?: AstraBoard;
}

export const AstraLiveLeaderboard: React.FC<AstraLiveLeaderboardProps> = ({
  defaultBoard = 'jlpt',
}) => {
  const [board, setBoard] = useState<AstraBoard>(defaultBoard);
  const [level, setLevel] = useState<AstraApiLevel | ''>('');
  const [data, setData] = useState<AstraApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAstraLeaderboard({
        board,
        level: board === 'jlpt' ? level : '',
        limit: 50,
        lang: 'id',
      });
      setData(res);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat leaderboard astraJLPT.'
      );
    } finally {
      setLoading(false);
    }
  }, [board, level]);

  useEffect(() => {
    void load();
  }, [load, reloadTick]);

  const generatedLabel = useMemo(() => {
    if (!data?.generated_at) return '';
    return new Date(data.generated_at).toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }, [data?.generated_at]);

  return (
    <div className="card-pro p-5 space-y-4">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-[#5865F2]/15 border border-[#5865F2]/30 text-[#4752C4] flex items-center justify-center">
            <Trophy className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              astraJLPT • Philia Space
            </h3>
            <p className="text-xs text-slate-500">
              {data?.note || 'Leaderboard live dari astraJLPT.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {data?.url && (
            <a
              href={data.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka astra
            </a>
          )}
          <button
            type="button"
            onClick={() => setReloadTick((v) => v + 1)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
          {BOARDS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setBoard(item.id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                board === item.id
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>

        {board === 'jlpt' && (
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setLevel('')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                level === ''
                  ? 'bg-[var(--bg-surface,#1e1f20)] text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
              }`}
            >
              Semua
            </button>
            {LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevel(lvl)}
                className={`px-2 py-1 rounded-lg text-[11px] font-mono font-bold border transition cursor-pointer ${
                  level === lvl
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        )}

        <span className="ml-auto text-[11px] font-mono text-slate-500 inline-flex items-center gap-1">
          <CalendarDays className="w-3 h-3" />
          {data ? `${data.total} peserta` : '—'}
          {generatedLabel ? ` • ${generatedLabel}` : ''}
        </span>
      </div>

      {loading && !data ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-100/80 animate-pulse" />
          ))}
        </div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      ) : !data || data.rows.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
          Belum ada peserta di papan ini.
        </div>
      ) : (
        <div className="space-y-2">
          {data.rows.map((row, idx) => (
            <div
              key={`${row.rank}-${row.name}-${idx}`}
              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3"
            >
              <span
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                  row.rank === 1
                    ? 'bg-amber-400 text-slate-950'
                    : row.rank === 2
                      ? 'bg-slate-300 text-slate-900'
                      : row.rank === 3
                        ? 'bg-orange-400 text-white'
                        : 'bg-white text-slate-500 border border-slate-200'
                }`}
              >
                {row.rank}
              </span>
              <UserAvatar
                name={row.name}
                avatarUrl={row.avatar || undefined}
                profileHandle={row.name}
                sizeClass="w-9 h-9"
                textSizeClass="text-xs"
                ringClass=""
                roundedClass="rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {row.name}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {row.display.detail}
                </div>
              </div>
              <div className="text-sm font-extrabold font-mono text-slate-900 shrink-0">
                {row.display.value}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="text-[10px] text-slate-400 text-right">
        Data dari{' '}
        <a
          href={data?.url || 'https://astra.philiaspace.my.id/leaderboard'}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-rose-600"
        >
          astraJLPT
        </a>
        . Diperbarui otomatis (cache 60 detik).
      </div>
    </div>
  );
};
