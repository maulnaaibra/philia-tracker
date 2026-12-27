import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Clock,
  Flame,
  Headphones,
  Layers,
  Lock,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type { AchievementItem, AchievementRarity, ImmersionLog } from '../types';
import { computeAchievements } from '../utils/stats';

interface AchievementsSectionProps {
  logs: ImmersionLog[];
}

const RARITY_LABELS: Record<AchievementRarity, string> = {
  common: 'Dasar',
  uncommon: 'Rutin',
  rare: 'Lanjutan',
  epic: 'Mahir',
  legendary: 'Master',
};

function AchievementLineIcon({ icon }: { icon: AchievementItem['icon'] }) {
  const cls = 'w-4 h-4 shrink-0';
  switch (icon) {
    case 'flame':
      return <Flame className={cls} strokeWidth={1.5} />;
    case 'book':
      return <BookOpen className={cls} strokeWidth={1.5} />;
    case 'headphones':
      return <Headphones className={cls} strokeWidth={1.5} />;
    case 'sparkles':
      return <Sparkles className={cls} strokeWidth={1.5} />;
    case 'trophy':
      return <Trophy className={cls} strokeWidth={1.5} />;
    case 'zap':
      return <Zap className={cls} strokeWidth={1.5} />;
    case 'layers':
      return <Layers className={cls} strokeWidth={1.5} />;
    default:
      return <Clock className={cls} strokeWidth={1.5} />;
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
        label: RARITY_LABELS[tier],
        earned: items.filter((a) => a.unlocked).length,
        total: items.length,
      };
    });
  }, [achievements]);

  const visible =
    rarityFilter === 'all'
      ? achievements
      : achievements.filter((a) => a.rarity === rarityFilter);

  return (
    <div className="db-page">
      {/* Flat progress header (zero showcase card, zero rainbow SVG rings) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1.5">
            <h2 className="db-page-title">Pencapaian</h2>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="db-metric-lg">
                {earnedCount}{' '}
                <span
                  className="text-lg font-medium"
                  style={{ color: 'var(--db-ink-muted)' }}
                >
                  / {achievements.length} terbuka
                </span>
              </span>
              <span className="db-muted tabular-nums">
                {completionPct}% · {remainingCount} tersisa
              </span>
            </div>
          </div>
        </div>

        <div className="db-progress-track" style={{ height: '4px' }}>
          <div
            className="db-progress-fill"
            style={{ width: `${completionPct}%` }}
          />
        </div>

        <div className="db-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-1">
          {tierStats.map((st, idx) => (
            <React.Fragment key={st.tier}>
              {idx > 0 && <span>·</span>}
              <span>
                {st.label}{' '}
                <strong style={{ color: 'var(--db-ink)' }}>
                  {st.earned}/{st.total}
                </strong>
              </span>
            </React.Fragment>
          ))}
        </div>
      </section>

      {/* Clean underline filter tabs */}
      <section className="space-y-4">
        <div className="db-tabs">
          {(
            [
              { id: 'all', label: 'Semua', count: achievements.length },
              ...tierStats.map((t) => ({
                id: t.tier,
                label: t.label,
                count: t.total,
              })),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-active={rarityFilter === item.id ? 'true' : 'false'}
              onClick={() => setRarityFilter(item.id)}
              className="db-tab"
            >
              <span>{item.label}</span>
              <span className="db-faint tabular-nums">{item.count}</span>
            </button>
          ))}
        </div>

        {/* Clean hairline ledger list */}
        <div className="db-ledger-list">
          {visible.map((ach) => (
            <div key={ach.id} className="db-ledger-item">
              <div className="db-ledger-row items-start sm:items-center">
                <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                  <span
                    className="w-7 h-7 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0"
                    style={{
                      color: ach.unlocked
                        ? 'var(--db-ink)'
                        : 'var(--db-ink-faint)',
                    }}
                  >
                    <AchievementLineIcon icon={ach.icon} />
                  </span>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4
                        className="text-sm font-semibold"
                        style={{
                          color: ach.unlocked
                            ? 'var(--db-ink)'
                            : 'var(--db-ink-muted)',
                        }}
                      >
                        {ach.title}
                      </h4>
                      {ach.level && (
                        <span className="db-faint tabular-nums">
                          Lv. {ach.level}
                        </span>
                      )}
                    </div>
                    <p className="db-muted leading-snug">{ach.description}</p>
                    {!ach.unlocked && (
                      <div className="pt-1 max-w-xs flex items-center gap-2">
                        <div
                          className="db-progress-track flex-1"
                          style={{ height: '3px' }}
                        >
                          <div
                            className="db-progress-fill"
                            style={{ width: `${ach.progressPct}%` }}
                          />
                        </div>
                        <span className="db-faint tabular-nums shrink-0">
                          {ach.progressPct}%
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col items-end gap-0.5 tabular-nums">
                  <div className="inline-flex items-center gap-1.5 text-xs">
                    {ach.unlocked ? (
                      <Check
                        className="w-3.5 h-3.5"
                        strokeWidth={2}
                        style={{ color: 'var(--db-status-ok)' }}
                      />
                    ) : (
                      <Lock
                        className="w-3 h-3"
                        strokeWidth={1.5}
                        style={{ color: 'var(--db-ink-faint)' }}
                      />
                    )}
                    <span
                      style={{
                        color: ach.unlocked
                          ? 'var(--db-ink)'
                          : 'var(--db-ink-faint)',
                      }}
                    >
                      {RARITY_LABELS[ach.rarity]}
                    </span>
                  </div>
                  <span className="db-faint">
                    {ach.unlocked
                      ? ach.targetLabel
                      : `${ach.currentLabel} / ${ach.targetLabel}`}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
