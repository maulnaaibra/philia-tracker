import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Search,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  copyTextToClipboard,
  getEpubMoeDownloadUrl,
  getEpubMoeReaderUrl,
  searchEpubMoe,
  stripRomajiParenthetical,
  type EpubMoeSearchResult,
} from '../lib/epubMoeSearch';

interface EpubMoeSearchPanelProps {
  title: string;
  romajiTitle?: string;
  id?: string;
}

export const EpubMoeSearchPanel: React.FC<EpubMoeSearchPanelProps> = ({
  title,
  romajiTitle,
  id,
}) => {
  const initialQuery = stripRomajiParenthetical(title);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<EpubMoeSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [downloadingMd5, setDownloadingMd5] = useState<string | null>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  const executeSearch = useCallback(
    async (rawQuery: string) => {
      activeRequestRef.current?.abort();
      const controller = new AbortController();
      activeRequestRef.current = controller;
      const timer = window.setTimeout(() => controller.abort(), 12000);

      const clean = rawQuery.trim();
      if (!clean) {
        setResults([]);
        setTotal(0);
        setError(null);
        setSearching(false);
        window.clearTimeout(timer);
        return;
      }

      setSearching(true);
      setError(null);
      try {
        let data = await searchEpubMoe(clean, controller.signal);
        if (data.results.length === 0) {
          const fallbackQuery = stripRomajiParenthetical(romajiTitle || '');
          if (
            fallbackQuery &&
            fallbackQuery.toLowerCase() !== clean.toLowerCase()
          ) {
            const fallback = await searchEpubMoe(
              fallbackQuery,
              controller.signal
            );
            if (fallback.results.length > 0) {
              data = fallback;
            }
          }
        }
        if (controller.signal.aborted) return;
        setResults(data.results);
        setTotal(data.total);
        setSearchedQuery(clean);
      } catch (err) {
        if (controller.signal.aborted) return;
        setResults([]);
        setTotal(0);
        setError(
          err instanceof Error && /567|403|429/.test(err.message)
            ? `Server epub.moe sedang membatasi akses otomatis (${err.message} — perlindungan TencentEdgeOne). Klik "Salin & Buka Epub.moe" untuk unduh manual di tab browser lalu unggah ke Philia Reader.`
            : err instanceof Error
              ? `Pencarian Epub.moe gagal: ${err.message}`
              : 'Pencarian Epub.moe gagal. Cek koneksi lalu coba lagi.'
        );
      } finally {
        window.clearTimeout(timer);
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    },
    [romajiTitle]
  );

  useEffect(() => {
    setQuery(initialQuery);
    void executeSearch(initialQuery);
    return () => {
      activeRequestRef.current?.abort();
    };
  }, [initialQuery, executeSearch]);

  const handleCopyQuery = async () => {
    const ok = await copyTextToClipboard(query.trim() || initialQuery);
    if (ok) {
      toast.success('Judul disalin!');
    } else {
      toast.error('Gagal menyalin judul.');
    }
  };

  const handleDownload = async (item: EpubMoeSearchResult) => {
    if (downloadingMd5) return;
    const url = getEpubMoeDownloadUrl(item);
    setDownloadingMd5(item.md5);
    try {
      const res = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
      });
      if (!res.ok && res.status !== 206) {
        throw new Error(`HTTP ${res.status}`);
      }
      const blob = await res.blob();
      if (blob.size < 1024) {
        throw new Error('File EPUB kosong / tidak valid.');
      }
      const cd = res.headers.get('content-disposition') || '';
      const utf8Match = cd.match(/filename\*=UTF-8''([^;]+)/i);
      const plainMatch = cd.match(/filename="?([^";]+)"?/i);
      let fileName = `${item.title}.epub`;
      try {
        if (utf8Match?.[1]) {
          fileName = decodeURIComponent(utf8Match[1]);
        } else if (plainMatch?.[1]) {
          fileName = plainMatch[1];
        }
      } catch {
        // keep fallback filename
      }
      if (!/\.epub$/i.test(fileName)) {
        fileName = `${fileName}.epub`;
      }
      fileName = fileName.replace(/[\\/:*?"<>|]/g, '_');
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = fileName;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
      toast.success(`EPUB 「${item.title}」 berhasil diunduh!`);
    } catch {
      // Fallback: biarkan browser membuka tautan download langsung
      // (tetap berguna untuk browser yang memblokir fetch CORS).
      window.location.assign(url);
      toast('Membuka tautan unduhan EPUB...', { icon: '⬇️' });
    } finally {
      setDownloadingMd5(null);
    }
  };

  const visibleResults = results.slice(0, 12);

  return (
    <div
      id={id}
      className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3 text-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-extrabold flex items-center gap-1.5">
            <Download className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Cari &amp; Unduh EPUB (Epub.moe)</span>
          </div>
          <p className="text-[11px] text-white/55 mt-0.5">
            Pencarian langsung di Epub.moe — klik Unduh dan file .EPUB langsung
            terunduh tanpa copy-paste.
          </p>
        </div>
        <a
          href="https://epub.moe/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] font-bold text-rose-300 hover:underline inline-flex items-center gap-1 shrink-0"
        >
          Buka Epub.moe <ExternalLink className="w-3 h-3" />
        </a>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeSearch(query);
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ketik judul / volume EPUB..."
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/30 border border-white/15 text-xs sm:text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-rose-400"
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5 shrink-0"
        >
          {searching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Search className="w-3.5 h-3.5" />
          )}
          <span>Cari</span>
        </button>
        <button
          type="button"
          onClick={() => void handleCopyQuery()}
          title="Salin judul ini"
          className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white/85 text-xs font-bold inline-flex items-center cursor-pointer shrink-0"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
      </form>

      {searching ? (
        <div className="flex items-center gap-2 text-xs text-white/70 py-2">
          <Loader2 className="w-4 h-4 animate-spin text-rose-400" />
          <span>Mencari EPUB di Epub.moe...</span>
        </div>
      ) : error ? (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 space-y-2">
          <p className="text-xs text-rose-200">{error}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void executeSearch(query)}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={async () => {
                await copyTextToClipboard(query.trim() || initialQuery);
                window.open('https://epub.moe/', '_blank', 'noopener,noreferrer');
                toast.success('Judul disalin — tempel di kolom cari Epub.moe lalu unggah file .EPUB ke Philia Reader!');
              }}
              className="px-3 py-1.5 rounded-lg bg-white text-slate-950 hover:bg-slate-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              Salin &amp; Buka Epub.moe <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      ) : results.length === 0 ? (
        <p className="text-xs text-white/60 py-1">
          Tidak ada EPUB yang cocok untuk &ldquo;{searchedQuery || query}
          &rdquo;. Coba kata kunci lain atau buka portal Epub.moe.
        </p>
      ) : (
        <div className="space-y-2">
          <div className="text-[11px] text-white/50 font-mono">
            Menampilkan {visibleResults.length} dari {total} hasil
            {searchedQuery ? ` untuk "${searchedQuery}"` : ''}
          </div>
          <div className="grid sm:grid-cols-2 gap-2 max-h-96 overflow-y-auto pr-1">
            {visibleResults.map((item) => (
              <div
                key={item.md5}
                className="p-2.5 rounded-xl bg-black/25 border border-white/10 flex gap-2.5 items-center"
              >
                <div className="relative w-12 h-16 rounded-lg overflow-hidden bg-white/5 border border-white/10 shrink-0 flex items-center justify-center">
                  <BookOpen className="w-4 h-4 text-white/40" />
                  {item.cover_url && (
                    <img
                      src={item.cover_url}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 w-full h-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div
                    className="text-xs font-bold leading-snug line-clamp-2"
                    title={item.title}
                  >
                    {item.title}
                  </div>
                  {item.author && (
                    <div className="text-[10px] text-white/50 truncate">
                      {item.author}
                    </div>
                  )}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleDownload(item)}
                      disabled={Boolean(downloadingMd5)}
                      className="px-2.5 py-1.5 rounded-lg bg-white text-slate-950 hover:bg-slate-200 text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-70"
                    >
                      {downloadingMd5 === item.md5 ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      <span>
                        {downloadingMd5 === item.md5 ? 'Mengunduh...' : 'Unduh'}
                      </span>
                    </button>
                    <a
                      href={getEpubMoeReaderUrl(item.md5)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[11px] font-bold inline-flex items-center gap-1 transition"
                    >
                      <BookOpen className="w-3 h-3" />
                      <span>Baca</span>
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
