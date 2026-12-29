import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, PenLine, Search, X } from 'lucide-react';
import { MediaCover } from '../components/MediaCover';
import { TagSelector } from './TagSelector';
import { useCatalog } from '../lib/catalogLoader';
import { searchLiveCatalogMedia } from '../lib/liveCatalogSearch';
import {
  composeLogNotesWithMeta,
  detectCurrentBrowserBadgeId,
  normalizeSourceBadgeId,
  parseLogSourceAndMeta,
  SOURCE_APP_OPTIONS,
} from '../lib/mediaLogos';
import { logXp } from '../utils/xp';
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
    characters_read?: number | null;
    notes: string;
    logged_date: string;
    tags: string[];
  }) => Promise<void>;
  editingLog?: ImmersionLog | null;
  initialDuration?: number;
  initialTitle?: string;
  initialCategory?: ImmersionCategory;
  initialCharacters?: number;
}

interface AutocompleteSuggestion {
  key: string;
  title: string;
  category: ImmersionCategory;
  badge?: string;
  suggestedMinutes?: number;
  directUrl?: string;
}

const DURATION_PRESETS = [15, 25, 30, 45, 60, 90];
const READING_METRICS_CATEGORIES = new Set<string>([
  'manga',
  'light_novel',
  'visual_novel',
  'book',
  'reading',
]);

