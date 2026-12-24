import React, { useMemo, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import type { AchievementItem, AchievementRarity, ImmersionLog } from '../types';
import { computeAchievements } from '../utils/stats';

interface AchievementsSectionProps {
  logs: ImmersionLog[];
}

interface RarityTheme {
  label: string;
  ring: string;
  plate: string;
  badgeText: string;
  badgeBg: string;
  barColor: string;
  glow: string;
}

const RARITY_THEMES: Record<AchievementRarity, RarityTheme> = {
  common: {
    label: 'Dasar',
    ring: '#94a3b8',
    plate: 'from-slate-200/80 to-slate-100/50 dark:from-slate-700/60 dark:to-slate-800/40',
    badgeText: 'text-slate-600 dark:text-slate-300',
    badgeBg: 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700',
    barColor: '#64748b',
    glow: 'rgba(148, 163, 184, 0.16)',
  },
  uncommon: {
    label: 'Rutin',
    ring: '#10b981',
    plate: 'from-emerald-100/90 to-teal-50/50 dark:from-emerald-900/45 dark:to-teal-950/30',
    badgeText: 'text-emerald-700 dark:text-emerald-300',
    badgeBg: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70',
    barColor: '#10b981',
    glow: 'rgba(16, 185, 129, 0.20)',
  },
  rare: {
    label: 'Lanjutan',
    ring: '#0ea5e9',
    plate: 'from-sky-100/90 to-blue-50/50 dark:from-sky-900/45 dark:to-blue-950/30',
    badgeText: 'text-sky-700 dark:text-sky-300',
    badgeBg: 'bg-sky-50 dark:bg-sky-950/60 border-sky-200 dark:border-sky-800/70',
    barColor: '#0ea5e9',
    glow: 'rgba(14, 165, 233, 0.22)',
  },
  epic: {
    label: 'Mahir',
    ring: '#f43f5e',
    plate: 'from-rose-100/90 to-pink-50/50 dark:from-rose-900/45 dark:to-pink-950/30',
    badgeText: 'text-rose-700 dark:text-rose-300',
    badgeBg: 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800/70',
    barColor: '#f43f5e',
    glow: 'rgba(244, 63, 94, 0.22)',
  },
  legendary: {
    label: 'Master',
    ring: '#f59e0b',
    plate: 'from-amber-100/95 to-yellow-50/60 dark:from-amber-900/50 dark:to-yellow-950/30',
    badgeText: 'text-amber-800 dark:text-amber-300',
    badgeBg: 'bg-amber-50 dark:bg-amber-950/60 border-amber-300/80 dark:border-amber-700/70',
    barColor: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.28)',
  },
};

/**
 * Illustrated flat-vector achievement medallions (no external CDN needed,
 * crisp at any DPR, works offline & behind strict adblockers).
 */
