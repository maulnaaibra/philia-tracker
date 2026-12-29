import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Pencil,
  PenLine,
  Play,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import { MediaCover } from '../components/MediaCover';
import {
  parseLogSourceAndMeta,
  type LogSourceBadge,
  type ParsedLogSourceAndMeta,
} from '../lib/mediaLogos';
import { logXp } from '../utils/xp';
import { getCategoryMeta, isNoMediaCategory, type ImmersionLog } from '../types';
import { getLocalDateString } from '../utils/stats';
import { useI18n } from '../lib/i18n';

interface ActivityLogListProps {
  logs: ImmersionLog[];
  onEdit: (log: ImmersionLog) => void;
  onDelete: (id: string) => void;
  onDeleteMultiple?: (ids: string[]) => Promise<void> | void;
  onResumeSession?: (log: ImmersionLog) => void;
  compact?: boolean;
  onViewAll?: () => void;
}

export const ActivityLogList: React.FC<ActivityLogListProps> = ({
  logs,
  onEdit,
  onDelete,
  onDeleteMultiple,
  onResumeSession,
  compact = false,
  onViewAll,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [todayOnly, setTodayOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'duration' | 'chars' | 'cards'>(
    'newest'
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const todayStr = getLocalDateString();

  const parsedById = useMemo(() => {
    const map = new Map<string, ParsedLogSourceAndMeta>();
    for (const l of logs) {
      map.set(l.id, parseLogSourceAndMeta(l));
    }
    return map;
  }, [logs]);

  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    logs.forEach((l) => {
      const meta = getCategoryMeta(l.category);
      map.set(l.category, meta.shortLabel);
    });
    return Array.from(map.entries());
  }, [logs]);

  const availableSources = useMemo(() => {
    const map = new Map<string, LogSourceBadge>();
    for (const l of logs) {
      const parsed = parsedById.get(l.id);
      if (parsed?.appBadge && !map.has(parsed.appBadge.id)) {
        map.set(parsed.appBadge.id, parsed.appBadge);
      }
      if (parsed?.siteBadge && !map.has(parsed.siteBadge.id)) {
        map.set(parsed.siteBadge.id, parsed.siteBadge);
      }
    }
    return Array.from(map.values()).slice(0, 10);
  }, [logs, parsedById]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = logs.filter((l) => {
      if (todayOnly && l.logged_date !== todayStr) {
        return false;
      }
      if (categoryFilter !== 'all' && l.category !== categoryFilter) {
        return false;
      }
      const parsed = parsedById.get(l.id);
      if (sourceFilter !== 'all') {
        const matchesSource =
          parsed?.appBadge?.id === sourceFilter ||
          parsed?.siteBadge?.id === sourceFilter;
        if (!matchesSource) return false;
      }
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        (parsed?.cleanNotes ?? l.notes ?? '').toLowerCase().includes(q) ||
        (parsed?.appBadge?.label ?? '').toLowerCase().includes(q) ||
        (parsed?.siteBadge?.label ?? '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'duration') {
      return [...list].sort((a, b) => b.duration_minutes - a.duration_minutes);
    }
    if (sortBy === 'chars') {
      return [...list].sort(
        (a, b) => (b.characters_read ?? 0) - (a.characters_read ?? 0)
      );
    }
    if (sortBy === 'cards') {
      return [...list].sort((a, b) => b.cards_mined - a.cards_mined);
    }
    return [...list].sort((a, b) => {
      if (a.logged_date !== b.logged_date) {
        return b.logged_date.localeCompare(a.logged_date);
      }
      return b.created_at.localeCompare(a.created_at);
    });
  }, [
    logs,
    search,
    categoryFilter,
    sourceFilter,
    todayOnly,
    todayStr,
    sortBy,
    parsedById,
  ]);

  const displayLogs = compact ? filtered.slice(0, 6) : filtered;
  const shouldGroupByDate = !compact && sortBy === 'newest';

  const groupedByDate = useMemo(() => {
    if (!shouldGroupByDate) return [];
    const groups: Array<{
      date: string;
      totalMinutes: number;
      items: ImmersionLog[];
    }> = [];
    for (const log of displayLogs) {
      const last = groups[groups.length - 1];
      if (last && last.date === log.logged_date) {
        last.items.push(log);
        last.totalMinutes += log.duration_minutes;
      } else {
        groups.push({
          date: log.logged_date,
          totalMinutes: log.duration_minutes,
          items: [log],
        });
      }
    }
    return groups;
  }, [displayLogs, shouldGroupByDate]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDelete = async () => {
    if (!onDeleteMultiple || selectedIds.size === 0) return;
    setBulkDeleting(true);
    try {
      await onDeleteMultiple(Array.from(selectedIds));
      setSelectedIds(new Set());
      setSelectMode(false);
    } finally {
      setBulkDeleting(false);
    }
  };

  const renderLogRow = (log: ImmersionLog, showDateInMeta: boolean) => {
    const meta = getCategoryMeta(log.category);
    const isConfirming = confirmDeleteId === log.id;
    const parsed = parsedById.get(log.id) ?? parseLogSourceAndMeta(log);
    const charsRead = Math.max(0, Number(log.characters_read) || 0);
    const charsPerHour =
      charsRead > 0 && log.duration_minutes > 0
        ? Math.round((charsRead * 60) / log.duration_minutes)
        : 0;
    const earnedXp = logXp(log);
    const sourceLabels = [parsed.appBadge?.label, parsed.siteBadge?.label].filter(
      (s): s is string => Boolean(s)
    );
    const uniqueSources = Array.from(new Set(sourceLabels));

    const metaParts: string[] = [];
    if (showDateInMeta) metaParts.push(log.logged_date);
    metaParts.push(meta.shortLabel);
    if (uniqueSources.length > 0) metaParts.push(uniqueSources.join(', '));
    metaParts.push(`${log.duration_minutes} mnt`);
    if (charsRead > 0) {
      metaParts.push(
        `${charsRead.toLocaleString('id-ID')} kar${
          charsPerHour > 0 ? ` (${charsPerHour.toLocaleString('id-ID')}/j)` : ''
        }`
      );
    }
    if (parsed.wordsRead > 0) {
      metaParts.push(`~${parsed.wordsRead.toLocaleString('id-ID')} kata`);
    }
    if (parsed.pagesRead > 0) {
      metaParts.push(`${parsed.pagesRead} hal`);
    }
    if (log.cards_mined > 0) {
      metaParts.push(`+${log.cards_mined} kartu`);
    }
    metaParts.push(`+${earnedXp} EXP`);

    return (
      <div key={log.id} className="db-ledger-item">
        <div className="db-ledger-row flex-col sm:flex-row sm:items-center items-stretch">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {selectMode && (
              <button
                type="button"
                onClick={() => toggleSelectId(log.id)}
                className="db-icon-btn w-7 h-7 mt-1 shrink-0"
                aria-label={`Pilih ${log.title}`}
              >
                {selectedIds.has(log.id) ? (
                  <CheckSquare
                    className="w-4 h-4"
                    style={{ color: 'var(--db-accent)' }}
                  />
                ) : (
                  <Square className="w-4 h-4" />
                )}
              </button>
            )}

            {isNoMediaCategory(log.category) ? (
              <div
                className="w-9 h-12 rounded-[6px] flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--db-surface-subtle)',
                  border: '1px solid var(--db-border)',
                  color: 'var(--db-ink-muted)',
                }}
                aria-hidden="true"
              >
                <PenLine className="w-3.5 h-3.5" />
              </div>
            ) : (
              <MediaCover
                title={log.title}
                category={log.category}
                source={log.notes ?? ''}
                className={
                  log.category === 'video'
                    ? 'w-16 h-10 rounded-[6px] shrink-0'
                    : log.category === 'study'
                      ? 'w-10 h-10 rounded-[6px] shrink-0'
                      : 'w-9 h-12 rounded-[6px] shrink-0'
                }
              />
            )}

            <div className="min-w-0 flex-1 space-y-0.5 pt-0.5">
              <div
                className="text-sm font-semibold truncate"
                style={{ color: 'var(--db-ink)' }}
              >
                {log.title}
              </div>

              <div className="db-muted tabular-nums break-words">
                {metaParts.join(' · ')}
                {(log.tags ?? []).length > 0 && (
                  <span>
                    {' · '}
                    {(log.tags ?? []).map((tag) => `#${tag}`).join(' ')}
                  </span>
                )}
              </div>

              {parsed.cleanNotes && (
                <p className="db-muted line-clamp-1 max-w-xl pt-0.5">
                  {parsed.cleanNotes}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
            {isConfirming ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(log.id);
                    setConfirmDeleteId(null);
                  }}
                  className="db-btn-danger"
                >
                  Ya, hapus
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="db-btn-text px-2"
                >
                  Batal
                </button>
              </>
            ) : (
              <>
                {onResumeSession && (
                  <button
                    type="button"
                    onClick={() => onResumeSession(log)}
                    className="db-icon-btn w-8 h-8"
                    title="Lanjutkan live tracking media ini"
                    aria-label={`Lanjutkan ${log.title}`}
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEdit(log)}
                  className="db-icon-btn w-8 h-8"
                  title="Edit"
                  aria-label={`Edit ${log.title}`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(log.id)}
                  className="db-icon-btn w-8 h-8"
                  title="Hapus"
                  aria-label={`Hapus ${log.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={compact ? 'db-section space-y-4' : 'db-page gap-5'}>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className={compact ? 'db-section-title' : 'db-page-title'}>
            {compact ? t('activity.recentTitle') : t('activity.allTitle')}
          </h2>
          <p className="db-muted mt-0.5 tabular-nums">
            {t('activity.count', { count: filtered.length })}
          </p>
        </div>

        {compact && onViewAll && logs.length > 6 && (
          <button
            type="button"
            onClick={onViewAll}
            className="db-btn-text self-start sm:self-end"
          >
            {t('activity.viewAll', { count: logs.length })} →
          </button>
        )}

        {!compact && onDeleteMultiple && displayLogs.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            {!selectMode ? (
              <button
                type="button"
                onClick={() => {
                  setSelectMode(true);
                  setSelectedIds(new Set());
                }}
                className="db-btn-outline"
              >
                Pilih massal
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(new Set(displayLogs.map((l) => l.id)))
                  }
                  className="db-btn-outline"
                >
                  Pilih terlihat ({displayLogs.length})
                </button>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    disabled={bulkDeleting}
                    onClick={() => void handleBulkDelete()}
                    className="db-btn-danger"
                  >
                    {bulkDeleting
                      ? 'Menghapus...'
                      : `Hapus (${selectedIds.size})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(false);
                    setSelectedIds(new Set());
                  }}
                  className="db-btn-text px-2"
                >
                  Batal
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {!compact && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--db-ink-muted)' }}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('activity.searchPlaceholder')}
                className="db-input w-full !pl-9"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'newest' | 'duration' | 'chars' | 'cards'
                )
              }
              className="db-select sm:w-48"
            >
              <option value="newest">{t('activity.sortNewest')}</option>
              <option value="duration">{t('activity.sortDuration')}</option>
              <option value="chars">Terbanyak karakter</option>
              <option value="cards">{t('activity.sortCards')}</option>
            </select>
          </div>

          <div className="db-tabs">
            <button
              type="button"
              data-active={todayOnly ? 'true' : 'false'}
              onClick={() => setTodayOnly((prev) => !prev)}
              className="db-tab"
            >
              {t('activity.today')}
            </button>
            <button
              type="button"
              data-active={categoryFilter === 'all' && !todayOnly ? 'true' : 'false'}
              onClick={() => {
                setCategoryFilter('all');
                setTodayOnly(false);
              }}
              className="db-tab"
            >
              {t('activity.all')}
            </button>
            {availableCategories.map(([catKey, shortLabel]) => (
              <button
                key={catKey}
                type="button"
                data-active={categoryFilter === catKey ? 'true' : 'false'}
                onClick={() => setCategoryFilter(catKey)}
                className="db-tab"
              >
                {shortLabel}
              </button>
            ))}
          </div>

          {availableSources.length > 1 && (
            <div className="flex items-center gap-1 flex-wrap">
              <span className="db-muted mr-1">Sumber:</span>
              <button
                type="button"
                data-active={sourceFilter === 'all' ? 'true' : 'false'}
                onClick={() => setSourceFilter('all')}
                className="db-filter-btn"
              >
                Semua
              </button>
              {availableSources.map((srcBadge) => (
                <button
                  key={srcBadge.id}
                  type="button"
                  data-active={sourceFilter === srcBadge.id ? 'true' : 'false'}
                  onClick={() =>
                    setSourceFilter((prev) =>
                      prev === srcBadge.id ? 'all' : srcBadge.id
                    )
                  }
                  className="db-filter-btn"
                >
                  <img
                    src={srcBadge.src}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-3.5 h-3.5 rounded-xs object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                  <span>{srcBadge.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {displayLogs.length === 0 ? (
        <div className="db-ledger-list py-12 text-center">
          <p className="db-muted">{t('activity.empty')}</p>
        </div>
      ) : shouldGroupByDate ? (
        <div className="space-y-6">
          {groupedByDate.map((group) => (
            <div key={group.date}>
              <div className="flex items-baseline justify-between gap-2 pb-2">
                <h3
                  className="text-xs font-semibold tabular-nums"
                  style={{ color: 'var(--db-ink)' }}
                >
                  {group.date}
                </h3>
                <span className="db-muted tabular-nums">
                  {group.totalMinutes} mnt · {group.items.length} sesi
                </span>
              </div>
              <div className="db-ledger-list">
                {group.items.map((log) => renderLogRow(log, false))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="db-ledger-list">
          {displayLogs.map((log) => renderLogRow(log, true))}
        </div>
      )}
    </div>
  );
};
