import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, EyeOff, Plus, Search, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../lib/catalogLoader';
import {
  listStoredNovelBooks,
  loadNovelProgressMirror,
  type StoredNovelSummary,
} from '../lib/epubReaderStore';
import {
  buildJejakMediaList,
  categoryToJejakGroup,
  type CatalogSlimItem,
  type JejakMediaItem,
} from '../lib/jejakMediaHelper';
import {
  loadJejakPrefs,
  makeJejakNormKey,
  PHILIA_JEJAK_PREFS_UPDATED_EVENT,
  saveJejakPrefs,
  type JejakImmersionPrefs,
  type JejakMediaGroupKey,
} from '../lib/jejakPrefs';
import {
  LIBRARY_DATA_CHANGED_EVENT,
  loadUserWatchlist,
  loadWatchedEpisodesMap,
} from '../lib/mediaCinematicDetails';
import { supabase } from '../lib/supabase';
import { getCategoryMeta, type ImmersionLog } from '../types';
import { MediaCover } from './MediaCover';

const AUTO_TOGGLE_ITEMS: Array<{
  key: keyof Pick<
    JejakImmersionPrefs,
    'showNovel' | 'showAnime' | 'showManga' | 'showOther' | 'onlyCompleted'
  >;
  label: string;
  desc: string;
}> = [
  {
    key: 'showNovel',
    label: 'Novel & Buku',
    desc: 'Buku dari Philia Reader / Library dan log baca novel.',
  },
  {
    key: 'showAnime',
    label: 'Anime',
    desc: 'Anime yang sudah ditonton atau dicatat di riwayat.',
  },
  {
    key: 'showManga',
    label: 'Manga',
    desc: 'Manga yang sudah dibaca atau dicatat di riwayat.',
  },
  {
    key: 'showOther',
    label: 'Media Lainnya (VN, Audio, Video, Study)',
    desc: 'Secara default dimatikan agar log non-seri tidak memenuhi profil.',
  },
  {
    key: 'onlyCompleted',
    label: 'Hanya Tamat / Selesai',
    desc: 'Sembunyikan media yang masih berjalan di Jejak Immersion profil.',
  },
];

const GROUP_ORDER: JejakMediaGroupKey[] = ['novel', 'anime', 'manga', 'other'];

const GROUP_META: Record<
  JejakMediaGroupKey,
  {
    label: string;
    short: string;
  }
> = {
  novel: { label: 'Novel & Buku', short: 'Novel' },
  anime: { label: 'Anime', short: 'Anime' },
  manga: { label: 'Manga', short: 'Manga' },
  other: { label: 'Media Lainnya', short: 'Lainnya' },
};

function formatCompactMeta(item: JejakMediaItem): string {
  const parts: string[] = [];
  if (item.completed) parts.push(item.group === 'novel' ? 'Tamat' : 'Selesai');
  if (item.chapterLabel) parts.push(item.chapterLabel);
  else if (item.episodeCount && item.episodeCount > 0) {
    parts.push(`${item.episodeCount} ep`);
  }
  if (item.totalMinutes > 0) {
    parts.push(
      item.totalMinutes >= 60
        ? `${Math.floor(item.totalMinutes / 60)}j ${item.totalMinutes % 60}m`
        : `${Math.round(item.totalMinutes)} mnt`
    );
  }
  if (item.isPinned && parts.length === 0) parts.push('Dari Katalog');
  if (parts.length === 0) parts.push(getCategoryMeta(item.category).shortLabel);
  return parts.join(' · ');
}

interface JejakSettingsSectionProps {
  embedded?: boolean;
}