function FlatMedalIllustration({
  icon,
  className = 'w-11 h-11',
}: {
  icon: AchievementItem['icon'];
  className?: string;
}) {
  switch (icon) {
    case 'flame':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path
            d="M33 6c2 10 14 14 14 29 0 11-7 21-15 21S17 47 17 35c0-7 4-13 8-17 0 5 2 8 5 9-1-8 1-16 3-21Z"
            fill="#f97316"
          />
          <path
            d="M33 22c4 6 9 10 9 19 0 7-4 13-10 13s-9-6-9-13c0-5 3-9 6-12 0 3 1 5 3 6-1-5 0-9 1-13Z"
            fill="#fbbf24"
          />
          <ellipse cx="32" cy="45" rx="5.5" ry="7" fill="#fef3c7" />
        </svg>
      );
    case 'book':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect x="8" y="14" width="48" height="38" rx="6" fill="#0d9488" />
          <path d="M12 18h18a4 4 0 0 1 4 4v26H12V18Z" fill="#fefce8" />
          <path d="M52 18H34a4 4 0 0 0-4 4v26h22V18Z" fill="#fef9c3" />
          <path d="M32 22v26" stroke="#cbd5e1" strokeWidth="1.5" />
          <path d="M17 26h10M17 32h10M17 38h7" stroke="#64748b" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M37 26h10M37 32h10M37 38h7" stroke="#64748b" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M41 10h8v14l-4-3-4 3V10Z" fill="#f43f5e" />
        </svg>
      );
    case 'headphones':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path
            d="M14 34v-4c0-9.9 8.1-18 18-18s18 8.1 18 18v4"
            fill="none"
            stroke="#6366f1"
            strokeWidth="6.5"
            strokeLinecap="round"
          />
          <rect x="10" y="31" width="12" height="21" rx="6" fill="#4f46e5" />
          <rect x="42" y="31" width="12" height="21" rx="6" fill="#4f46e5" />
          <rect x="13" y="34" width="6" height="15" rx="3" fill="#a5b4fc" />
          <rect x="45" y="34" width="6" height="15" rx="3" fill="#a5b4fc" />
          <circle cx="32" cy="40" r="6" fill="#fb7185" />
          <path d="M30 37v6l5-3-5-3Z" fill="#fff" />
        </svg>
      );
    case 'sparkles':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="32" cy="32" r="22" fill="#f59e0b" />
          <circle cx="32" cy="32" r="17" fill="#fbbf24" />
          <path
            d="M32 14l4.5 11.2L48 29l-11.5 3.8L32 44l-4.5-11.2L16 29l11.5-3.8L32 14Z"
            fill="#fffbeb"
          />
          <circle cx="48" cy="14" r="4" fill="#38bdf8" />
          <circle cx="15" cy="47" r="3" fill="#38bdf8" />
        </svg>
      );
    case 'trophy':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path
            d="M18 16H11c0 10 4 16 11 16M46 16h7c0 10-4 16-11 16"
            fill="none"
            stroke="#d97706"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          <path d="M18 12h28v17c0 8.5-6.2 14-14 14s-14-5.5-14-14V12Z" fill="#f59e0b" />
          <path d="M22 15h8v15c0 4 2 8 4 10-7-1-12-6-12-13V15Z" fill="#fde68a" opacity="0.55" />
          <rect x="28" y="42" width="8" height="8" rx="2" fill="#d97706" />
          <rect x="20" y="49" width="24" height="7" rx="3" fill="#b45309" />
          <path d="M32 18l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7L32 18Z" fill="#fffbeb" />
        </svg>
      );
    case 'zap':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <circle cx="32" cy="32" r="23" fill="#0ea5e9" />
          <circle cx="32" cy="32" r="18" fill="#38bdf8" opacity="0.45" />
          <path
            d="M36 9L17 35h13l-2 20 19-26H34l2-20Z"
            fill="#fde047"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'layers':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <path d="M32 34L10 44l22 10 22-10-22-10Z" fill="#0284c7" />
          <path d="M32 24L10 34l22 10 22-10-22-10Z" fill="#14b8a6" />
          <path d="M32 13L10 23l22 10 22-10-22-10Z" fill="#34d399" />
          <path d="M32 17l13 6-13 6-13-6 13-6Z" fill="#d1fae5" opacity="0.7" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <rect x="26" y="6" width="12" height="5" rx="2.5" fill="#64748b" />
          <circle cx="32" cy="34" r="22" fill="#3b82f6" />
          <circle cx="32" cy="34" r="17" fill="#f8fafc" />
          <path d="M32 22v12l8 5" fill="none" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="32" cy="34" r="3" fill="#f43f5e" />
        </svg>
      );
  }
}

