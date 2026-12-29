import React, { useMemo, useState } from 'react';
import { CheckCircle2, Loader2, Sparkles, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { claimXpForLogs } from '../lib/xpClaims';
import { logXp } from '../utils/xp';
import type { ImmersionLog } from '../types';

interface ExpClaimModalProps {
  open: boolean;
  onClose: () => void;
  userId?: string;
  logs: ImmersionLog[];
  onClaimed: (total: number) => void;
}

export const ExpClaimModal: React.FC<ExpClaimModalProps> = ({
  open,
  onClose,
  userId,
  logs,
  onClaimed,
}) => {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [claiming, setClaiming] = useState(false);
  const [burst, setBurst] = useState<number | null>(null);

  const totalSelectedXp = useMemo(
    () =>
      logs
        .filter((log) => selected.has(log.id))
        .reduce((sum, log) => sum + logXp(log), 0),
    [logs, selected]
  );

  if (!open) return null;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleClaim = async () => {
    if (!userId || selected.size === 0) return;
    const chosen = logs.filter((log) => selected.has(log.id));
    setClaiming(true);
    try {
      const total = await claimXpForLogs(userId, chosen);
      setBurst(total);
      window.setTimeout(() => {
        onClaimed(total);
        setBurst(null);
        setSelected(new Set());
        setClaiming(false);
        onClose();
      }, 1500);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal klaim EXP.');
      setClaiming(false);
    }
  };

  return (
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[260] flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[4px]"
        onClick={claiming ? undefined : onClose}
      />

      {burst !== null ? (
        <div className="relative z-10 flex flex-col items-center justify-center gap-3 animate-scale-in">
          <span className="absolute w-40 h-40 rounded-full bg-amber-400/30 animate-ping" />
          <span className="absolute w-24 h-24 rounded-full bg-rose-500/30 animate-ping" />
          <Sparkles className="w-10 h-10 text-amber-300 animate-bounce" />
          <div className="text-4xl font-black text-white drop-shadow-lg">
            +{burst.toLocaleString('id-ID')} EXP
          </div>
          <div className="text-xs font-bold text-amber-200">EXP diklaim!</div>
        </div>
      ) : (
        <div
          className="relative w-full max-w-lg max-h-[85vh] rounded-2xl border overflow-hidden flex flex-col animate-scale-in shadow-2xl"
          style={{
            backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
          }}
        >
          <div
            className="flex items-center justify-between p-4 border-b"
            style={{ borderColor: 'var(--border-subtle, var(--db-border, #333537))' }}
          >
            <div>
              <h2
                className="text-sm font-semibold"
                style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
              >
                Klaim EXP
              </h2>
              <p
                className="text-xs"
                style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
              >
                EXP diambil dari sesi immersion yang belum diklaim.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer"
              style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="p-3 flex items-center justify-between gap-2 border-b"
            style={{ borderColor: 'var(--border-subtle, var(--db-border, #333537))' }}
          >
            <button
              type="button"
              onClick={() =>
                setSelected(
                  selected.size === logs.length
                    ? new Set()
                    : new Set(logs.map((l) => l.id))
                )
              }
              className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
            >
              {selected.size === logs.length ? 'Kosongkan' : 'Pilih semua'}
            </button>
            <span className="text-[11px] font-mono text-slate-500">
              {selected.size} sesi • {totalSelectedXp.toLocaleString('id-ID')} EXP
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {logs.map((log) => {
              const checked = selected.has(log.id);
              return (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => toggle(log.id)}
                  className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-2.5 transition cursor-pointer ${
                    checked
                      ? 'bg-rose-50/70 border-rose-300'
                      : 'bg-white border-slate-200 hover:border-rose-200'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <CheckCircle2 className="w-3 h-3" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-bold text-slate-800 truncate">
                      {log.title}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {log.logged_date} • {log.duration_minutes} mnt
                      {log.cards_mined ? ` • ${log.cards_mined} kartu` : ''}
                    </span>
                  </span>
                  <span className="text-xs font-mono font-extrabold text-amber-600 shrink-0">
                    +{logXp(log)} EXP
                  </span>
                </button>
              );
            })}
            {logs.length === 0 && (
              <p className="p-6 text-center text-xs text-slate-500">
                Semua sesi sudah diklaim.
              </p>
            )}
          </div>

          <div className="p-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={claiming}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer disabled:opacity-50"
            >
              Nanti
            </button>
            <button
              type="button"
              disabled={claiming || selected.size === 0}
              onClick={() => void handleClaim()}
              className="btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {claiming ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Klaim {totalSelectedXp.toLocaleString('id-ID')} EXP
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