export const JejakSettingsSection: React.FC<JejakSettingsSectionProps> = ({
  embedded = false,
}) => {
  const { user } = useAuth();
  const userId = user?.id;
  const { items: catalogItems } = useCatalog<CatalogSlimItem>(true);

  const [prefs, setPrefs] = useState<JejakImmersionPrefs>(() =>
    loadJejakPrefs(userId)
  );
  const [logs, setLogs] = useState<ImmersionLog[]>([]);
  const [readerBooks, setReaderBooks] = useState<StoredNovelSummary[]>([]);
  const [mirrorBooks, setMirrorBooks] = useState<
    ReturnType<typeof loadNovelProgressMirror>
  >({});
  const [watchlistIds, setWatchlistIds] = useState<string[]>([]);
  const [watchedEpisodesMap, setWatchedEpisodesMap] = useState<
    Record<string, number[]>
  >({});
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'all' | JejakMediaGroupKey>(
    'all'
  );
  const [catalogQuery, setCatalogQuery] = useState('');

  useEffect(() => {
    setPrefs(loadJejakPrefs(userId));
    const sync = () => setPrefs(loadJejakPrefs(userId));
    window.addEventListener(PHILIA_JEJAK_PREFS_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PHILIA_JEJAK_PREFS_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [userId]);

  const loadLocalData = useCallback(async () => {
    try {
      setReaderBooks(await listStoredNovelBooks());
    } catch {
      setReaderBooks([]);
    }
    setMirrorBooks(loadNovelProgressMirror());
    setWatchlistIds(loadUserWatchlist());
    setWatchedEpisodesMap(loadWatchedEpisodesMap());
  }, []);

  useEffect(() => {
    void loadLocalData();
    const onChanged = () => {
      void loadLocalData();
    };
    window.addEventListener(LIBRARY_DATA_CHANGED_EVENT, onChanged);
    window.addEventListener('storage', onChanged);
    return () => {
      window.removeEventListener(LIBRARY_DATA_CHANGED_EVENT, onChanged);
      window.removeEventListener('storage', onChanged);
    };
  }, [loadLocalData]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!userId) {
        if (active) {
          setLogs([]);
          setLoadingMedia(false);
        }
        return;
      }
      setLoadingMedia(true);
      try {
        const { data, error } = await supabase
          .from('immersion_logs')
          .select('id,title,category,duration_minutes,logged_date,notes,tags')
          .eq('user_id', userId)
          .order('logged_date', { ascending: false })
          .limit(500);
        if (active) {
          setLogs(!error && Array.isArray(data) ? (data as ImmersionLog[]) : []);
        }
      } catch {
        if (active) setLogs([]);
      } finally {
        if (active) setLoadingMedia(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [userId]);

  const update = (patch: Partial<JejakImmersionPrefs>) => {
    const next: JejakImmersionPrefs = { ...prefs, ...patch };
    setPrefs(next);
    saveJejakPrefs(next, userId);
    toast.success('Pengaturan Jejak Immersion disimpan.', {
      id: 'jejak-prefs-saved',
    });
  };

  const { items: allMediaItems, spamFilteredCount } = useMemo(
    () =>
      buildJejakMediaList({
        isOwn: true,
        catalogItems,
        readerBooks,
        mirrorBooks,
        watchlistIds,
        watchedEpisodesMap,
        logs,
        pinnedItems: prefs.pinnedItems,
      }),
    [
      catalogItems,
      logs,
      mirrorBooks,
      prefs.pinnedItems,
      readerBooks,
      watchlistIds,
      watchedEpisodesMap,
    ]
  );

  const selectedSet = useMemo(
    () => new Set(prefs.selectedKeys),
    [prefs.selectedKeys]
  );
  const hiddenSet = useMemo(
    () => new Set(prefs.hiddenKeys),
    [prefs.hiddenKeys]
  );
  const pinnedKeySet = useMemo(
    () => new Set(prefs.pinnedItems.map((p) => p.key)),
    [prefs.pinnedItems]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMediaItems.filter((item) => {
      if (groupFilter !== 'all' && item.group !== groupFilter) return false;
      if (q && !item.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allMediaItems, groupFilter, searchQuery]);

  const groupedItems = useMemo(() => {
    const out: Record<JejakMediaGroupKey, JejakMediaItem[]> = {
      novel: [],
      anime: [],
      manga: [],
      other: [],
    };
    for (const item of filteredItems) {
      out[item.group].push(item);
    }
    return out;
  }, [filteredItems]);

  const catalogMatches = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    const results: CatalogSlimItem[] = [];
    for (const c of catalogItems) {
      if (!c?.title) continue;
      if (c.title.toLowerCase().includes(q)) {
        results.push(c);
        if (results.length >= 8) break;
      }
    }
    return results;
  }, [catalogItems, catalogQuery]);

  const isManual = prefs.selectionMode === 'manual';

  const handleToggleItem = (key: string) => {
    if (isManual) {
      const next = new Set(prefs.selectedKeys);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      update({ selectedKeys: Array.from(next) });
    } else {
      const next = new Set(prefs.hiddenKeys);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      update({ hiddenKeys: Array.from(next) });
    }
  };

  const handleSelectAllFiltered = () => {
    const next = new Set(prefs.selectedKeys);
    for (const item of filteredItems) next.add(item.key);
    update({ selectedKeys: Array.from(next) });
  };

  const handleClearAllFiltered = () => {
    if (groupFilter === 'all' && !searchQuery.trim()) {
      update({ selectedKeys: [] });
      return;
    }
    const removeSet = new Set(filteredItems.map((i) => i.key));
    update({
      selectedKeys: prefs.selectedKeys.filter((k) => !removeSet.has(k)),
    });
  };

  const handleAddFromCatalog = (cat: CatalogSlimItem) => {
    const key = makeJejakNormKey(cat.title);
    if (!key) return;
    const nextPinned = prefs.pinnedItems.some((p) => p.key === key)
      ? prefs.pinnedItems
      : [
          ...prefs.pinnedItems,
          {
            key,
            title: cat.title,
            group: categoryToJejakGroup(cat.category),
            category: cat.category,
            coverImage: cat.coverImage,
          },
        ];
    const nextSelected = Array.from(new Set([...prefs.selectedKeys, key]));
    const nextHidden = prefs.hiddenKeys.filter((k) => k !== key);
    update({
      pinnedItems: nextPinned,
      selectedKeys: nextSelected,
      hiddenKeys: nextHidden,
    });
    setCatalogQuery('');
  };

  const handleRemovePinned = (key: string, e: React.MouseEvent) => {
    e.stopPropagation();
    update({
      pinnedItems: prefs.pinnedItems.filter((p) => p.key !== key),
      selectedKeys: prefs.selectedKeys.filter((k) => k !== key),
    });
  };

  const groupCounts = useMemo(() => {
    const c: Record<JejakMediaGroupKey, number> = {
      novel: 0,
      anime: 0,
      manga: 0,
      other: 0,
    };
    for (const item of allMediaItems) c[item.group] += 1;
    return c;
  }, [allMediaItems]);

  const renderToggleRow = (
    key: keyof Pick<
      JejakImmersionPrefs,
      | 'showNovel'
      | 'showAnime'
      | 'showManga'
      | 'showOther'
      | 'showFeed'
      | 'onlyCompleted'
    >,
    label: string,
    desc: string
  ) => {
    const checked = prefs[key];
    return (
      <button
        key={key}
        type="button"
        role="switch"
        aria-checked={checked}
        data-testid={`settings-jejak-toggle-${key}`}
        onClick={() => update({ [key]: !checked })}
        className="w-full py-3.5 flex items-center justify-between gap-4 text-left transition cursor-pointer"
        style={{ borderBottom: '1px solid var(--border-subtle, var(--db-border, #333537))' }}
      >
        <div className="min-w-0">
          <div
            className="text-sm font-medium"
            style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
          >
            {label}
          </div>
          <div
            className="text-xs mt-0.5"
            style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
          >
            {desc}
          </div>
        </div>
        <span
          aria-hidden="true"
          className="relative w-10 h-5 rounded-full shrink-0 inline-flex items-center transition-colors"
          style={{
            backgroundColor: checked
              ? 'var(--accent, var(--db-accent, #a8c7fa))'
              : 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
            border: '1px solid var(--border-subtle, var(--db-border, #333537))',
          }}
        >
          <span
            className="block w-3.5 h-3.5 rounded-full transition-transform"
            style={{
              backgroundColor: checked
                ? 'var(--accent-on, var(--db-accent-contrast, #062e6f))'
                : 'var(--text-primary, var(--db-ink, #e3e3e3))',
              transform: checked ? 'translateX(20px)' : 'translateX(3px)',
            }}
          />
        </span>
      </button>
    );
  };

  return (
    <div
      data-testid="settings-jejak-section"
      className={embedded ? 'space-y-5' : 'space-y-5'}
    >
      {/* Header */}
      {!embedded && (
        <div className="space-y-1">
          <h2 className="db-section-title">Jejak Immersion (Profil)</h2>
          <p className="db-muted">
            Atur otomatis atau pilih persis Anime, Novel, Manga, &amp; media yang tampil di profilmu.
          </p>
        </div>
      )}
      {embedded && (
        <p className="db-muted">
          Atur otomatis atau pilih persis Anime, Novel, Manga, &amp; media yang tampil di profilmu.
          Semua pilihan tersimpan otomatis.
        </p>
      )}

      {/* Mode Pemilihan Judul (self-contained segmented control) */}
      <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div
            className="text-xs font-semibold"
            style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
          >
            Mode pemilihan judul
          </div>
          <p
            className="text-xs mt-0.5"
            style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
          >
            {isManual
              ? 'Centang persis Anime, Novel, atau Manga yang ingin dipajang di profil.'
              : 'Tampilkan semua media nyata sesuai kategori & filter spam otomatis.'}
          </p>
        </div>
        <div
          className="inline-flex items-center gap-1 p-1 rounded-lg border shrink-0"
          role="group"
          aria-label="Mode pemilihan judul"
          style={{
            backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          }}
        >
          <button
            type="button"
            data-testid="settings-jejak-mode-auto"
            data-active={!isManual ? 'true' : undefined}
            onClick={() => update({ selectionMode: 'auto' })}
            className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer"
            style={
              !isManual
                ? {
                    backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                    color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                  }
                : {
                    color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                  }
            }
          >
            Otomatis
          </button>
          <button
            type="button"
            data-testid="settings-jejak-mode-manual"
            data-active={isManual ? 'true' : undefined}
            onClick={() => update({ selectionMode: 'manual' })}
            className="px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer"
            style={
              isManual
                ? {
                    backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                    color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                  }
                : {
                    color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                  }
            }
          >
            Manual
          </button>
        </div>
      </div>

      {/* Quiet spam filter note */}
      {spamFilteredCount > 0 && (
        <div
          data-testid="settings-jejak-spam-count"
          className="text-xs py-2 border-b"
          style={{
            color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          }}
        >
          <strong style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}>
            {spamFilteredCount}
          </strong>{' '}
          log aplikasi/browser disembunyikan otomatis supaya profil tetap bersih.
        </div>
      )}

      {/* Auto Category Toggles (flat hairline rows) */}
      {!isManual && (
        <div style={{ borderTop: '1px solid var(--border-subtle, var(--db-border, #333537))' }}>
          {AUTO_TOGGLE_ITEMS.map((item) =>
            renderToggleRow(item.key, item.label, item.desc)
          )}
        </div>
      )}

      {/* Manual Catalog Pin Search */}
      {isManual && (
        <div className="space-y-2.5">
          <div>
            <div
              className="text-xs font-semibold"
              style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
            >
              Tambah judul dari katalog
            </div>
            <div
              className="text-xs mt-0.5"
              style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
            >
              Cari judul Anime, Manga, atau Light Novel meski belum tercatat di riwayat log.
            </div>
          </div>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
            />
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder="Ketik judul anime / novel / manga..."
              data-testid="settings-jejak-catalog-search"
              className="w-full pl-8 pr-3 py-2 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
              style={{
                backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
              }}
            />
          </div>
          {catalogQuery.trim().length >= 2 && (
            <div
              className="max-h-56 overflow-y-auto"
              style={{ borderTop: '1px solid var(--db-border)' }}
            >
              {catalogMatches.length === 0 ? (
                <p className="db-muted py-3">
                  Tidak ada judul cocok di katalog.
                </p>
              ) : (
                catalogMatches.map((cat) => {
                  const key = makeJejakNormKey(cat.title);
                  const alreadyAdded =
                    prefs.selectedKeys.includes(key) &&
                    (pinnedKeySet.has(key) ||
                      allMediaItems.some((m) => m.key === key));
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-testid={`settings-jejak-catalog-add-${cat.id}`}
                      onClick={() => handleAddFromCatalog(cat)}
                      className="w-full py-2.5 flex items-center gap-3 text-left cursor-pointer transition hover:bg-[var(--db-surface-subtle)] px-1"
                      style={{ borderBottom: '1px solid var(--db-border)' }}
                    >
                      <MediaCover
                        title={cat.title}
                        category={cat.category}
                        coverImage={cat.coverImage}
                        className="w-7 h-10 rounded-[4px] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-xs font-semibold truncate"
                          style={{ color: 'var(--db-ink)' }}
                        >
                          {cat.title}
                        </div>
                        <div className="db-faint">
                          {getCategoryMeta(cat.category).shortLabel}
                        </div>
                      </div>
                      <span className="db-btn-outline !h-7 !px-2.5 shrink-0">
                        {alreadyAdded ? (
                          <>
                            <Check className="w-3 h-3" /> Ditambahkan
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" /> Tambah
                          </>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Per-title Picker */}
      <div className="space-y-3 pt-2">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="text-xs font-semibold" style={{ color: 'var(--db-ink)' }}>
              {isManual
                ? `Judul yang ditampilkan (${prefs.selectedKeys.length} dipilih)`
                : 'Sembunyikan / tampilkan judul tertentu'}
            </div>
            <div className="db-muted">
              {isManual
                ? 'Hanya judul yang dicentang yang muncul di profil.'
                : 'Klik judul untuk menyembunyikannya dari tampilan otomatis.'}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {isManual ? (
              <>
                <button
                  type="button"
                  data-testid="settings-jejak-select-all"
                  onClick={handleSelectAllFiltered}
                  className="db-btn-text"
                >
                  Pilih semua
                </button>
                <button
                  type="button"
                  data-testid="settings-jejak-clear-all"
                  onClick={handleClearAllFiltered}
                  className="db-btn-text"
                >
                  Hapus semua
                </button>
              </>
            ) : (
              prefs.hiddenKeys.length > 0 && (
                <button
                  type="button"
                  data-testid="settings-jejak-unhide-all"
                  onClick={() => update({ hiddenKeys: [] })}
                  className="db-btn-text"
                >
                  Tampilkan semua ({prefs.hiddenKeys.length})
                </button>
              )
            )}
          </div>
        </div>

        {/* Search + Spaced Filter Chips */}
        <div className="space-y-1">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul di daftar..."
              data-testid="settings-jejak-search"
              className="w-full pl-8 pr-3 py-2 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
              style={{
                backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
              }}
            />
          </div>

          <div
            className="flex items-center gap-2 flex-wrap my-3"
            role="tablist"
            aria-label="Filter kategori judul"
          >
            <button
              type="button"
              role="tab"
              aria-selected={groupFilter === 'all'}
              data-active={groupFilter === 'all' ? 'true' : undefined}
              onClick={() => setGroupFilter('all')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer"
              style={
                groupFilter === 'all'
                  ? {
                      backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
                      color: 'var(--accent, var(--db-accent, #a8c7fa))',
                    }
                  : {
                      color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                    }
              }
            >
              Semua ({allMediaItems.length})
            </button>
            {GROUP_ORDER.filter((g) => groupCounts[g] > 0).map((g) => {
              const active = groupFilter === g;
              return (
                <button
                  key={g}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-active={active ? 'true' : undefined}
                  onClick={() => setGroupFilter(g)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
                          color: 'var(--accent, var(--db-accent, #a8c7fa))',
                        }
                      : {
                          color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                        }
                  }
                >
                  {GROUP_META[g].short} ({groupCounts[g]})
                </button>
              );
            })}
          </div>
        </div>

        {/* Grouped Flat Checklist */}
        {loadingMedia && allMediaItems.length === 0 ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 rounded-[6px] animate-pulse"
                style={{ backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))' }}
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <p
            className="text-xs py-6 text-center"
            style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
          >
            {allMediaItems.length === 0
              ? 'Belum ada media terdeteksi dari Library atau riwayat log. Kamu bisa menambahkan judul dari katalog di mode Manual.'
              : 'Tidak ada judul yang cocok dengan pencarian.'}
          </p>
        ) : (
          <div className="space-y-4 max-h-96 overflow-y-auto pr-1 pb-3">
            {GROUP_ORDER.map((g) => {
              const items = groupedItems[g];
              if (items.length === 0) return null;
              return (
                <div key={g}>
                  <div className="flex items-center justify-between py-1.5">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                    >
                      {GROUP_META[g].label}
                    </span>
                    <span
                      className="text-xs tabular-nums"
                      style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                    >
                      {items.length}
                    </span>
                  </div>
                  <div style={{ borderTop: '1px solid var(--border-subtle, var(--db-border, #333537))' }}>
                    {items.map((item) => {
                      const active = isManual
                        ? selectedSet.has(item.key)
                        : !hiddenSet.has(item.key);
                      const isPinned = pinnedKeySet.has(item.key);
                      return (
                        <div
                          key={item.key}
                          role="checkbox"
                          aria-checked={active}
                          tabIndex={0}
                          data-testid={`settings-jejak-item-${item.key}`}
                          onClick={() => handleToggleItem(item.key)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleToggleItem(item.key);
                            }
                          }}
                          className={`py-2.5 px-1 flex items-center gap-3 text-left transition cursor-pointer hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] ${
                            active ? 'opacity-100' : 'opacity-55 hover:opacity-100'
                          }`}
                          style={{ borderBottom: '1px solid var(--border-subtle, var(--db-border, #333537))' }}
                        >
                          <span
                            className="w-4 h-4 rounded-[4px] flex items-center justify-center shrink-0 transition"
                            style={
                              active
                                ? {
                                    backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                                    border: '1px solid var(--accent, var(--db-accent, #a8c7fa))',
                                    color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                                  }
                                : {
                                    backgroundColor: 'transparent',
                                    border: '1px solid var(--border-subtle, var(--db-border, #333537))',
                                    color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))',
                                  }
                            }
                          >
                            {active ? (
                              <Check className="w-3 h-3 stroke-[2.75]" />
                            ) : !isManual ? (
                              <EyeOff className="w-2.5 h-2.5" />
                            ) : null}
                          </span>
                          <MediaCover
                            title={item.title}
                            category={item.category}
                            coverImage={item.coverImage}
                            source={item.sampleNotes}
                            className="w-7 h-10 rounded-[4px] shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-xs font-medium truncate"
                              style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                            >
                              {item.title}
                            </div>
                            <div
                              className="text-[11px] truncate tabular-nums"
                              style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                            >
                              {formatCompactMeta(item)}
                            </div>
                          </div>
                          {isPinned && (
                            <button
                              type="button"
                              title="Hapus dari daftar tambahan"
                              aria-label={`Hapus ${item.title}`}
                              onClick={(e) => handleRemovePinned(item.key, e)}
                              className="p-1 rounded-md hover:bg-[var(--bg-elevated,var(--db-surface-subtle))] shrink-0 cursor-pointer"
                              style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Feed Post & Limit */}
      <div style={{ borderTop: '1px solid var(--border-subtle, var(--db-border, #333537))' }}>
        {renderToggleRow(
          'showFeed',
          'Feed Post',
          'Screenshot sesi yang kamu upload di tab Feed.'
        )}

        <div className="py-3.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div
              className="text-sm font-medium"
              style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
            >
              Maksimal judul per kategori
            </div>
            <div
              className="text-xs mt-0.5"
              style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
            >
              Supaya tiap rak di profil tetap ringkas dan tidak memanjang ke bawah.
            </div>
          </div>
          <div
            className="inline-flex items-center gap-1 p-1 rounded-lg border shrink-0"
            role="group"
            aria-label="Maksimal judul per kategori"
            style={{
              backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            }}
          >
            {(
              [
                { value: 5, label: '5' },
                { value: 10, label: '10' },
                { value: 0, label: 'Semua' },
              ] as const
            ).map((opt) => {
              const active = prefs.maxItemsPerGroup === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`settings-jejak-limit-${opt.value}`}
                  data-active={active ? 'true' : undefined}
                  onClick={() => update({ maxItemsPerGroup: opt.value })}
                  className="px-2.5 py-1 rounded-md text-xs font-medium tabular-nums transition-colors cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                          color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                        }
                      : {
                          color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                        }
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
