import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Globe,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { SuwayomiBrowser } from './SuwayomiBrowser';
import { useI18n } from '../lib/i18n';
import {
  DEFAULT_SOURCE_REPOS,
  fetchMangaDexChapters,
  fetchMangaDexPages,
  fetchMangaDexPopular,
  fetchRepoExtensions,
  loadSourceRepos,
  normalizeRepoUrl,
  isSafeRepoUrl,
  resetSourceRepos,
  saveSourceRepos,
  searchAniListAnime,
  searchMangaDex,
  type AnimeResult,
  type MangaChapter,
  type MangaResult,
  type RepoExtension,
  type SourceRepo,
} from '../lib/browseCatalog';

type BrowseTab = 'manga' | 'anime' | 'novel' | 'extension';

const NOVEL_LINKS = [
  { label: 'Epub.moe', url: 'https://epub.moe', note: 'Novel & light novel Jepang' },
  { label: 'Yatsu Reader', url: 'https://yatsu.moe', note: 'Web reader novel' },
  { label: 'Aozora Bunko', url: 'https://www.aozora.gr.jp', note: 'Novel klasik domain publik' },
  { label: 'Syosetu', url: 'https://syosetu.com', note: 'Web novel Jepang' },
];

export const BrowseSection: React.FC = () => {
  const { t } = useI18n();
  const [tab, setTab] = useState<BrowseTab>('manga');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [mangaResults, setMangaResults] = useState<MangaResult[]>([]);
  const [animeResults, setAnimeResults] = useState<AnimeResult[]>([]);

  const [selectedManga, setSelectedManga] = useState<MangaResult | null>(null);
  const [chapters, setChapters] = useState<MangaChapter[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [reader, setReader] = useState<{ title: string; pages: string[] } | null>(
    null
  );
  const [readerLoading, setReaderLoading] = useState(false);

  const [repos, setRepos] = useState<SourceRepo[]>(() => loadSourceRepos());
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [loadedRepo, setLoadedRepo] = useState<Record<string, RepoExtension[]>>(
    {}
  );
  const [repoBusy, setRepoBusy] = useState<string | null>(null);
  const [newRepoUrl, setNewRepoUrl] = useState('');
  const [newRepoName, setNewRepoName] = useState('');
  const [newRepoKind, setNewRepoKind] = useState<SourceRepo['kind']>('mixed');

  const loadPopular = async () => {
    setLoading(true);
    setError('');
    try {
      const items = await fetchMangaDexPopular(18);
      setMangaResults(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat MangaDex.');
    } finally {
      setLoading(false);
    }
  };

  const runSearch = async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'manga') {
        setMangaResults(await searchMangaDex(query, 24));
      } else if (tab === 'anime') {
        setAnimeResults(await searchAniListAnime(query, 24));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pencarian gagal.');
    } finally {
      setLoading(false);
    }
  };

  const openManga = async (item: MangaResult) => {
    setSelectedManga(item);
    setChapters([]);
    setChaptersLoading(true);
    try {
      setChapters(await fetchMangaDexChapters(item.id, 'id'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat chapter.');
    } finally {
      setChaptersLoading(false);
    }
  };

  const openChapter = async (chapter: MangaChapter, mangaTitle: string) => {
    setReaderLoading(true);
    try {
      const { pages } = await fetchMangaDexPages(chapter.id);
      setReader({
        title: `${mangaTitle} — Ch. ${chapter.chapter}`,
        pages,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memuat halaman.');
    } finally {
      setReaderLoading(false);
    }
  };

  const persistRepos = (next: SourceRepo[]) => {
    setRepos(next);
    saveSourceRepos(next);
  };

  const addRepo = () => {
    const url = normalizeRepoUrl(newRepoUrl);
    if (!url) {
      toast.error('Masukkan URL repo dulu.');
      return;
    }
    const safety = isSafeRepoUrl(url);
    if (!safety.ok) {
      toast.error(safety.reason || 'URL repo tidak aman.');
      return;
    }
    if (repos.some((r) => normalizeRepoUrl(r.url) === url)) {
      toast.error('Repo ini sudah ada di daftar.');
      return;
    }
    const repo: SourceRepo = {
      id: `custom-${Date.now().toString(36)}`,
      name: newRepoName.trim() || 'Repo manual',
      url,
      kind: newRepoKind,
      builtin: false,
    };
    persistRepos([...repos, repo]);
    setNewRepoUrl('');
    setNewRepoName('');
    toast.success('Repo ditambahkan.');
  };

  const removeRepo = (id: string) => {
    persistRepos(repos.filter((r) => r.id !== id));
    setLoadedRepo((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const restoreDefaults = () => {
    const next = resetSourceRepos();
    setRepos(next);
    setLoadedRepo({});
    toast.success('Repo bawaan dipulihkan.');
  };

  const loadRepo = async (repo: SourceRepo) => {
    setRepoBusy(repo.id);
    try {
      const list = await fetchRepoExtensions(repo.url);
      setLoadedRepo((prev) => ({ ...prev, [repo.id]: list }));
      toast.success(`${repo.name}: ${list.length} extension ditemukan.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Repo gagal dimuat.');
    } finally {
      setRepoBusy(null);
    }
  };

  const repoCount = useMemo(() => repos.length, [repos]);

  if (reader) {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/95 overflow-y-auto">
        <div className="sticky top-0 z-10 bg-slate-950/90 backdrop-blur border-b border-white/10 px-4 py-3 flex items-center justify-between gap-3">
          <div className="text-white font-bold text-sm truncate">
            {reader.title}
          </div>
          <button
            type="button"
            onClick={() => setReader(null)}
            className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <X className="w-4 h-4" />
            Tutup
          </button>
        </div>
        <div className="max-w-3xl mx-auto p-3 space-y-2">
          {reader.pages.map((src, idx) => (
            <img
              key={`${src}-${idx}`}
              src={src}
              alt={`Halaman ${idx + 1}`}
              loading="lazy"
              className="w-full rounded-lg bg-white"
              referrerPolicy="no-referrer"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card-pro p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 text-white flex items-center justify-center shadow-md shadow-rose-500/20 shrink-0">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              {t('browse.title')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Manga, anime, dan novel langsung dari web — plus kelola repo
              extension (bawaan atau tambah manual).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSourcesOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 hover:text-rose-700 inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            {t('browse.manageSources', { count: repoCount })}
          </button>
          <button
            type="button"
            onClick={() => void loadPopular()}
            disabled={loading}
            className="btn-crimson px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      <div className="card-pro p-2 flex flex-col sm:flex-row sm:items-center gap-2 justify-between">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200">
          {(
            [
              { id: 'manga', label: t('browse.tabManga'), icon: BookOpen },
              { id: 'anime', label: t('browse.tabAnime'), icon: Tv },
              { id: 'novel', label: t('browse.tabNovel'), icon: BookOpen },
              { id: 'extension', label: t('browse.tabExtension'), icon: Globe },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSelectedManga(null);
                  setError('');
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab !== 'novel' && tab !== 'extension' && (
          <form
            className="flex items-center gap-1.5 w-full sm:w-auto"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <div className="relative flex-1 sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  tab === 'manga'
                    ? t('browse.searchManga')
                    : t('browse.searchAnime')
                }
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-rose-600 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
            >
              Cari
            </button>
          </form>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <a
            href={tab === 'anime' ? 'https://myanimelist.net' : 'https://mangadex.org'}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-rose-700 hover:underline inline-flex items-center gap-1"
          >
            Buka situs sumber <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {tab === 'manga' &&
        (selectedManga ? (
          <div className="card-pro p-5 space-y-4">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => setSelectedManga(null)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                aria-label="Kembali"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <h3 className="font-extrabold text-sm text-slate-900">
                  {selectedManga.title}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {selectedManga.year || '-'} • {selectedManga.status || 'unknown'}{' '}
                  • {selectedManga.originalLanguage.toUpperCase()}
                </p>
              </div>
            </div>

            {selectedManga.description && (
              <p className="text-xs text-slate-600 leading-relaxed line-clamp-4">
                {selectedManga.description}
              </p>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-700">
                  {t('browse.chapters', { count: chapters.length })}
                </h4>
                <span className="text-[10px] font-mono text-slate-400">
                  Bahasa Indonesia / English
                </span>
              </div>
              {chaptersLoading ? (
                <div className="p-6 text-center">
                  <Loader2 className="w-5 h-5 mx-auto animate-spin text-rose-600" />
                </div>
              ) : chapters.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                  {t('browse.noChapters')}
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {chapters.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        void openChapter(ch, selectedManga.title)
                      }
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 hover:bg-rose-50/70 text-left cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        Ch. {ch.chapter}
                        {ch.title ? ` — ${ch.title}` : ''}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {ch.lang.toUpperCase()} • {ch.pages} hal
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {mangaResults.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => void openManga(item)}
                className="card-pro p-3 flex gap-3 text-left hover:border-rose-300 transition cursor-pointer"
              >
                <div className="w-16 h-24 rounded-lg overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center">
                  {item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <ImageOff className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-slate-900 line-clamp-2">
                    {item.title}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {item.year || '-'} • {item.status || 'unknown'}
                  </div>
                  <div className="text-[10px] text-slate-400 line-clamp-2">
                    {item.tags.join(' • ')}
                  </div>
                </div>
              </button>
            ))}
            {!loading && mangaResults.length === 0 && (
              <div className="sm:col-span-2 xl:col-span-3 p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                {t('browse.noResult')}
              </div>
            )}
          </div>
        ))}

      {tab === 'anime' && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {animeResults.map((item) => (
            <div key={item.id} className="card-pro p-3 space-y-2">
              <div className="flex gap-3">
                <div className="w-16 h-24 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-slate-900 line-clamp-2">
                    {item.title}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {item.type} • {item.year || '-'} • ⭐ {item.score ?? '-'}
                  </div>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] font-bold text-rose-600 hover:underline inline-flex items-center gap-1"
                  >
                    MyAnimeList <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
              {item.youtubeId && (
                <div className="aspect-video rounded-lg overflow-hidden bg-slate-900">
                  <iframe
                    src={`https://www.youtube.com/embed/${item.youtubeId}`}
                    title={`Trailer ${item.title}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full"
                  />
                </div>
              )}
            </div>
          ))}
          {!loading && animeResults.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3 p-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
              {t('browse.searchNovel')}
            </div>
          )}
        </div>
      )}

      {tab === 'extension' && <SuwayomiBrowser />}

      {tab === 'novel' && (
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-2">
            {NOVEL_LINKS.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="card-pro p-3 hover:border-rose-300 transition"
              >
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  {link.label}
                  <ExternalLink className="w-3 h-3 text-rose-500" />
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {link.note}
                </div>
              </a>
            ))}
          </div>
          <div className="card-pro p-4 text-xs text-slate-600 leading-relaxed">
            Novel lewat extension APK butuh host seperti <strong>Suwayomi</strong>{' '}
            atau <strong>Fushi</strong>. Source novel (mis. ReadNovelFull) ada di
            repo <strong>Keiyoushi</strong> yang sudah terpasang di{' '}
            <strong>Kelola Sumber</strong>. Untuk novel Jepang berformat EPUB,
            kamu juga bisa buka lewat <strong>Library</strong> (reader bawaan).
          </div>
        </div>
      )}

      {(readerLoading || chaptersLoading) && (
        <div className="fixed bottom-4 right-4 z-40 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-2 shadow-lg">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          Memuat...
        </div>
      )}

      {sourcesOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm"
            onClick={() => setSourcesOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto card-pro p-5 sm:p-6 space-y-4 animate-scale-in rounded-b-none sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Kelola Sumber Extension
                </h3>
                <p className="text-[11px] text-slate-500">
                  Repo bawaan bisa dihapus, atau tambah repo manual dari link
                  GitHub.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSourcesOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {repos.map((repo) => {
                const list = loadedRepo[repo.id];
                return (
                  <div
                    key={repo.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">
                            {repo.name}
                          </span>
                          <span className="px-1.5 py-0.2 rounded bg-white border border-slate-200 text-[9px] font-bold text-slate-500 uppercase">
                            {repo.kind}
                          </span>
                          {repo.builtin && (
                            <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200 text-[9px] font-bold text-rose-700 uppercase">
                              Bawaan
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 truncate">
                          {repo.url}
                        </div>
                        {repo.note && (
                          <div className="text-[10px] text-slate-400">
                            {repo.note}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void loadRepo(repo)}
                          disabled={repoBusy === repo.id}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-[10px] font-bold text-slate-700 inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                        >
                          {repoBusy === repo.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          Muat
                        </button>
                        <button
                          type="button"
                          onClick={() => removeRepo(repo.id)}
                          className="p-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-slate-500 cursor-pointer"
                          aria-label={`Hapus ${repo.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {list && (
                      <div className="max-h-40 overflow-y-auto rounded-lg bg-white border border-slate-200 divide-y divide-slate-100">
                        {list.slice(0, 200).map((ext) => (
                          <div
                            key={ext.pkg}
                            className="px-2.5 py-1.5 flex items-center justify-between gap-2"
                          >
                            <span className="text-[11px] font-medium text-slate-800 truncate">
                              {ext.name}
                            </span>
                            <span className="text-[9px] font-mono text-slate-400 shrink-0">
                              {ext.lang} • v{ext.version}
                            </span>
                          </div>
                        ))}
                        {list.length > 200 && (
                          <div className="px-2.5 py-1.5 text-[10px] text-slate-500">
                            +{list.length - 200} extension lainnya
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {repos.length === 0 && (
                <div className="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                  Semua repo sudah dihapus.
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-bold text-slate-700">
                Tambah repo manual
              </div>
              <div className="grid sm:grid-cols-[1fr_160px_auto] gap-2">
                <input
                  type="url"
                  value={newRepoUrl}
                  onChange={(e) => setNewRepoUrl(e.target.value)}
                  placeholder="https://github.com/user/repo/raw/main/index.min.json"
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                />
                <input
                  type="text"
                  value={newRepoName}
                  onChange={(e) => setNewRepoName(e.target.value)}
                  placeholder="Nama repo (opsional)"
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                />
                <button
                  type="button"
                  onClick={addRepo}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <select
                  value={newRepoKind}
                  onChange={(e) =>
                    setNewRepoKind(e.target.value as SourceRepo['kind'])
                  }
                  className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700"
                >
                  <option value="mixed">Campuran</option>
                  <option value="manga">Manga</option>
                  <option value="anime">Anime</option>
                  <option value="novel">Novel</option>
                </select>
                <button
                  type="button"
                  onClick={restoreDefaults}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Pulihkan bawaan ({DEFAULT_SOURCE_REPOS.length})
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] leading-relaxed text-amber-900">
              Extension berformat APK (Aniyomi/Tachiyomi) tidak bisa dieksekusi
              langsung di browser. Untuk memutar sumber dari extension, butuh
              host seperti <strong>Suwayomi</strong> (manga),{' '}
              <strong>Aniyomi/Fushi</strong> (video), atau <strong>LNReader</strong>{' '}
              (novel). Halaman ini mengelola daftar repo + katalog extension-nya.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