export const AchievementsSection: React.FC<AchievementsSectionProps> = ({
  logs,
}) => {
  const [rarityFilter, setRarityFilter] = useState<'all' | AchievementRarity>(
    'all'
  );

  const achievements = useMemo(() => computeAchievements(logs), [logs]);

  const earnedCount = achievements.filter((a) => a.unlocked).length;
  const remainingCount = achievements.length - earnedCount;
  const completionPct = Math.round(
    (earnedCount / Math.max(1, achievements.length)) * 100
  );

  const tierStats = useMemo(() => {
    const order: AchievementRarity[] = [
      'common',
      'uncommon',
      'rare',
      'epic',
      'legendary',
    ];
    return order.map((tier) => {
      const items = achievements.filter((a) => a.rarity === tier);
      return {
        tier,
        label: RARITY_THEMES[tier].label,
        earned: items.filter((a) => a.unlocked).length,
        total: items.length,
      };
    });
  }, [achievements]);

  const visible =
    rarityFilter === 'all'
      ? achievements
      : achievements.filter((a) => a.rarity === rarityFilter);

  // Circular completion ring geometry
  const ringR = 34;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc - (completionPct / 100) * ringCirc;

  return (
    <div className="space-y-5">
      {/* Showcase Header */}
      <div className="card-pro rounded-2xl p-5 flex flex-col md:flex-row md:items-center gap-5">
        <div className="flex items-center gap-4">
          <div className="relative w-20 h-20 shrink-0">
            <svg viewBox="0 0 80 80" className="w-20 h-20 -rotate-90">
              <circle
                cx="40"
                cy="40"
                r={ringR}
                fill="none"
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeWidth="7"
              />
              <circle
                cx="40"
                cy="40"
                r={ringR}
                fill="none"
                stroke="var(--app-accent-primary, #10b981)"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
                className="transition-all duration-700"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <FlatMedalIllustration icon="trophy" className="w-10 h-10" />
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Lemari Pencapaian
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-3xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums">
                {earnedCount}
              </span>
              <span className="text-sm font-semibold text-slate-400 font-mono">
                / {achievements.length} terbuka
              </span>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              <span
                style={{ color: 'var(--app-accent-primary, #10b981)' }}
                className="font-bold"
              >
                {completionPct}% selesai
              </span>
              {' · '}
              {remainingCount} lagi menanti
            </div>
          </div>
        </div>

        {/* Tier mini-breakdown */}
        <div className="md:ml-auto grid grid-cols-5 gap-2">
          {tierStats.map((st) => {
            const theme = RARITY_THEMES[st.tier];
            return (
              <button
                key={st.tier}
                type="button"
                onClick={() =>
                  setRarityFilter(rarityFilter === st.tier ? 'all' : st.tier)
                }
                className={`rounded-xl border px-2.5 py-2 text-center transition cursor-pointer ${
                  rarityFilter === st.tier
                    ? 'border-[var(--app-accent-primary,#0ea5e9)] bg-[var(--app-accent-soft,rgba(14,165,233,0.12))]'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className={`text-[10px] font-bold ${theme.badgeText}`}>
                  {st.label}
                </div>
                <div className="text-xs font-extrabold font-mono text-slate-800 dark:text-slate-100 mt-0.5 tabular-nums">
                  {st.earned}/{st.total}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {(
          [
            { id: 'all', label: 'Semua', count: achievements.length },
            ...tierStats.map((t) => ({
              id: t.tier,
              label: t.label,
              count: t.total,
            })),
          ] as const
        ).map((item) => {
          const active = rarityFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setRarityFilter(item.id)}
              style={
                active
                  ? {
                      backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                      borderColor: 'var(--app-accent-primary, #38bdf8)',
                      color: 'var(--app-accent-contrast, #06131f)',
                    }
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                active
                  ? 'shadow-sm'
                  : 'bg-white dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span>{item.label}</span>
              <span
                className={`text-[10px] font-mono ${
                  active ? 'opacity-80' : 'text-slate-400'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Open Trophy Showcase Grid (no boxy cards — real sculpted medallions) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-5 gap-y-8 pt-2">
        {visible.map((ach) => {
          const theme = RARITY_THEMES[ach.rarity];
          return (
            <div
              key={ach.id}
              title={ach.description}
              className={`group flex flex-col items-center text-center transition-all duration-200 ${
                ach.unlocked
                  ? 'hover:-translate-y-1'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              {/* Sculpted Circular Medallion */}
              <div className="relative flex items-center justify-center">
                {ach.unlocked && (
                  <div
                    className="absolute inset-0 rounded-full blur-xl opacity-45 group-hover:opacity-75 transition-opacity pointer-events-none"
                    style={{ backgroundColor: theme.ring }}
                  />
                )}
                {/* Progress ring framing the medal */}
                <svg
                  viewBox="0 0 100 100"
                  className="w-24 h-24 -rotate-90 drop-shadow-md"
                >
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-300/60 dark:text-slate-800"
                    strokeWidth="5"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="44"
                    fill="none"
                    stroke={ach.unlocked ? theme.ring : 'var(--app-accent-primary, #38bdf8)'}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 44}
                    strokeDashoffset={
                      2 * Math.PI * 44 * (1 - Math.min(100, Math.max(0, ach.progressPct)) / 100)
                    }
                    className="transition-all duration-500"
                  />
                </svg>

                {/* Inner round emblem */}
                <div
                  style={
                    ach.unlocked
                      ? { borderColor: theme.ring }
                      : undefined
                  }
                  className={`absolute w-[74px] h-[74px] rounded-full bg-gradient-to-br ${theme.plate} border-2 flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
                    ach.unlocked
                      ? 'shadow-inner'
                      : 'border-slate-300/50 dark:border-slate-700 grayscale-[0.9] opacity-75'
                  }`}
                >
                  <FlatMedalIllustration icon={ach.icon} className="w-11 h-11" />
                </div>

                {/* Status pip */}
                <span
                  style={ach.unlocked ? { backgroundColor: theme.ring } : undefined}
                  className={`absolute bottom-0.5 right-1 w-6 h-6 rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-950 shadow-sm ${
                    ach.unlocked
                      ? 'text-white'
                      : 'bg-slate-400 dark:bg-slate-700 text-white'
                  }`}
                >
                  {ach.unlocked ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : (
                    <Lock className="w-3 h-3" />
                  )}
                </span>
              </div>

              {/* Label directly on canvas */}
              <div className="mt-3 space-y-1 max-w-[170px]">
                <div className="flex items-center justify-center gap-1.5">
                  <span
                    className={`text-[9.5px] font-bold uppercase tracking-wider ${theme.badgeText}`}
                  >
                    {theme.label}
                  </span>
                  {ach.level && (
                    <span className="text-[9.5px] font-bold font-mono text-amber-600 dark:text-amber-300">
                      · Lv.{ach.level}
                    </span>
                  )}
                </div>
                <h4 className="font-bold text-[13px] text-slate-900 dark:text-white leading-snug">
                  {ach.title}
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                  {ach.description}
                </p>
                <div
                  className="pt-0.5 text-[10.5px] font-mono font-semibold"
                  style={{
                    color: ach.unlocked ? theme.ring : undefined,
                  }}
                >
                  {ach.unlocked ? (
                    <span>{ach.targetLabel}</span>
                  ) : (
                    <span className="text-slate-400 dark:text-slate-500">
                      {ach.currentLabel} / {ach.targetLabel} ({ach.progressPct}%)
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
