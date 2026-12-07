import React, { useEffect, useMemo, useState } from 'react';
import { PenLine, X } from 'lucide-react';
import { MediaCover } from '../components/MediaCover';
import rawCatalog from '../data/immersionCatalog.json';
import {
  loadWatchedEpisodesMap,
  toggleWatchedEpisode,
} from '../lib/mediaCinematicDetails';
import {
  ALL_LOG_CATEGORIES,
  CATEGORY_META,
  PRIMARY_CATEGORIES,
  getCategoryMeta,
  isNoMediaCategory,
  type ImmersionCategory,
  type ImmersionLog,
} from '../types';
import { getLocalDateString } from '../utils/stats';
import { useI18n } from '../lib/i18n';

interface LogModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    category: ImmersionCategory;
    duration_minutes: number;
    cards_mined: number;
    notes: string;
    logged_date: string;
  }) => Promise<void>;
  editingLog?: ImmersionLog | null;
  initialDuration?: number;
  initialTitle?: string;
  initialCategory?: ImmersionCategory;
}

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90];

export const LogModal: React.FC<LogModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  editingLog,
  initialDuration,
  initialTitle,
  initialCategory,
}) => {
  const { t } = useI18n();
  const [title, setTitle] = useState(
    () => editingLog?.title ?? initialTitle ?? ''
  );
  const [category, setCategory] = useState<ImmersionCategory>(
    () => editingLog?.category ?? initialCategory ?? 'anime'
  );
  const [duration, setDuration] = useState(
    () => editingLog?.duration_minutes ?? initialDuration ?? 30
  );
  const [cardsMined, setCardsMined] = useState(
    () => editingLog?.cards_mined ?? 0
  );
  const [notes, setNotes] = useState(() => editingLog?.notes ?? '');
  const [loggedDate, setLoggedDate] = useState(
    () => editingLog?.logged_date ?? getLocalDateString()
  );
  const [submitting, setSubmitting] = useState(false);
  const [episode, setEpisode] = useState(() => {
    const match = (editingLog?.title ?? '').match(
      /(?:episode|eps?\.?|chapter|ch\.?|bab)\s*(\d+)/i
    );
    return match ? match[1] : '';
  });

  const EPISODE_CATEGORIES = new Set<string>([
    'anime',
    'video',
    'movie',
    'watching',
    'manga',
    'light_novel',
    'book',
  ]);
  const showEpisodeField = EPISODE_CATEGORIES.has(String(category));
  const isChapterMedia = ['light_novel', 'book'].includes(String(category));
  const unitLabel = isChapterMedia ? 'Chapter' : 'Episode';

  const catalogItem = useMemo(() => {
    const clean = title
      .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, '')
      .trim()
      .toLowerCase();
    if (!clean) return null;
    return (
      (rawCatalog as Array<{ id?: string; title?: string }>).find(
        (item) => item.title?.trim().toLowerCase() === clean
      ) ?? null
    );
  }, [title]);

  const watchedEps = useMemo(
    () =>
      catalogItem?.id
        ? loadWatchedEpisodesMap()[catalogItem.id] ?? []
        : [],
    [catalogItem?.id]
  );
  const episodeNumber = Number(episode);
  const episodeAlreadyWatched =
    episodeNumber > 0 && watchedEps.includes(episodeNumber);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentMeta = getCategoryMeta(category);
  const noMedia = isNoMediaCategory(category);
  const selectableCategories: ImmersionCategory[] =
    ALL_LOG_CATEGORIES.includes(category) ||
    PRIMARY_CATEGORIES.includes(category as (typeof PRIMARY_CATEGORIES)[number])
      ? ALL_LOG_CATEGORIES
      : [category, ...ALL_LOG_CATEGORIES];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!noMedia && !trimmedTitle) return;
    const epNum = Number(episode);
    const baseTitle = trimmedTitle
      .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, '')
      .trim();
    const finalTitle =
      showEpisodeField && epNum > 0
        ? `${baseTitle} (${unitLabel} ${epNum})`
        : trimmedTitle;
    setSubmitting(true);
    try {
      await onSubmit({
        title: finalTitle || 'Aktivitas Tanpa Media',
        category,
        duration_minutes: Math.max(1, Number(duration)),
        cards_mined: Math.max(0, Number(cardsMined)),
        notes: notes.trim(),
        logged_date: loggedDate,
      });
      if (showEpisodeField && catalogItem?.id && epNum > 0) {
        toggleWatchedEpisode(catalogItem.id, epNum);
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-start sm:items-center justify-center p-0 sm:p-4 overflow-y-auto overscroll-contain animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingLog ? t('log.editTitle') : t('log.title')}
        className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 p-4 sm:p-6 shadow-2xl animate-scale-in max-h-[92dvh] overflow-y-auto overscroll-contain"
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900">
              {editingLog ? 'Edit Sesi Immersion' : 'Catat Sesi Immersion'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-start gap-3.5">
            {noMedia ? (
              <div className="w-14 h-20 rounded-xl mt-0.5 bg-slate-100 border border-slate-200 flex flex-col items-center justify-center gap-1 text-slate-500 shrink-0">
                <PenLine className="w-5 h-5" />
                <span className="text-[9px] font-bold uppercase tracking-wide">
                  Tanpa
                </span>
                <span className="text-[9px] font-bold uppercase tracking-wide">
                  Media
                </span>
              </div>
            ) : (
              <MediaCover
                title={title || currentMeta.label}
                category={category}
                className="w-14 h-20 rounded-xl mt-0.5"
              />
            )}
            <div className="flex-1 min-w-0">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {noMedia ? t('log.activityName') : t('log.mediaTitle')}
              </label>
              <input
                type="text"
                required={!noMedia}
                placeholder={
                  noMedia
                    ? 'Contoh: Nulis artikel, update web portofolio, ngoding'
                    : 'Contoh: Sousou no Frieren / Steins;Gate'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
              <p className="text-[11px] text-slate-400 mt-1.5">
                {noMedia
                  ? 'Dipakai untuk kegiatan tanpa media seperti menulis, ngoding, atau update proyek. Tetap dihitung ke total jam & study.'
                  : 'Sampul media otomatis ditampilkan di riwayat aktivitas Anda.'}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {t('log.type')}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {selectableCategories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-2.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-2 transition cursor-pointer text-left ${
                      active
                        ? 'bg-rose-50 border-rose-500 text-rose-700 font-bold'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="truncate">{meta.shortLabel}</span>
                  </button>
                );
              })}
            </div>
            {noMedia && (
              <p className="text-[11px] text-slate-400 mt-1.5">
                Aktivitas tanpa media masuk ke track <strong>Study</strong> dan
                tetap muncul di riwayat, streak, serta leaderboard.
              </p>
            )}
          </div>

          {showEpisodeField && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-medium text-slate-600">
                  {unitLabel}
                </label>
                {catalogItem && (
                  <span className="text-[10px] font-mono text-slate-500">
                    {watchedEps.length} {isChapterMedia ? 'chapter' : 'episode'} sudah ditandai
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="number"
                  min={1}
                  value={episode}
                  onChange={(e) => setEpisode(e.target.value)}
                  placeholder="mis. 5"
                  className="w-24 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-mono focus:outline-none focus:border-rose-500"
                />
                <span className="text-[11px] text-slate-500">
                  Judul otomatis menjadi "Judul ({unitLabel} 5)"
                </span>
              </div>
              {episodeNumber > 0 && (
                <div
                  className={`text-[11px] font-semibold ${
                    episodeAlreadyWatched
                      ? 'text-emerald-700'
                      : 'text-slate-500'
                  }`}
                >
                  {episodeAlreadyWatched
                    ? '✔ Episode ini sudah ada di timeline'
                    : 'Episode ini akan ditandai selesai di timeline saat disimpan'}
                </div>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-600">
                {t('log.duration')}
              </label>
              <div className="flex items-center gap-1 flex-wrap">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDuration(preset)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      duration === preset
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-50 text-slate-600 hover:text-slate-900 border border-slate-200'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              required
              min={1}
              max={1440}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {t('log.date')}
              </label>
              <input
                type="date"
                required
                value={loggedDate}
                onChange={(e) => setLoggedDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {t('log.cardsMined')}
              </label>
              <input
                type="number"
                min={0}
                value={cardsMined}
                onChange={(e) => setCardsMined(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {t('log.notes')}
            </label>
            <textarea
              rows={2}
              placeholder="Episode berapa, tingkat pemahaman, atau kosakata menarik..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white resize-none"
            />
          </div>

          <div className="sticky bottom-0 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-white/95 backdrop-blur border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 transition cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-crimson px-5 py-2 rounded-xl text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Menyimpan...'
                : editingLog
                  ? t('log.saveEdit')
                  : t('log.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
