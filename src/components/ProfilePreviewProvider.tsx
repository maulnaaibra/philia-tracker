import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Flame, Loader2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchAvatarFrames } from '../lib/avatarFramesData';
import {
  ProfilePreviewContext,
  type ProfilePreviewTarget,
} from '../lib/profilePreview';
import { UserAvatar } from './UserAvatar';

export type { ProfilePreviewTarget };

interface ShowcaseRow {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  bio: string | null;
  jlpt_level: string | null;
  jlpt_target: string | null;
  total_minutes: number | null;
  total_cards: number | null;
  total_sessions: number | null;
  active_dates: string[] | null;
  avatar_frame?: string | null;
}

function computeStreak(dates: string[] | null): number {
  if (!dates || dates.length === 0) return 0;
  const set = new Set(
    dates.map((value) => String(value).slice(0, 10)).filter(Boolean)
  );
  const dayKey = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    return d.toISOString().slice(0, 10);
  };
  let streak = 0;
  let offset = set.has(dayKey(0)) ? 0 : set.has(dayKey(1)) ? 1 : -1;
  if (offset < 0) return 0;
  while (set.has(dayKey(offset))) {
    streak += 1;
    offset += 1;
  }
  return streak;
}

const ProfilePreviewModal: React.FC<{
  target: ProfilePreviewTarget | null;
  onClose: () => void;
}> = ({ target, onClose }) => {
  const navigate = useNavigate();
  const [row, setRow] = useState<ShowcaseRow | null>(null);
  const [loading, setLoading] = useState(false);
  const handle = target?.handle?.trim() ?? '';

  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  useEffect(() => {
    if (!target) {
      setRow(null);
      return;
    }
    if (!handle) {
      setRow(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    void supabase
      .rpc('get_public_profile_showcase', { p_handle: handle })
      .then(({ data }) => {
        if (!active) return;
        const first = Array.isArray(data) ? data[0] : data;
        const rowValue = (first as ShowcaseRow | null) ?? null;
        setRow(rowValue);
        setLoading(false);
        if (rowValue?.id) {
          void fetchAvatarFrames([rowValue.id]).then((frames) => {
            if (!active) return;
            const frame = frames[rowValue.id];
            if (frame) setRow({ ...rowValue, avatar_frame: frame });
          });
        }
      });
    return () => {
      active = false;
    };
  }, [target, handle]);

  if (!target) return null;

  const name = row?.full_name?.trim() || target.name;
  const username = row?.username?.trim() || handle.replace(/^@/, '');
  const avatarUrl = row?.avatar_url || target.avatarUrl || null;
  const hours = Math.round(((row?.total_minutes ?? 0) / 60) * 10) / 10;
  const streak = computeStreak(row?.active_dates ?? null);
  const canOpenProfile = Boolean(username);

  return createPortal(
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[260] bg-black/70 backdrop-blur-[4px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-2xl border shadow-2xl overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
          borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative h-20 bg-gradient-to-r from-rose-500 via-rose-600 to-[var(--bg-surface,#1e1f20)]">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-2 right-2 p-1.5 rounded-lg bg-[var(--bg-page,#131314)]/40 text-white hover:bg-[var(--bg-page,#131314)]/70 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-4 -mt-8">
          <UserAvatar
            name={name}
            avatarUrl={avatarUrl}
            frame={row?.avatar_frame ?? target.frame}
            sizeClass="w-16 h-16"
            textSizeClass="text-lg"
          />
          <div className="mt-2 min-w-0">
            <p className="text-base font-extrabold text-slate-900 truncate">
              {name}
            </p>
            {username && (
              <p className="text-[11px] font-mono text-slate-400 truncate">
                @{username}
              </p>
            )}
            {row?.jlpt_level && (
              <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700">
                JLPT {row.jlpt_level}
                {row.jlpt_target && row.jlpt_target !== row.jlpt_level
                  ? ` â†’ ${row.jlpt_target}`
                  : ''}
              </span>
            )}
          </div>

          {loading ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Memuat profil…
            </div>
          ) : (
            <>
              {row?.bio && (
                <p className="mt-2 text-xs text-slate-600 line-clamp-3 whitespace-pre-wrap">
                  {row.bio}
                </p>
              )}
              <div className="mt-3 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-2 py-1.5 text-center">
                  <p className="text-sm font-extrabold text-slate-900">
                    {hours}j
                  </p>
                  <p className="text-[9px] font-bold text-slate-500 uppercase">
                    Immersion
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-2 py-1.5 text-center">
                  <p className="text-sm font-extrabold text-slate-900">
                    {row?.total_sessions ?? 0}
                  </p>
                  <p className="text-[9px] font-bold text-slate-500 uppercase">
                    Sesi
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 px-2 py-1.5 text-center">
                  <p className="text-sm font-extrabold text-slate-900 inline-flex items-center gap-1">
                    {streak}
                    <Flame className="w-3 h-3 text-rose-500" />
                  </p>
                  <p className="text-[9px] font-bold text-slate-500 uppercase">
                    Streak
                  </p>
                </div>
              </div>
            </>
          )}

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              disabled={!canOpenProfile}
              onClick={() => {
                if (!canOpenProfile) return;
                onClose();
                navigate(`/u/${encodeURIComponent(username)}`);
              }}
              className="flex-1 btn-crimson px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Buka Profil
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-600 hover:border-slate-300 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export const ProfilePreviewProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [target, setTarget] = useState<ProfilePreviewTarget | null>(null);
  const openProfile = useCallback((next: ProfilePreviewTarget) => {
    if (!next.handle && !next.name) return;
    setTarget(next);
  }, []);
  const value = useMemo(() => ({ openProfile }), [openProfile]);

  return (
    <ProfilePreviewContext.Provider value={value}>
      {children}
      <ProfilePreviewModal target={target} onClose={() => setTarget(null)} />
    </ProfilePreviewContext.Provider>
  );
};
