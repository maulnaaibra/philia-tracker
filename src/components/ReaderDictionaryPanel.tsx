import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Loader2,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  deleteInstalledDictionary,
  importYomitanDictionaryZip,
  listInstalledDictionaries,
  lookupWordInDictionaries,
  reorderDictionary,
  updateDictionaryMeta,
  type DictImportProgress,
  type DictLookupResult,
  type DictLookupTrigger,
  type DictPrefs,
  type InstalledDictionary,
} from '../lib/yomitanDictStore';

interface ReaderDictionaryPanelProps {
  dictPrefs: DictPrefs;
  onUpdateDictPrefs: (next: DictPrefs) => void;
  themeStyle: {
    subtleBtn: string;
    mutedText: string;
    accentText: string;
  };
  onDictsChanged?: (dicts: InstalledDictionary[]) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const TRIGGER_OPTIONS: Array<{
  id: DictLookupTrigger;
  label: string;
  desc: string;
}> = [
  { id: 'click', label: 'Klik', desc: 'Klik kata di teks' },
  { id: 'shift-hover', label: 'Shift+Hover', desc: 'Ala Yomitan' },
  { id: 'hover', label: 'Hover', desc: 'Otomatis' },
  { id: 'off', label: 'Mati', desc: 'Nonaktif' },
];

export const ReaderDictionaryPanel: React.FC<ReaderDictionaryPanelProps> = ({
  dictPrefs,
  onUpdateDictPrefs,
  themeStyle,
  onDictsChanged,
}) => {
  const [dicts, setDicts] = useState<InstalledDictionary[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<DictImportProgress | null>(null);
  const [dragging, setDragging] = useState(false);
  const [testQuery, setTestQuery] = useState('');
  const [testResult, setTestResult] = useState<DictLookupResult | null>(null);
  const [testing, setTesting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refreshDicts = async () => {
    const list = await listInstalledDictionaries();
    setDicts(list);
    onDictsChanged?.(list);
    setLoading(false);
  };

  useEffect(() => {
    void refreshDicts();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0 || importing) return;
    setImporting(true);
    try {
      for (const file of arr) {
        setImportProgress({
          phase: 'reading',
          message: `Menyiapkan ${file.name}...`,
          pct: 2,
          entriesSoFar: 0,
        });
        const installed = await importYomitanDictionaryZip(file, (p) => {
          setImportProgress(p);
        });
        toast.success(
          installed.termCount > 0
            ? `Kamus 「${installed.title}」 terpasang (${installed.termCount.toLocaleString('id-ID')} kata)!`
            : `Kamus 「${installed.title}」 terpasang (${installed.metaCount.toLocaleString('id-ID')} metadata)!`
        );
      }
      await refreshDicts();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memasang file kamus .zip.'
      );
    } finally {
      setImporting(false);
      window.setTimeout(() => setImportProgress(null), 1200);
    }
  };

  const handleTestLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = testQuery.trim();
    if (!q) return;
    setTesting(true);
    try {
      const res = await lookupWordInDictionaries(q, { maxResults: 5 });
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const enabledTermCount = dicts.filter((d) => d.enabled && d.termCount > 0).length;

  return (
    <div className="space-y-4">
      {/* Intro Banner */}
      <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/25 space-y-1">
        <div className={`text-[11.5px] font-extrabold inline-flex items-center gap-1.5 ${themeStyle.accentText}`}>
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>Kamus Offline ala Hachidori / Yomitan</span>
        </div>
        <p className={`text-[11px] leading-relaxed ${themeStyle.mutedText}`}>
          Upload arsip <strong>.zip</strong> kamus format Yomitan/Yomichan
          (misalnya <strong>JMdict</strong>, <strong>Jitendex</strong>, kamus
          Jepang–Jepang, atau kamus Pitch Accent). Disimpan permanen di
          browser ini — cepat &amp; tanpa kuota internet.
        </p>
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-xl border border-dashed p-3.5 text-center space-y-2 transition ${
          dragging
            ? 'border-sky-400 bg-sky-500/15'
            : 'border-current/20 bg-white/[0.03]'
        }`}
      >
        <input
          ref={fileInputRef}
          data-testid="reader-dict-file-input"
          type="file"
          accept=".zip,application/zip"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          data-testid="reader-dict-upload-btn"
          disabled={importing}
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-2 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {importing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Upload className="w-3.5 h-3.5" />
          )}
          <span>{importing ? 'Memproses Kamus...' : 'Upload Kamus (.zip)'}</span>
        </button>
        <div className={`text-[10.5px] ${themeStyle.mutedText}`}>
          Jangan di-unzip — pilih langsung file <code>.zip</code> Yomitan/Hachidori.
        </div>

        {importProgress && (
          <div className="pt-1 space-y-1 text-left">
            <div className="flex items-center justify-between text-[10.5px] font-bold">
              <span className="truncate">{importProgress.message}</span>
              <span className="font-mono shrink-0 ml-2">{importProgress.pct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-current/15 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all duration-150"
                style={{ width: `${importProgress.pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Lookup Mode Selector */}
      <div className="space-y-1.5">
        <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
          Cara Munculkan Popup Kamus
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {TRIGGER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`reader-dict-trigger-${opt.id}`}
              onClick={() =>
                onUpdateDictPrefs({ ...dictPrefs, lookupTrigger: opt.id })
              }
              className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                dictPrefs.lookupTrigger === opt.id
                  ? 'bg-sky-500 text-slate-950 border-sky-400'
                  : themeStyle.subtleBtn
              }`}
            >
              <div className="text-[11px] font-extrabold leading-tight">
                {opt.label}
              </div>
              <div className="text-[10px] opacity-80 leading-tight mt-0.5">
                {opt.desc}
              </div>
            </button>
          ))}
        </div>
        {(enabledTermCount === 0 || dictPrefs.lookupTrigger === 'off') && (
          <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
            Kamus sedang nonaktif — klik kata tidak akan memunculkan popup.
            Aktifkan kamus / pilih mode Klik kalau mau lookup lagi.
          </p>
        )}
      </div>

      {/* Installed Dictionaries List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
            Kamus Terpasang ({dicts.length})
          </span>
          {enabledTermCount > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-400/25">
              Lookup Aktif
            </span>
          )}
        </div>

        {loading ? (
          <div className={`text-[11px] py-3 text-center ${themeStyle.mutedText}`}>
            Memuat daftar kamus...
          </div>
        ) : dicts.length === 0 ? (
          <div className={`text-[11px] py-4 px-3 rounded-xl border border-current/12 text-center ${themeStyle.mutedText}`}>
            Belum ada kamus terpasang. Upload file <strong>.zip</strong> kamus
            dulu di atas untuk mengaktifkan lookup di teks novel.
          </div>
        ) : (
          <div className="space-y-2">
            {dicts.map((d, idx) => (
              <div
                key={d.id}
                data-testid="reader-dict-item"
                className="p-2.5 rounded-xl border border-current/15 bg-white/[0.03] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-extrabold truncate">
                      {d.title}
                    </div>
                    <div className={`text-[10px] flex flex-wrap items-center gap-1.5 mt-0.5 ${themeStyle.mutedText}`}>
                      <span className="px-1.5 py-0.5 rounded bg-current/10 font-bold uppercase text-[9.5px]">
                        {d.kind === 'mixed'
                          ? d.termCount > 0
                            ? 'Term+Meta'
                            : 'Pitch+Freq'
                          : d.kind === 'pitch'
                            ? 'Pitch'
                            : d.kind === 'freq'
                              ? 'Freq'
                              : 'Kamus'}
                      </span>
                      {d.termCount > 0 && (
                        <span>{d.termCount.toLocaleString('id-ID')} kata</span>
                      )}
                      {d.metaCount > 0 && (
                        <span>{d.metaCount.toLocaleString('id-ID')} meta</span>
                      )}
                      <span>{formatBytes(d.sizeBytes)}</span>
                    </div>
                    {d.termCount > 0 && d.supportsStructured === undefined && (
                      <div className="mt-1 text-[10px] leading-snug text-amber-300/90">
                        Impor ulang file .zip kamus ini buat tampilan definisi lengkap
                        (Konsep, contoh, catatan) — versi lama otomatis diganti.
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    data-testid="reader-dict-toggle"
                    onClick={() => {
                      void updateDictionaryMeta(d.id, {
                        enabled: !d.enabled,
                      }).then((list) => {
                        setDicts(list);
                        onDictsChanged?.(list);
                      });
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border shrink-0 cursor-pointer ${
                      d.enabled
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                        : themeStyle.subtleBtn
                    }`}
                  >
                    {d.enabled ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-current/10">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      title="Naikkan prioritas"
                      onClick={() => {
                        void reorderDictionary(d.id, -1).then((list) => {
                          setDicts(list);
                          onDictsChanged?.(list);
                        });
                      }}
                      className={`p-1 rounded-lg border disabled:opacity-30 cursor-pointer ${themeStyle.subtleBtn}`}
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === dicts.length - 1}
                      title="Turunkan prioritas"
                      onClick={() => {
                        void reorderDictionary(d.id, 1).then((list) => {
                          setDicts(list);
                          onDictsChanged?.(list);
                        });
                      }}
                      className={`p-1 rounded-lg border disabled:opacity-30 cursor-pointer ${themeStyle.subtleBtn}`}
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <span className={`text-[10px] ml-1 ${themeStyle.mutedText}`}>
                      Prioritas #{idx + 1}
                    </span>
                  </div>

                  <button
                    type="button"
                    data-testid="reader-dict-delete"
                    title={`Hapus ${d.title}`}
                    onClick={() => {
                      void deleteInstalledDictionary(d.id).then(async () => {
                        toast.success(`Kamus 「${d.title}」 dihapus.`);
                        await refreshDicts();
                      });
                    }}
                    className="px-2 py-1 rounded-lg border border-rose-400/30 bg-rose-500/10 text-rose-300 text-[10px] font-bold inline-flex items-center gap-1 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Test Lookup Box */}
      {enabledTermCount > 0 && (
        <div className="space-y-2 pt-2 border-t border-current/12">
          <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
            Coba Cari Kata
          </span>
          <form onSubmit={(e) => void handleTestLookup(e)} className="flex gap-1.5">
            <input
              type="text"
              data-testid="reader-dict-test-input"
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              placeholder="Contoh: 食べた / 異世界"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-current/15 bg-black/20 text-xs focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              data-testid="reader-dict-test-btn"
              disabled={testing}
              className="px-2.5 py-1.5 rounded-xl bg-sky-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {testing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Cari</span>
            </button>
          </form>

          {testResult && (
            <div
              data-testid="reader-dict-test-results"
              className="p-2.5 rounded-xl border border-current/12 bg-black/20 space-y-2 max-h-48 overflow-y-auto"
            >
              {testResult.entries.length === 0 ? (
                <div className={`text-[11px] ${themeStyle.mutedText}`}>
                  Tidak ditemukan hasil untuk 「{testResult.queryText}」.
                </div>
              ) : (
                testResult.entries.map((entry, idx) => (
                  <div
                    key={`${entry.dictId}-${entry.expression}-${idx}`}
                    className="space-y-0.5 pb-1.5 border-b border-current/10 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <span className="font-black text-xs">{entry.expression}</span>
                      {entry.reading && entry.reading !== entry.expression && (
                        <span className={`text-[10.5px] ${themeStyle.mutedText}`}>
                          {entry.reading}
                        </span>
                      )}
                      {entry.deinflectNote && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-bold">
                          {entry.deinflectNote}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] leading-snug opacity-90">
                      {entry.glossary.slice(0, 3).join('; ')}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
