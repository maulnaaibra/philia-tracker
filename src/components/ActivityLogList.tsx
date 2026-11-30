import React, { useMemo, useState } from 'react';
import { CheckSquare, Clock, Pencil, PenLine, Search, Square, Trash2 } from 'lucide-react';
import { MediaCover } from '../components/MediaCover';
import { getCategoryMeta, isNoMediaCategory, type ImmersionLog } from '../types';
import { getLocalDateString } from '../utils/stats';
import { useI18n } from '../lib/i18n';

interface ActivityLogListProps {
  logs: ImmersionLog[];
  onEdit: (log: ImmersionLog) => void;
  onDelete: (id: string) => void;
  onDeleteMultiple?: (ids: string[]) => Promise<void> | void;
  compact?: boolean;
  onViewAll?: () => void;
}

export const ActivityLogList: React.FC<ActivityLogListProps> = ({
  // i18n
  logs,
  onEdit,
  onDelete,
  onDeleteMultiple,
  compact = false,
  onViewAll,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [todayOnly, setTodayOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'duration' | 'cards'>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const todayStr = getLocalDateString();

  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    logs.forEach((l) => {
      const meta = getCategoryMeta(l.category);
      map.set(l.category, meta.shortLabel);
    });
    return Array.from(map.entries());
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = logs.filter((l) => {
      if (todayOnly && l.logged_date !== todayStr) {
        return false;
      }
      if (categoryFilter !== 'all' && l.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        (l.notes ?? '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'duration') {
      return [...list].sort((a, b) => b.duration_minutes - a.duration_minutes);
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
  }, [logs, search, categoryFilter, todayOnly, todayStr, sortBy]);

  const displayLogs = compact ? filtered.slice(0, 6) : filtered;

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

  return (
    <div className="card-pro p-5 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="font-semibold text-slate-900">
            {compact ? t('activity.recentTitle') : t('activity.allTitle')}
          </h3>
          <p className="text-xs text-slate-500">
            {t('activity.count', { count: filtered.length })}
          </p>
        </div>

        {compact && onViewAll && logs.length > 6 && (
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors cursor-pointer self-start sm:self-center"
          >
            {t('activity.viewAll', { count: logs.length })} →
          </button>
        )}
      </div>

      {!compact && (
        <div className="space-y-3 mb-5">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('activity.searchPlaceholder')}
                className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'duration' | 'cards')
              }
              className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:border-rose-500 focus:bg-white"
            >
              <option value="newest">{t('activity.sortNewest')}</option>
              <option value="duration">{t('activity.sortDuration')}</option>
              <option value="cards">{t('activity.sortCards')}</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex flex-wrap gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setTodayOnly((prev) => !prev)}
                className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                  todayOnly
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-50 text-slate-600 hover:text-slate-900 border border-slate-200'
                }`}
              >
                {t('activity.today')}
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                  categoryFilter === 'all'
                    ? 'bg-rose-600 text-white'
                    : 'bg-slate-50 text-slate-600 hover:text-slate-900 border border-slate-200'
                }`}
              >
                {t('activity.all')}
              </button>
              {availableCategories.map(([catKey, shortLabel]) => (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setCategoryFilter(catKey)}
                  className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                    categoryFilter === catKey
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-50 text-slate-600 hover:text-slate-900 border border-slate-200'
                  }`}
                >
                  {shortLabel}
                </button>
              ))}
            </div>

            {onDeleteMultiple && displayLogs.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs">
                {!selectMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectMode(true);
                      setSelectedIds(new Set());
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 text-slate-600 hover:text-rose-600 font-bold transition cursor-pointer"
                  >
                    Pilih Massal
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedIds(new Set(displayLogs.map((l) => l.id)))
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                    >
                      Pilih Terlihat ({displayLogs.length})
                    </button>
                    {selectedIds.size > 0 && (
                      <button
                        type="button"
                        disabled={bulkDeleting}
                        onClick={() => void handleBulkDelete()}
                        className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold cursor-pointer disabled:opacity-60"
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
                      className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 font-bold cursor-pointer"
                    >
                      Batal
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {displayLogs.length === 0 ? (
        <p className="text-center text-sm text-slate-400 py-10">
          {t('activity.empty')}
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {displayLogs.map((log) => {
            const meta = getCategoryMeta(log.category);
            const isConfirming = confirmDeleteId === log.id;

            return (
              <div
                key={log.id}
                className="py-3.5 px-2.5 -mx-2.5 rounded-xl hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {selectMode && (
                    <button
                      type="button"
                      onClick={() => toggleSelectId(log.id)}
                      className="mt-2 p-1 rounded-md text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                      aria-label={`Pilih ${log.title}`}
                    >
                      {selectedIds.has(log.id) ? (
                        <CheckSquare className="w-4 h-4 text-rose-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  )}
                  {isNoMediaCategory(log.category) ? (
                    <div className="w-12 h-16 rounded-xl bg-slate-100 border border-slate-200 flex flex-col items-center justify-center gap-1 text-slate-500 shrink-0">
                      <PenLine className="w-4 h-4" />
                      <span className="text-[8px] font-bold uppercase tracking-wide">
                        Tanpa
                      </span>
                      <span className="text-[8px] font-bold uppercase tracking-wide">
                        Media
                      </span>
                    </div>
                  ) : (
                    <MediaCover
                      title={log.title}
                      category={log.category}
                      source={log.notes ?? ''}
                      className="w-12 h-16 rounded-xl"
                    />
                  )}

                  <div className="space-y-1 min-w-0 pt-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {log.title}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                        <Clock className="w-2.5 h-2.5" />
                        {log.duration_minutes} mnt
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 flex items-center gap-2.5 flex-wrap font-mono">
                      <span>{log.logged_date}</span>
                      <span>• {log.duration_minutes} mnt</span>
                      {log.cards_mined > 0 && (
                        <span className="text-slate-700 font-medium">
                          • +{log.cards_mined} kartu
                        </span>
                      )}
                    </div>

                    {log.notes && (
                      <p className="text-xs text-slate-500 line-clamp-1 max-w-xl">
                        {log.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(log.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        Ya, Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-600 hover:text-slate-900 transition cursor-pointer"
                      >
                        Batal
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onEdit(log)}
                        className="p-2 rounded-lg bg-white border border-slate-200 hover:border-slate-300 text-slate-500 hover:text-slate-900 transition cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(log.id)}
                        className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-400 transition cursor-pointer"
                        title="Hapus"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
