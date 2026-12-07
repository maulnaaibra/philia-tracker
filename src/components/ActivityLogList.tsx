import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  Clock,
  Pencil,
  PenLine,
  Play,
  Search,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { MediaCover } from '../components/MediaCover';
import { loadTagPalette, tagColorOf } from '../lib/tags';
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
  // i18n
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
                setSortBy(
                  e.target.value as 'newest' | 'duration' | 'chars' | 'cards'
                )
              }
              className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 focus:outline-none focus:border-rose-500 focus:bg-white"
            >
              <option value="newest">{t('activity.sortNewest')}</option>
              <option value="duration">{t('activity.sortDuration')}</option>
              <option value="chars">Terbanyak Karakter</option>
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

          {availableSources.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[11px] font-bold text-slate-500 mr-0.5">
                Sumber:
              </span>
              <button
                type="button"
                onClick={() => setSourceFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  sourceFilter === 'all'
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua
              </button>
              {availableSources.map((srcBadge) => (
                <button
                  key={srcBadge.id}
                  type="button"
                  onClick={() =>
                    setSourceFilter((prev) =>
                      prev === srcBadge.id ? 'all' : srcBadge.id
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1.5 transition cursor-pointer ${
                    sourceFilter === srcBadge.id
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                  }`}
                >
                  <img
                    src={srcBadge.src}
                    alt={srcBadge.label}
                    referrerPolicy="no-referrer"
                    className="w-3.5 h-3.5 rounded-xs object-contain"
                    onError={(e) => {
                      if (
                        srcBadge.fallbackSrc &&
                        e.currentTarget.src !== srcBadge.fallbackSrc
                      ) {
                        e.currentTarget.src = srcBadge.fallbackSrc;
                      }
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
        <p className="text-center text-sm text-slate-400 py-10">
          {t('activity.empty')}
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {displayLogs.map((log) => {
            const meta = getCategoryMeta(log.category);
            const isConfirming = confirmDeleteId === log.id;
            const parsed =
              parsedById.get(log.id) ?? parseLogSourceAndMeta(log);
            const charsRead = Math.max(0, Number(log.characters_read) || 0);
            const charsPerHour =
              charsRead > 0 && log.duration_minutes > 0
                ? Math.round((charsRead * 60) / log.duration_minutes)
                : 0;
            const earnedXp = logXp(log);
            const sourceBadges = [parsed.appBadge, parsed.siteBadge].filter(
              (b): b is LogSourceBadge => Boolean(b)
            );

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
                  <div className="relative shrink-0">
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
                    {parsed.primaryBadge && (
                      <span
                        title={`Sumber: ${parsed.primaryBadge.label}`}
                        className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-md shadow-sm flex items-center justify-center overflow-hidden ${
                          parsed.primaryBadge.lightPlate
                            ? 'media-logo-light-plate border border-slate-300'
                            : 'bg-slate-900 border border-white/80'
                        }`}
                      >
                        <img
                          src={parsed.primaryBadge.src}
                          alt={parsed.primaryBadge.label}
                          referrerPolicy="no-referrer"
                          className="w-3.5 h-3.5 object-contain"
                          onError={(e) => {
                            if (
                              parsed.primaryBadge?.fallbackSrc &&
                              e.currentTarget.src !==
                                parsed.primaryBadge.fallbackSrc
                            ) {
                              e.currentTarget.src =
                                parsed.primaryBadge.fallbackSrc;
                            }
                          }}
                        />
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 min-w-0 pt-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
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
                      {(log.tags ?? []).map((tagName) => {
                        const color = tagColorOf(tagName, loadTagPalette());
                        return (
                          <span
                            key={tagName}
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border"
                            style={{
                              backgroundColor: `${color}18`,
                              borderColor: `${color}66`,
                              color,
                            }}
                          >
                            #{tagName}
                          </span>
                        );
                      })}
                      {sourceBadges.map((sb) => (
                        <span
                          key={sb.id}
                          title={`Dibuka lewat ${sb.label}`}
                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700"
                        >
                          <img
                            src={sb.src}
                            alt={sb.label}
                            referrerPolicy="no-referrer"
                            className="w-3 h-3 object-contain rounded-2xs"
                            onError={(e) => {
                              if (
                                sb.fallbackSrc &&
                                e.currentTarget.src !== sb.fallbackSrc
                              ) {
                                e.currentTarget.src = sb.fallbackSrc;
                              }
                            }}
                          />
                          <span>{sb.label}</span>
                        </span>
                      ))}
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                        <Clock className="w-2.5 h-2.5" />
                        {log.duration_minutes} mnt
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        <Sparkles className="w-2.5 h-2.5" />+{earnedXp} EXP
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 flex items-center gap-2.5 flex-wrap font-mono">
                      <span>{log.logged_date}</span>
                      {(charsRead > 0 || parsed.wordsRead > 0) && (
                        <span className="text-sky-700 font-semibold inline-flex items-center gap-1">
                          <BookOpen className="w-3 h-3" />
                          {charsRead > 0 &&
                            `${charsRead.toLocaleString('id-ID')} kar`}
                          {charsRead > 0 && parsed.wordsRead > 0 && ' • '}
                          {parsed.wordsRead > 0 &&
                            `~${parsed.wordsRead.toLocaleString('id-ID')} kata`}
                          {charsPerHour > 0 &&
                            ` (${charsPerHour.toLocaleString('id-ID')} kar/jam)`}
                        </span>
                      )}
                      {parsed.pagesRead > 0 && (
                        <span className="text-slate-700 font-medium">
                          • {parsed.pagesRead} hal
                        </span>
                      )}
                      {log.cards_mined > 0 && (
                        <span className="text-slate-700 font-medium">
                          • +{log.cards_mined} kartu
                        </span>
                      )}
                    </div>

                    {parsed.cleanNotes && (
                      <p className="text-xs text-slate-500 line-clamp-1 max-w-xl">
                        {parsed.cleanNotes}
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
                      {onResumeSession && (
                        <button
                          type="button"
                          onClick={() => onResumeSession(log)}
                          className="p-2 rounded-lg bg-white border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50 text-emerald-600 transition cursor-pointer"
                          title="Lanjutkan live tracking media ini"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                      )}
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
