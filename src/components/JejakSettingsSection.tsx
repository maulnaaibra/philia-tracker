import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Clapperboard,
  Compass,
  EyeOff,
  Film,
  LayoutGrid,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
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
    desc: 'Secara default dimatikan agar log non-seri tidak bikin penuh profil.',
  },
  {
    key: 'onlyCompleted',
    label: 'Hanya Tampilkan yang Sudah Tamat / Selesai',
    desc: 'Sembunyikan media yang masih berjalan di bagian Jejak Immersion profil.',
  },
];

const GROUP_ORDER: JejakMediaGroupKey[] = ['novel', 'anime', 'manga', 'other'];

const GROUP_META: Record<
  JejakMediaGroupKey,
  {
    label: string;
    short: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  novel: { label: 'Novel & Buku', short: 'Novel', icon: BookOpen },
  anime: { label: 'Anime', short: 'Anime', icon: Clapperboard },
  manga: { label: 'Manga', short: 'Manga', icon: Compass },
  other: { label: 'Media Lainnya', short: 'Lainnya', icon: Film },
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
        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 flex items-center justify-between gap-3 text-left transition cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900">{label}</div>
          <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
            {desc}
          </div>
        </div>
        <span
          className={`w-10 h-5.5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
            checked ? 'bg-rose-600 justify-end' : 'bg-slate-300 justify-start'
          }`}
        >
          <span className="w-4.5 h-4.5 rounded-full bg-white shadow-sm block" />
        </span>
      </button>
    );
  };

  return (
    <div
      data-testid="settings-jejak-section"
      className={embedded ? 'space-y-4' : 'card-pro p-6 space-y-5'}
    >
      {/* Header */}
      {!embedded && (
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-500 shrink-0">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-slate-900">
              Tampilan Jejak Immersion (Profil)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Atur otomatis atau pilih persis <b>Anime</b>, <b>Novel</b>,{' '}
              <b>Manga</b>, &amp; media mana saja yang tampil di profilmu.
            </p>
          </div>
        </div>
      )}
      {embedded && (
        <p className="text-xs text-slate-500 leading-relaxed">
          Atur otomatis atau pilih persis <b>Anime</b>, <b>Novel</b>,{' '}
          <b>Manga</b>, &amp; media mana saja yang mau ditampilkan di profilmu.
          Semua pilihan langsung tersimpan otomatis.
        </p>
      )}

      {/* Mode Pemilihan Judul */}
      <div className="space-y-2">
        <div className="text-xs font-bold text-slate-900">
          Mode Pemilihan Judul
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="settings-jejak-mode-auto"
            onClick={() => update({ selectionMode: 'auto' })}
            className={`px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
              !isManual
                ? 'bg-rose-50 border-rose-400 text-rose-900'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
            }`}
          >
            <Sparkles
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                !isManual ? 'text-rose-600' : 'text-slate-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold">Otomatis</div>
              <div className="text-[11px] opacity-80 leading-snug mt-0.5">
                Tampilkan semua media nyata sesuai kategori &amp; filter spam
                otomatis.
              </div>
            </div>
          </button>

          <button
            type="button"
            data-testid="settings-jejak-mode-manual"
            onClick={() => update({ selectionMode: 'manual' })}
            className={`px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer flex items-start gap-2.5 ${
              isManual
                ? 'bg-rose-50 border-rose-400 text-rose-900'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
            }`}
          >
            <Check
              className={`w-4 h-4 mt-0.5 shrink-0 ${
                isManual ? 'text-rose-600' : 'text-slate-400'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-extrabold">Pilih Judul Manual</div>
              <div className="text-[11px] opacity-80 leading-snug mt-0.5">
                Centang persis Anime, Novel, atau Manga yang mau dipajang di
                profil.
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Automatic Spam Filter Notice */}
      {spamFilteredCount > 0 && (
        <div
          data-testid="settings-jejak-spam-count"
          className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5 text-emerald-800"
        >
          <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
          <p className="text-[11px] font-medium leading-snug">
            <b>{spamFilteredCount}</b> log aplikasi/browser (seperti Fushi,
            Chrome, halaman login) disembunyikan otomatis supaya profil tetap
            bersih.
          </p>
        </div>
      )}

      {/* Auto Category Toggles */}
      {!isManual && (
        <div className="space-y-2">
          {AUTO_TOGGLE_ITEMS.map((item) =>
            renderToggleRow(item.key, item.label, item.desc)
          )}
        </div>
      )}

      {/* Manual Catalog Pin Search */}
      {isManual && (
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div>
            <div className="text-xs font-bold text-slate-900">
              + Tambah Judul dari Katalog
            </div>
            <div className="text-[11px] text-slate-500">
              Cari judul Anime, Manga, atau Light Novel meski belum tercatat di
              riwayat log.
            </div>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder="Ketik judul anime / novel / manga..."
              data-testid="settings-jejak-catalog-search"
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-rose-400"
            />
          </div>
          {catalogQuery.trim().length >= 2 && (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {catalogMatches.length === 0 ? (
                <p className="text-[11px] text-slate-500 px-1 py-1">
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
                      className="w-full px-2.5 py-2 rounded-lg bg-white border border-slate-200 hover:border-rose-300 flex items-center gap-2.5 text-left transition cursor-pointer"
                    >
                      <MediaCover
                        title={cat.title}
                        category={cat.category}
                        coverImage={cat.coverImage}
                        className="w-7 h-10 rounded-md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {cat.title}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {getCategoryMeta(cat.category).shortLabel}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-1 rounded-md text-[10.5px] font-bold inline-flex items-center gap-1 shrink-0 ${
                          alreadyAdded
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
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
      <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <div className="text-xs font-bold text-slate-900">
              {isManual
                ? `Judul yang Ditampilkan (${prefs.selectedKeys.length} dipilih)`
                : 'Sembunyikan / Tampilkan Judul Tertentu'}
            </div>
            <div className="text-[11px] text-slate-500">
              {isManual
                ? 'Hanya judul yang dicentang yang akan muncul di profil.'
                : 'Klik judul untuk menyembunyikannya dari tampilan otomatis.'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {isManual ? (
              <>
                <button
                  type="button"
                  data-testid="settings-jejak-select-all"
                  onClick={handleSelectAllFiltered}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  data-testid="settings-jejak-clear-all"
                  onClick={handleClearAllFiltered}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  Hapus Semua
                </button>
              </>
            ) : (
              prefs.hiddenKeys.length > 0 && (
                <button
                  type="button"
                  data-testid="settings-jejak-unhide-all"
                  onClick={() => update({ hiddenKeys: [] })}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-rose-600 cursor-pointer"
                >
                  Tampilkan Semua ({prefs.hiddenKeys.length})
                </button>
              )
            )}
          </div>
        </div>

        {/* Search + Group Pills */}
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari judul di daftar..."
              data-testid="settings-jejak-search"
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-rose-400"
            />
          </div>
          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              onClick={() => setGroupFilter('all')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                groupFilter === 'all'
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300'
              }`}
            >
              Semua ({allMediaItems.length})
            </button>
            {GROUP_ORDER.filter((g) => groupCounts[g] > 0).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  groupFilter === g
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300'
                }`}
              >
                {GROUP_META[g].short} ({groupCounts[g]})
              </button>
            ))}
          </div>
        </div>

        {/* Grouped Checklist */}
        {loadingMedia && allMediaItems.length === 0 ? (
          <div className="space-y-2 py-2">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-12 rounded-lg bg-slate-200/70 animate-pulse"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-white p-4 text-center text-[11px] text-slate-500">
            {allMediaItems.length === 0
              ? 'Belum ada media terdeteksi dari Library atau riwayat log. Kamu bisa menambahkan judul dari Katalog di mode Pilih Judul Manual.'
              : 'Tidak ada judul yang cocok dengan pencarian.'}
          </div>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-0.5">
            {GROUP_ORDER.map((g) => {
              const items = groupedItems[g];
              if (items.length === 0) return null;
              const Icon = GROUP_META[g].icon;
              return (
                <div key={g} className="space-y-1.5">
                  <div className="flex items-center gap-1.5 px-1">
                    <Icon className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    <span className="text-[11px] font-extrabold text-slate-700">
                      {GROUP_META[g].label}
                    </span>
                    <span className="text-[10.5px] font-mono text-slate-400">
                      {items.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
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
                          className={`px-2.5 py-2 rounded-lg border flex items-center gap-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'bg-white border-rose-300'
                              : 'bg-slate-50 border-slate-200 opacity-65 hover:opacity-100'
                          }`}
                        >
                          <span
                            className={`w-4.5 h-4.5 rounded-md border flex items-center justify-center shrink-0 transition ${
                              active
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'bg-white border-slate-300 text-slate-400'
                            }`}
                          >
                            {active ? (
                              <Check className="w-3 h-3 stroke-[3]" />
                            ) : !isManual ? (
                              <EyeOff className="w-2.5 h-2.5" />
                            ) : null}
                          </span>
                          <MediaCover
                            title={item.title}
                            category={item.category}
                            coverImage={item.coverImage}
                            source={item.sampleNotes}
                            className="w-7 h-10 rounded-md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[11.5px] font-bold text-slate-900 truncate">
                              {item.title}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {formatCompactMeta(item)}
                            </div>
                          </div>
                          {isPinned && (
                            <button
                              type="button"
                              title="Hapus dari daftar tambahan"
                              onClick={(e) => handleRemovePinned(item.key, e)}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer shrink-0"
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
      <div className="space-y-2">
        {renderToggleRow(
          'showFeed',
          'Feed Post',
          'Screenshot sesi yang kamu upload di tab Feed.'
        )}

        <div className="px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs font-bold text-slate-900">
              Maksimal Judul per Kategori
            </div>
            <div className="text-[11px] text-slate-500">
              Supaya tiap rak di profil tetap ringkas dan tidak memanjang ke
              bawah.
            </div>
          </div>
          <div className="flex items-center gap-1.5">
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
                  onClick={() => update({ maxItemsPerGroup: opt.value })}
                  className={`px-3 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-rose-600 border-rose-500 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-rose-300'
                  }`}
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