export const LogModal: React.FC<LogModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  editingLog,
  initialDuration,
  initialTitle,
  initialCategory,
  initialCharacters,
}) => {
  const { t } = useI18n();
  const parsedExisting = useMemo(
    () => (editingLog ? parseLogSourceAndMeta(editingLog) : null),
    [editingLog]
  );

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
  const [charactersRead, setCharactersRead] = useState(() =>
    editingLog?.characters_read
      ? String(editingLog.characters_read)
      : initialCharacters && initialCharacters > 0
        ? String(Math.round(initialCharacters))
        : ''
  );
  const [wordsReadInput, setWordsReadInput] = useState(() =>
    parsedExisting && parsedExisting.wordsRead > 0 && !editingLog?.characters_read
      ? String(parsedExisting.wordsRead)
      : parsedExisting && parsedExisting.wordsRead > 0
        ? String(parsedExisting.wordsRead)
        : ''
  );
  const [pagesReadInput, setPagesReadInput] = useState(() =>
    parsedExisting && parsedExisting.pagesRead > 0
      ? String(parsedExisting.pagesRead)
      : ''
  );
  const [sourceAppId, setSourceAppId] = useState<string>(() => {
    if (parsedExisting) return parsedExisting.appId;
    if ((initialCategory ?? 'anime') === 'study') return 'anki';
    return detectCurrentBrowserBadgeId();
  });
  const [sourceAppTouched, setSourceAppTouched] = useState(Boolean(editingLog));
  const [sourceSiteId, setSourceSiteId] = useState<string>(
    () => parsedExisting?.siteId ?? ''
  );
  const [notes, setNotes] = useState(
    () => parsedExisting?.cleanNotes ?? editingLog?.notes ?? ''
  );
  const [tags, setTags] = useState<string[]>(() =>
    Array.isArray(editingLog?.tags) ? editingLog!.tags!.slice(0, 6) : []
  );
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

  const [titleFocused, setTitleFocused] = useState(false);
  const [liveResults, setLiveResults] = useState<AutocompleteSuggestion[]>([]);
  const [searchingLive, setSearchingLive] = useState(false);
  const autocompleteWrapRef = useRef<HTMLDivElement | null>(null);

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
  const isChapterMedia = ['manga', 'light_novel', 'book'].includes(
    String(category)
  );
  const showReadingMetrics = READING_METRICS_CATEGORIES.has(String(category));
  const unitLabel = isChapterMedia ? 'Chapter' : 'Episode';

  const { items: catalogEntries } = useCatalog<{
    id?: string;
    title?: string;
    romajiTitle?: string;
    category?: string;
    difficultyTier?: string;
    suggestedMinutes?: number;
    directUrl?: string;
  }>(isOpen);

  const catalogItem = useMemo(() => {
    const clean = title
      .replace(/\s*\((?:episode|eps?\.?|chapter|ch\.?|bab)\s*\d+\)\s*$/i, '')
      .trim()
      .toLowerCase();
    if (!clean) return null;
    return (
      catalogEntries.find(
        (item) =>
          item.title?.trim().toLowerCase() === clean ||
          item.romajiTitle?.trim().toLowerCase() === clean
      ) ?? null
    );
  }, [title, catalogEntries]);

  const localSuggestions = useMemo<AutocompleteSuggestion[]>(() => {
    const q = title.trim().toLowerCase();
    if (q.length < 1 || isNoMediaCategory(category)) return [];
    const out: AutocompleteSuggestion[] = [];
    for (const raw of catalogEntries) {
      const tStr = raw.title?.trim() || '';
      const rStr = raw.romajiTitle?.trim() || '';
      if (
        tStr.toLowerCase().includes(q) ||
        rStr.toLowerCase().includes(q)
      ) {
        out.push({
          key: `local-${raw.id || tStr}`,
          title: tStr,
          category: (raw.category as ImmersionCategory) || 'anime',
          badge: raw.difficultyTier,
          suggestedMinutes: raw.suggestedMinutes,
          directUrl: raw.directUrl,
        });
        if (out.length >= 6) break;
      }
    }
    return out;
  }, [title, category, catalogEntries]);

  useEffect(() => {
    const q = title.trim();
    if (!isOpen || !titleFocused || isNoMediaCategory(category) || q.length < 2) {
      setLiveResults([]);
      setSearchingLive(false);
      return;
    }
    let alive = true;
    setSearchingLive(true);
    const timer = window.setTimeout(() => {
      void searchLiveCatalogMedia(q, 'Semua')
        .then((items) => {
          if (!alive) return;
          setLiveResults(
            items.slice(0, 6).map((item) => ({
              key: `live-${item.id}`,
              title: item.title,
              category: (item.category as ImmersionCategory) || 'anime',
              badge: item.ranking || item.difficultyTier,
              suggestedMinutes: item.suggestedMinutes,
              directUrl: item.directUrl,
            }))
          );
        })
        .catch(() => {
          if (alive) setLiveResults([]);
        })
        .finally(() => {
          if (alive) setSearchingLive(false);
        });
    }, 350);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [isOpen, titleFocused, title, category]);

  const combinedSuggestions = useMemo(() => {
    const seen = new Set<string>();
    const merged: AutocompleteSuggestion[] = [];
    for (const s of [...localSuggestions, ...liveResults]) {
      const key = s.title.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(s);
      if (merged.length >= 8) break;
    }
    return merged;
  }, [localSuggestions, liveResults]);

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

  const parsedChars = Math.max(0, Math.round(Number(charactersRead) || 0));
  const parsedWords = Math.max(0, Math.round(Number(wordsReadInput) || 0));
  const parsedPages = Math.max(0, Math.round(Number(pagesReadInput) || 0));
  const estimatedWords =
    parsedWords > 0
      ? parsedWords
      : parsedChars > 0
        ? Math.max(1, Math.round(parsedChars / 2.7))
        : 0;
  const safeDuration = Math.max(1, Math.round(Number(duration) || 1));
  const charsPerHour =
    parsedChars > 0 ? Math.round((parsedChars * 60) / safeDuration) : 0;
  const wordsPerMin =
    estimatedWords > 0 ? Math.round(estimatedWords / safeDuration) : 0;

  const previewXp = logXp({
    id: editingLog?.id ?? 'preview',
    user_id: editingLog?.user_id ?? 'preview',
    title: title || 'Media',
    category,
    duration_minutes: safeDuration,
    cards_mined: Math.max(0, Number(cardsMined) || 0),
    characters_read: parsedChars,
    notes: null,
    logged_date: loggedDate,
    created_at: '',
  });

  const handleSelectSuggestion = (s: AutocompleteSuggestion) => {
    setTitle(s.title);
    setCategory(s.category);
    if (!editingLog && s.suggestedMinutes && s.suggestedMinutes > 0) {
      setDuration(s.suggestedMinutes);
    }
    if (s.directUrl) {
      const inferredSite = normalizeSourceBadgeId(s.directUrl);
      if (inferredSite) setSourceSiteId(inferredSite);
    }
    setTitleFocused(false);
  };

  const handleSelectCategory = (nextCat: ImmersionCategory) => {
    setCategory(nextCat);
    if (!sourceAppTouched && !editingLog) {
      if (nextCat === 'study') setSourceAppId('anki');
      else if (nextCat === 'visual_novel') setSourceAppId('texthooker');
      else setSourceAppId(detectCurrentBrowserBadgeId());
    }
  };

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

    const composedNotes = composeLogNotesWithMeta(notes, {
      appId: sourceAppId || null,
      siteId: sourceSiteId || null,
      wordsRead: showReadingMetrics && parsedWords > 0 ? parsedWords : null,
      pagesRead: showReadingMetrics && parsedPages > 0 ? parsedPages : null,
    });

    setSubmitting(true);
    try {
      await onSubmit({
        title: finalTitle || 'Aktivitas Tanpa Media',
        category,
        duration_minutes: safeDuration,
        cards_mined: Math.max(0, Number(cardsMined) || 0),
        characters_read:
          showReadingMetrics && parsedChars > 0 ? parsedChars : null,
        notes: composedNotes,
        logged_date: loggedDate,
        tags,
      });
      if (
        !editingLog &&
        showEpisodeField &&
        catalogItem?.id &&
        epNum > 0 &&
        !episodeAlreadyWatched
      ) {
        toggleWatchedEpisode(catalogItem.id, epNum);
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[9999] bg-black/72 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-contain animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingLog ? t('log.editTitle') : t('log.title')}
        className="w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:max-w-lg rounded-none sm:rounded-2xl bg-[var(--bg-surface,var(--db-surface))] text-[var(--db-ink)] border-0 sm:border border-[var(--db-border)] shadow-2xl animate-scale-in flex flex-col overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 pt-[max(16px,env(safe-area-inset-top))] sm:pt-5 pb-3.5 border-b border-[var(--db-border)] bg-[var(--bg-surface,var(--db-surface))]">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <h2 className="text-base sm:text-lg font-medium text-[var(--db-ink)] truncate">
              {editingLog ? 'Edit Sesi Immersion' : 'Catat Sesi Immersion'}
            </h2>
            <span className="text-xs text-[var(--db-ink-muted)] shrink-0 tabular-nums">
              +{previewXp} EXP
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-2 rounded-full text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 pb-10 space-y-4">
          <div className="flex items-start gap-3.5">
            {noMedia ? (
              <div className="w-14 h-20 rounded-xl mt-0.5 bg-[var(--db-surface-subtle)] border border-[var(--db-border)] flex flex-col items-center justify-center gap-1 text-[var(--db-ink-muted)] shrink-0">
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
                source={sourceAppId || notes}
                className="w-14 h-20 rounded-xl mt-0.5"
              />
            )}
            <div className="flex-1 min-w-0 relative" ref={autocompleteWrapRef}>
              <label className="block text-xs font-medium text-[var(--db-ink-muted)] mb-1.5">
                {noMedia ? t('log.activityName') : t('log.mediaTitle')}
              </label>
              <div className="relative">
                <input
                  type="text"
                  required={!noMedia}
                  placeholder={
                    noMedia
                      ? 'Contoh: Nulis artikel, update web portofolio, ngoding'
                      : 'Cari / ketik judul: Frieren, Yotsuba, Steins;Gate...'
                  }
                  value={title}
                  onFocus={() => setTitleFocused(true)}
                  onBlur={() => {
                    window.setTimeout(() => setTitleFocused(false), 180);
                  }}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setTitleFocused(true);
                  }}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-accent)]"
                />
                {!noMedia && (
                  <Search className="w-3.5 h-3.5 text-[var(--db-ink-faint)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                )}
              </div>

              {titleFocused &&
                !noMedia &&
                (combinedSuggestions.length > 0 || searchingLive) && (
                  <div className="philia-solid-popover absolute z-30 left-0 right-0 mt-1 rounded-xl bg-[var(--bg-surface,var(--db-surface))] border border-[var(--db-border)] shadow-xl max-h-60 overflow-y-auto divide-y divide-[var(--db-border)]">
                    {combinedSuggestions.map((item) => {
                      const catMeta = getCategoryMeta(item.category);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            handleSelectSuggestion(item);
                          }}
                          className="w-full px-2.5 py-2 flex items-center gap-2.5 hover:bg-[var(--db-accent-soft)] text-left transition cursor-pointer"
                        >
                          <MediaCover
                            title={item.title}
                            category={item.category}
                            className="w-8 h-11 rounded-md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-[var(--db-ink)] truncate">
                              {item.title}
                            </div>
                            <div className="text-[10px] text-[var(--db-ink-muted)] flex items-center gap-1.5">
                              <span>{catMeta.shortLabel}</span>
                              {item.badge && <span>• {item.badge}</span>}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                    {searchingLive && (
                      <div className="px-3 py-2 text-[11px] text-[var(--db-ink-faint)]">
                        Mencari di AniList &amp; VNDB...
                      </div>
                    )}
                  </div>
                )}

              <p className="text-[11px] text-[var(--db-ink-faint)] mt-1.5">
                {noMedia
                  ? 'Dipakai untuk kegiatan tanpa media seperti menulis atau review umum.'
                  : 'Autocomplete otomatis dari Katalog, AniList & VNDB.'}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--db-ink-muted)] mb-1.5">
              {t('log.type')}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {selectableCategories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-[var(--db-accent-soft)] text-[var(--db-accent)] border border-[var(--db-accent)]/35'
                        : 'bg-[var(--db-surface-subtle)] text-[var(--db-ink-muted)] border border-transparent hover:text-[var(--db-ink)]'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {showEpisodeField && (
            <div className="pt-3.5 border-t border-[var(--db-border)] space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-medium text-[var(--db-ink-muted)]">
                  {unitLabel}
                </label>
                {catalogItem && (
                  <span className="text-[11px] text-[var(--db-ink-faint)] tabular-nums">
                    {watchedEps.length}{' '}
                    {isChapterMedia ? 'chapter' : 'episode'} sudah ditandai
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
                  className="w-24 px-3 py-2 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] tabular-nums focus:outline-none focus:border-[var(--db-accent)]"
                />
                <span className="text-xs text-[var(--db-ink-faint)]">
                  Judul otomatis menjadi &quot;Judul ({unitLabel} 5)&quot;
                </span>
              </div>
              {episodeNumber > 0 && (
                <div
                  className={`text-xs ${
                    episodeAlreadyWatched ? 'text-[var(--db-status-ok,#81c995)]' : 'text-[var(--db-ink-muted)]'
                  }`}
                >
                  {episodeAlreadyWatched
                    ? `✓ ${unitLabel} ini sudah ada di timeline`
                    : `${unitLabel} ini akan ditandai selesai di timeline saat disimpan`}
                </div>
              )}
            </div>
          )}

          {showReadingMetrics && (
            <div className="pt-3.5 border-t border-[var(--db-border)] space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-medium text-[var(--db-ink)] inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[var(--db-accent)]" />
                  Detail Bacaan
                </span>
                {charsPerHour > 0 && (
                  <span className="text-[11px] text-[var(--db-ink-muted)] tabular-nums">
                    {charsPerHour.toLocaleString('id-ID')} kar/jam ·{' '}
                    {wordsPerMin.toLocaleString('id-ID')} kata/mnt
                  </span>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-[var(--db-ink-muted)] mb-1">
                    Karakter
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={charactersRead}
                    onChange={(e) => setCharactersRead(e.target.value)}
                    placeholder="mis. 1500"
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-xs text-[var(--db-ink)] tabular-nums focus:outline-none focus:border-[var(--db-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--db-ink-muted)] mb-1">
                    Kata
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={wordsReadInput}
                    onChange={(e) => setWordsReadInput(e.target.value)}
                    placeholder={
                      parsedChars > 0
                        ? `~${Math.round(parsedChars / 2.7)}`
                        : 'opsional'
                    }
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-xs text-[var(--db-ink)] tabular-nums focus:outline-none focus:border-[var(--db-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--db-ink-muted)] mb-1">
                    Halaman
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pagesReadInput}
                    onChange={(e) => setPagesReadInput(e.target.value)}
                    placeholder="mis. 24"
                    className="w-full px-2.5 py-2 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-xs text-[var(--db-ink)] tabular-nums focus:outline-none focus:border-[var(--db-accent)]"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="log-source-app"
                className="text-xs font-medium text-[var(--db-ink-muted)]"
              >
                Aplikasi / Browser Sumber
              </label>
              {sourceAppId && (
                <button
                  type="button"
                  onClick={() => {
                    setSourceAppTouched(true);
                    setSourceAppId('');
                  }}
                  className="text-[11px] font-medium text-[var(--db-ink-faint)] hover:text-[var(--db-accent)] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
            <div className="relative flex items-center">
              {(() => {
                const selectedOpt = SOURCE_APP_OPTIONS.find(
                  (o) => o.id === sourceAppId
                );
                return selectedOpt ? (
                  <img
                    src={selectedOpt.src}
                    alt=""
                    aria-hidden="true"
                    className="w-4 h-4 rounded-2xs object-contain absolute left-3 pointer-events-none"
                  />
                ) : null;
              })()}
              <select
                id="log-source-app"
                value={sourceAppId}
                onChange={(e) => {
                  setSourceAppTouched(true);
                  setSourceAppId(e.target.value);
                }}
                className={`w-full py-2.5 pr-9 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] focus:outline-none focus:border-[var(--db-accent)] cursor-pointer ${
                  SOURCE_APP_OPTIONS.some((o) => o.id === sourceAppId)
                    ? 'pl-9'
                    : 'px-3.5'
                }`}
              >
                <option value="">Tidak ditentukan</option>
                {SOURCE_APP_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="log-duration"
              className="block text-xs font-medium text-[var(--db-ink-muted)] mb-1.5"
            >
              {t('log.duration')}
            </label>
            <input
              id="log-duration"
              type="number"
              required
              min={1}
              max={1440}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className="w-full min-w-0 box-border px-3.5 py-2.5 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] tabular-nums focus:outline-none focus:border-[var(--db-accent)]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setDuration(preset)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition cursor-pointer ${
                    duration === preset
                      ? 'bg-[var(--db-accent-soft)] text-[var(--db-accent)] border border-[var(--db-accent)]/35'
                      : 'bg-[var(--db-surface-subtle)] text-[var(--db-ink-muted)] border border-transparent hover:text-[var(--db-ink)]'
                  }`}
                >
                  {preset}m
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--db-ink-muted)] mb-1.5">
                {t('log.date')}
              </label>
              <input
                type="date"
                required
                value={loggedDate}
                onChange={(e) => setLoggedDate(e.target.value)}
                className="w-full max-w-full min-w-0 box-border appearance-none px-3.5 py-2.5 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] focus:outline-none focus:border-[var(--db-accent)]"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-medium text-[var(--db-ink-muted)] mb-1.5">
                {t('log.cardsMined')}
              </label>
              <input
                type="number"
                min={0}
                value={cardsMined}
                onChange={(e) => setCardsMined(Number(e.target.value))}
                className="w-full min-w-0 box-border px-3.5 py-2.5 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] tabular-nums focus:outline-none focus:border-[var(--db-accent)]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-medium text-[var(--db-ink-muted)]">
                Tag Sesi
              </label>
              <span className="text-[11px] text-[var(--db-ink-faint)] tabular-nums">
                {tags.length}/6 dipilih
              </span>
            </div>
            <TagSelector selected={tags} onChange={setTags} />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--db-ink-muted)] mb-1.5">
              {t('log.notes')}
            </label>
            <textarea
              rows={2}
              placeholder="Episode/chapter berapa, tingkat pemahaman, atau kosakata menarik..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-sm text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-accent)] resize-none"
            />
          </div>

          </div>

          <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] sm:pb-4 bg-[var(--bg-surface,var(--db-surface))] border-t border-[var(--db-border)] flex items-center justify-between gap-2">
            <span className="text-xs text-[var(--db-ink-muted)] tabular-nums">
              Estimasi: +{previewXp} EXP
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full bg-transparent border border-[var(--db-border-strong)] hover:bg-[var(--db-surface-subtle)] text-sm font-medium text-[var(--db-ink)] transition cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-full bg-[var(--db-accent)] text-[var(--db-accent-contrast)] hover:brightness-105 text-sm font-medium disabled:opacity-60 cursor-pointer transition"
              >
                {submitting
                  ? 'Menyimpan...'
                  : editingLog
                    ? t('log.saveEdit')
                    : t('log.save')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
