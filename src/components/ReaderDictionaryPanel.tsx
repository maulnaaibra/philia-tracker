import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  Download,
  Loader2,
  Palette,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  BUILTIN_DICTIONARIES,
  DEFAULT_DICT_POPUP_PREFS,
  DEFAULT_DICT_PREFS,
  DICT_ACTIVATION_KEY_OPTIONS,
  DICT_ACTIVATION_MOUSE_OPTIONS,
  DICT_POPUP_FONT_OPTIONS,
  DICT_POPUP_SIZE_PRESETS,
  DICT_UPDATED_EVENT,
  deleteInstalledDictionary,
  cleanupRetiredBuiltinDictionaries,
  ensureBuiltinDictionaries,
  formatActivationKeyLabel,
  hasPendingBuiltinDictionaries,
  isBuiltinInstallDeclined,
  importYomitanDictionaryZip,
  listInstalledDictionaries,
  lookupWordInDictionaries,
  reorderDictionary,
  updateDictionaryMeta,
  type DictImportProgress,
  type DictLookupResult,
  type DictLookupTrigger,
  type DictPopupPrefs,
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
  mobilePreviewOpen?: boolean;
  onToggleMobilePreview?: () => void;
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
  { id: 'shift-hover', label: 'Shift+Hover', desc: 'Tahan Shift' },
  { id: 'hover', label: 'Hover', desc: 'Otomatis' },
  { id: 'off', label: 'Mati', desc: 'Nonaktif' },
];

const POPUP_THEME_OPTIONS: Array<{
  id: DictPopupPrefs['theme'];
  label: string;
}> = [
  { id: 'auto', label: 'Ikuti Tema Web' },
  { id: 'dark', label: 'Gelap' },
  { id: 'light', label: 'Terang' },
];

const GLOSSARY_LAYOUT_OPTIONS: Array<{
  id: DictPopupPrefs['glossaryLayout'];
  label: string;
  desc: string;
}> = [
  { id: 'default', label: 'Daftar', desc: 'Satu arti per baris' },
  { id: 'compact', label: 'Ringkas', desc: 'Satu baris dipisah |' },
];

function RangeSetting({
  label,
  hint,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
  mutedTextClass,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
  mutedTextClass: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className={`tabular-nums text-[11px] ${mutedTextClass}`}>
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ accentColor: 'var(--accent, #a8c7fa)' }}
        className="w-full cursor-pointer"
      />
      {hint && (
        <span className={`block text-[10.5px] leading-snug ${mutedTextClass}`}>
          {hint}
        </span>
      )}
    </label>
  );
}

function ToggleSetting({
  label,
  desc,
  checked,
  onChange,
  mutedTextClass,
}: {
  label: string;
  desc?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  subtleBtnClass?: string;
  mutedTextClass: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-3 py-2 text-left transition cursor-pointer"
    >
      <span className="min-w-0">
        <span className="block text-xs font-medium leading-snug">{label}</span>
        {desc && (
          <span className={`block text-[10.5px] leading-snug mt-0.5 ${mutedTextClass}`}>
            {desc}
          </span>
        )}
      </span>
      <span
        style={{
          backgroundColor: checked
            ? 'var(--accent, #a8c7fa)'
            : 'rgba(128, 128, 128, 0.28)',
        }}
        className="relative inline-flex items-center w-8 h-[18px] rounded-full p-0.5 transition-colors shrink-0"
      >
        <span
          className={`block w-3.5 h-3.5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-3.5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

export const ReaderDictionaryPanel: React.FC<ReaderDictionaryPanelProps> = ({
  dictPrefs,
  onUpdateDictPrefs,
  themeStyle,
  onDictsChanged,
  mobilePreviewOpen = false,
  onToggleMobilePreview,
}) => {
  const [dicts, setDicts] = useState<InstalledDictionary[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<DictImportProgress | null>(null);
  const [dragging, setDragging] = useState(false);
  const [testQuery, setTestQuery] = useState('');
  const [testResult, setTestResult] = useState<DictLookupResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [designOpen, setDesignOpen] = useState(true);
  const [capturingKey, setCapturingKey] = useState(false);
  const captureBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activationKey = dictPrefs.activationKey ?? DEFAULT_DICT_PREFS.activationKey;
  const scanMiddleMouse = dictPrefs.scanMiddleMouse ?? DEFAULT_DICT_PREFS.scanMiddleMouse;
  const scanResolution = dictPrefs.scanResolution ?? DEFAULT_DICT_PREFS.scanResolution;
  const selectMatchedText = dictPrefs.selectMatchedText ?? DEFAULT_DICT_PREFS.selectMatchedText;
  const keepPopupOpen = dictPrefs.keepPopupOpen ?? DEFAULT_DICT_PREFS.keepPopupOpen;
  const scanLength = dictPrefs.scanLength ?? DEFAULT_DICT_PREFS.scanLength;
  const isCustomCapturedKey =
    activationKey !== 'none' &&
    !DICT_ACTIVATION_MOUSE_OPTIONS.some((o) => o.value === activationKey) &&
    !DICT_ACTIVATION_KEY_OPTIONS.some((o) => o.value === activationKey);

  useEffect(() => {
    if (!capturingKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingKey(false);
        return;
      }
      const normalized = e.key === ' ' ? 'Space' : e.key;
      onUpdateDictPrefs({
        ...dictPrefs,
        activationKey: normalized,
        lookupTrigger:
          dictPrefs.lookupTrigger === 'off' || dictPrefs.lookupTrigger === 'hover'
            ? 'shift-hover'
            : dictPrefs.lookupTrigger,
      });
      setCapturingKey(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (e.button === 0 && captureBtnRef.current?.contains(target)) {
        return;
      }
      if (e.button === 0) {
        setCapturingKey(false);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onUpdateDictPrefs({
        ...dictPrefs,
        activationKey: `mouse-${e.button}`,
        lookupTrigger:
          dictPrefs.lookupTrigger === 'off' || dictPrefs.lookupTrigger === 'hover'
            ? 'shift-hover'
            : dictPrefs.lookupTrigger,
      });
      setCapturingKey(false);
    };
    const suppress = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('contextmenu', suppress, true);
    window.addEventListener('auxclick', suppress, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', suppress, true);
      window.removeEventListener('auxclick', suppress, true);
    };
  }, [capturingKey, dictPrefs, onUpdateDictPrefs]);

  const popupPrefs = dictPrefs.popup ?? DEFAULT_DICT_POPUP_PREFS;
  const updatePopupPrefs = (patch: Partial<DictPopupPrefs>) => {
    onUpdateDictPrefs({
      ...dictPrefs,
      popup: { ...popupPrefs, ...patch },
    });
  };

  const refreshDicts = async () => {
    const list = await listInstalledDictionaries();
    setDicts(list);
    onDictsChanged?.(list);
    setLoading(false);
  };

  useEffect(() => {
    void refreshDicts();
    const onUpdated = () => {
      void refreshDicts();
    };
    window.addEventListener(DICT_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(DICT_UPDATED_EVENT, onUpdated);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    const toastId = 'philia-builtin-dicts';
    void (async () => {
      try {
        await cleanupRetiredBuiltinDictionaries();
        if (isBuiltinInstallDeclined()) return;
        const pending = await hasPendingBuiltinDictionaries({ lang: 'ja' });
        if (!pending || cancelled) return;
        toast.loading('Menyiapkan kamus bawaan...', { id: toastId });
        let lastToastAt = 0;
        const installed = await ensureBuiltinDictionaries(
          (p) => {
            const now = Date.now();
            if (!cancelled && now - lastToastAt > 450) {
              lastToastAt = now;
              toast.loading(p.message, { id: toastId });
            }
          },
          { lang: 'ja' }
        );
        if (cancelled) return;
        if (installed.length > 0) {
          toast.success('Kamus bawaan dimuat', {
            id: toastId,
            duration: 4000,
          });
        } else {
          toast.dismiss(toastId);
        }
        await refreshDicts();
      } catch {
        if (!cancelled) {
          toast.error(
            'Gagal mengunduh kamus bawaan. Cek koneksi lalu coba lagi.',
            { id: toastId, duration: 5000 }
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0 || importing) return;
    const validZips = arr.filter(
      (f) =>
        f.name.toLowerCase().endsWith('.zip') ||
        f.type === 'application/zip' ||
        f.type === 'application/x-zip-compressed'
    );
    if (validZips.length === 0) {
      toast.error('Format tidak didukung. Pilih file kamus berformat .zip.');
      return;
    }
    if (validZips.length < arr.length) {
      toast('Sebagian file dilewati karena bukan arsip .zip.');
    }
    setImporting(true);
    try {
      for (const file of validZips) {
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
  const missingBuiltins = BUILTIN_DICTIONARIES.filter(
    (spec) =>
      !dicts.some(
        (d) =>
          d.title.trim().toLowerCase() === spec.title.trim().toLowerCase() &&
          (!spec.revision || d.revision === spec.revision)
      )
  );
  const missingJaBuiltins = missingBuiltins.filter((m) => m.lang === 'ja');
  const missingEnBuiltins = missingBuiltins.filter((m) => m.lang === 'en');

  const handleInstallBuiltin = async (lang?: 'ja' | 'en') => {
    if (importing) return;
    setImporting(true);
    const toastId = 'philia-builtin-dicts';
    let lastToastAt = 0;
    try {
      toast.loading(
        lang === 'en'
          ? 'Menyiapkan kamus Inggris EN-IDict...'
          : 'Menyiapkan kamus bawaan...',
        { id: toastId }
      );
      const installed = await ensureBuiltinDictionaries(
        (p) => {
          setImportProgress(p);
          const now = Date.now();
          if (now - lastToastAt > 450) {
            lastToastAt = now;
            toast.loading(p.message, { id: toastId });
          }
        },
        { force: true, ...(lang ? { lang } : {}) }
      );
      if (installed.length > 0) {
        toast.success('Kamus bawaan dimuat', {
          id: toastId,
          duration: 4000,
        });
      } else {
        toast.dismiss(toastId);
      }
      await refreshDicts();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal memasang kamus bawaan.',
        { id: toastId, duration: 5000 }
      );
    } finally {
      setImporting(false);
      window.setTimeout(() => setImportProgress(null), 1200);
    }
  };

  const hasEnBuiltinInstalled = missingEnBuiltins.length === 0;
  const hasJaBuiltinInstalled = missingJaBuiltins.length === 0;
  const isTouchDevice =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const scalePercent = popupPrefs.scalePercent ?? 100;

  return (
    <div className="space-y-4" data-no-autotranslate="true">
      {/* Top-level Kamus Popup ON/OFF Switch (synced with Reader toolbar) */}
      <button
        type="button"
        role="switch"
        data-testid="reader-dict-enabled-switch"
        aria-checked={dictPrefs.lookupTrigger !== 'off'}
        onClick={() =>
          onUpdateDictPrefs({
            ...dictPrefs,
            lookupTrigger: dictPrefs.lookupTrigger === 'off' ? 'click' : 'off',
          })
        }
        className="w-full py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer border-b border-current/12"
      >
        <span className="min-w-0">
          <span className="block text-xs font-semibold">
            Aktifkan Kamus Popup
          </span>
          <span className={`block text-[11px] leading-snug mt-0.5 ${themeStyle.mutedText}`}>
            {dictPrefs.lookupTrigger === 'off'
              ? 'Nonaktif — klik/tap kata tidak membuka kamus'
              : 'Aktif — 1x klik atau tap kata untuk lihat arti'}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
            dictPrefs.lookupTrigger !== 'off'
              ? 'bg-[var(--accent,#a8c7fa)]'
              : 'bg-current/20'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full transition-transform ${
              dictPrefs.lookupTrigger !== 'off'
                ? 'translate-x-6 bg-[var(--accent-on,#062e6f)]'
                : 'translate-x-1 bg-white'
            }`}
          />
        </span>
      </button>

      {/* Compact Scannable Header */}
      <div className="p-3 rounded-xl bg-white/[0.03] border border-current/12 space-y-1.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-semibold inline-flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 opacity-75 shrink-0" />
            <span>Kamus Offline</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {hasJaBuiltinInstalled && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap shrink-0 bg-white/[0.07] text-zinc-200 border border-white/[0.12]">
                Jitendex JP-ID
              </span>
            )}
            {hasEnBuiltinInstalled && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap shrink-0 bg-white/[0.07] text-zinc-200 border border-white/[0.12]">
                EN-IDict
              </span>
            )}
          </div>
        </div>
        <p className={`text-[11px] leading-snug ${themeStyle.mutedText}`}>
          Format .zip (Yomitan) — kamus bawaan termasuk Jitendex JP-ID, JLPT,{' '}
          Bee&apos;s Ultimate Grammar Dictionary (asli &amp; Inggris), dan EN-IDict.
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
        className={`rounded-xl border border-dashed p-3 text-center space-y-2 transition ${
          dragging
            ? 'border-[var(--db-border,var(--border-subtle,#333537))] bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))]'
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
          className="w-full py-2 px-3 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          {importing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Upload className="w-3.5 h-3.5" />
          )}
          <span>{importing ? 'Memproses...' : 'Upload Kamus (.zip)'}</span>
        </button>

        {missingJaBuiltins.length > 0 && (
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleInstallBuiltin('ja')}
            className={`w-full py-2 px-3 rounded-xl border text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${themeStyle.subtleBtn}`}
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              Pasang Kamus Jepang ({missingJaBuiltins.map((m) => m.title).join(', ')})
            </span>
          </button>
        )}
        {missingEnBuiltins.length > 0 && (
          <button
            type="button"
            disabled={importing}
            onClick={() => void handleInstallBuiltin('en')}
            className={`w-full py-2 px-3 rounded-xl border text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 ${themeStyle.subtleBtn}`}
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>
              Pasang Kamus Inggris ({missingEnBuiltins.map((m) => m.title).join(', ')})
            </span>
          </button>
        )}

        {importProgress && (
          <div className="pt-1 space-y-1 text-left">
            <div className="flex items-center justify-between text-[10.5px] font-bold">
              <span className="truncate">{importProgress.message}</span>
              <span className="font-mono shrink-0 ml-2">{importProgress.pct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-current/15 overflow-hidden">
              <div
                className="h-full bg-[var(--db-accent,var(--accent,#a8c7fa))] transition-all duration-150"
                style={{ width: `${importProgress.pct}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Lookup Mode Selector */}
      <div className="space-y-2.5">
        <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
          Cara Munculkan Popup Kamus
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {TRIGGER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-testid={`reader-dict-trigger-${opt.id}`}
              onClick={() => {
                if (opt.id === 'hover') {
                  onUpdateDictPrefs({
                    ...dictPrefs,
                    lookupTrigger: 'hover',
                    activationKey: 'none',
                  });
                } else if (opt.id === 'shift-hover') {
                  onUpdateDictPrefs({
                    ...dictPrefs,
                    lookupTrigger: 'shift-hover',
                    activationKey: 'Shift',
                  });
                } else {
                  onUpdateDictPrefs({ ...dictPrefs, lookupTrigger: opt.id });
                }
              }}
              className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                dictPrefs.lookupTrigger === opt.id
                  ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                  : themeStyle.subtleBtn
              }`}
            >
              <div className="text-[11px] font-extrabold leading-tight">
                {opt.id === 'shift-hover'
                  ? activationKey === 'none'
                    ? 'Hover + Tombol'
                    : `${formatActivationKeyLabel(activationKey)}+Hover`
                  : opt.label}
              </div>
              <div className="text-[10px] opacity-80 leading-tight mt-0.5">
                {opt.desc}
              </div>
            </button>
          ))}
        </div>
        <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
          Di HP/layar sentuh, mengetuk kata otomatis membuka kamus.
        </p>

        {/* Yomitan-style Scanning Options (Khusus PC/Mouse) */}
        <div className="rounded-xl border border-current/12 bg-white/[0.03] p-2.5 space-y-2.5">
          {isTouchDevice && (
            <div className={`text-[10px] font-bold uppercase tracking-wider opacity-75 ${themeStyle.mutedText}`}>
              Opsi Scan Tambahan · Khusus PC/Mouse
            </div>
          )}
          <div className="space-y-1">
            <label
              htmlFor="reader-dict-activation-key"
              className={`block text-[10.5px] font-bold ${themeStyle.mutedText}`}
            >
              Tombol aktivasi (PC)
            </label>
            <div className="flex items-center gap-1.5">
              <select
                id="reader-dict-activation-key"
                value={activationKey}
                onChange={(e) => {
                  const nextKey = e.target.value;
                  onUpdateDictPrefs({
                    ...dictPrefs,
                    activationKey: nextKey,
                    lookupTrigger:
                      nextKey === 'none'
                        ? 'hover'
                        : dictPrefs.lookupTrigger === 'off' ||
                            dictPrefs.lookupTrigger === 'hover'
                          ? 'shift-hover'
                          : dictPrefs.lookupTrigger,
                  });
                }}
                className="flex-1 min-w-0 rounded-lg border border-current/15 bg-black/25 px-2.5 py-1.5 text-[11px] font-semibold focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
              >
                <option value="none" className="bg-[var(--bg-surface,#1e1f20)] text-slate-100">
                  No key (selalu scan saat hover)
                </option>
                <optgroup label="Keys" className="bg-[var(--bg-surface,#1e1f20)] text-slate-100">
                  {DICT_ACTIVATION_KEY_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="bg-[var(--bg-surface,#1e1f20)] text-slate-100"
                    >
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Mouse buttons" className="bg-[var(--bg-surface,#1e1f20)] text-slate-100">
                  {DICT_ACTIVATION_MOUSE_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="bg-[var(--bg-surface,#1e1f20)] text-slate-100"
                    >
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                {isCustomCapturedKey && (
                  <option
                    value={activationKey}
                    className="bg-[var(--bg-surface,#1e1f20)] text-slate-100"
                  >
                    {formatActivationKeyLabel(activationKey)}
                  </option>
                )}
              </select>
              <button
                ref={captureBtnRef}
                type="button"
                onClick={() => setCapturingKey((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition ${
                  capturingKey
                    ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))] animate-pulse'
                    : themeStyle.subtleBtn
                }`}
              >
                {capturingKey ? 'Menekan tombol...' : 'Press to set'}
              </button>
            </div>
            {capturingKey && (
              <p className="text-[10px] text-[var(--db-accent,var(--accent,#a8c7fa))] leading-tight">
                Tekan tombol keyboard atau mouse yang diinginkan (Esc untuk batal).
              </p>
            )}
          </div>

          <ToggleSetting
            label="Scan dengan klik tengah mouse"
            desc=""
            checked={scanMiddleMouse}
            onChange={(nextVal) =>
              onUpdateDictPrefs({ ...dictPrefs, scanMiddleMouse: nextVal })
            }
            subtleBtnClass={themeStyle.subtleBtn}
            mutedTextClass={themeStyle.mutedText}
          />

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label
              htmlFor="reader-dict-scan-resolution"
              className="text-[11px] font-bold"
            >
              Scan resolution
              <span className={`block text-[10px] font-normal ${themeStyle.mutedText}`}>
                {scanResolution === 'word'
                  ? 'Mulai scan dari batas kata'
                  : 'Mulai scan tepat dari karakter di bawah kursor'}
              </span>
            </label>
            <select
              id="reader-dict-scan-resolution"
              value={scanResolution}
              onChange={(e) =>
                onUpdateDictPrefs({
                  ...dictPrefs,
                  scanResolution:
                    e.target.value === 'character' ? 'character' : 'word',
                })
              }
              className="rounded-lg border border-current/15 bg-black/25 px-2.5 py-1 text-[11px] font-semibold focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
            >
              <option value="word" className="bg-[var(--bg-surface,#1e1f20)] text-slate-100">
                Word
              </option>
              <option value="character" className="bg-[var(--bg-surface,#1e1f20)] text-slate-100">
                Character
              </option>
            </select>
          </div>

          <ToggleSetting
            label="Select matched text"
            desc="Sorot & seleksi otomatis kata/frasa Jepang yang cocok di teks reader saat popup muncul."
            checked={selectMatchedText}
            onChange={(nextVal) =>
              onUpdateDictPrefs({ ...dictPrefs, selectMatchedText: nextVal })
            }
            subtleBtnClass={themeStyle.subtleBtn}
            mutedTextClass={themeStyle.mutedText}
          />

          <ToggleSetting
            label="Keep popup open after releasing key/button"
            desc="Popup tetap terbuka setelah tombol dilepas hingga klik di luar / Esc"
            checked={keepPopupOpen}
            onChange={(nextKeep) =>
              onUpdateDictPrefs({ ...dictPrefs, keepPopupOpen: nextKeep })
            }
            subtleBtnClass={themeStyle.subtleBtn}
            mutedTextClass={themeStyle.mutedText}
          />

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label
              htmlFor="reader-dict-scan-length"
              className="text-[11px] font-bold"
            >
              Scan length
              <span className={`block text-[10px] font-normal ${themeStyle.mutedText}`}>
                Maks karakter Jepang ke depan saat lookup
              </span>
            </label>
            <input
              id="reader-dict-scan-length"
              type="number"
              min={4}
              max={40}
              step={1}
              value={scanLength}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (!Number.isFinite(raw)) return;
                onUpdateDictPrefs({
                  ...dictPrefs,
                  scanLength: Math.min(40, Math.max(4, Math.round(raw))),
                });
              }}
              className="w-16 rounded-lg border border-current/15 bg-black/25 px-2 py-1 text-center text-xs font-bold tabular-nums focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
            />
          </div>
        </div>

        {(enabledTermCount === 0 || dictPrefs.lookupTrigger === 'off') && (
          <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
            Lookup sedang nonaktif. Pilih mode di atas untuk mengaktifkan lagi.
          </p>
        )}
      </div>

      {/* Overall Popup Box Size Control */}
      <div className="pt-3 border-t border-current/10 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">Ukuran Popup Kamus</span>
          <div className="flex items-center gap-1">
            {DICT_POPUP_SIZE_PRESETS.map((preset) => {
              const isPresetActive =
                scalePercent === preset.scalePercent &&
                popupPrefs.widthPx === preset.widthPx &&
                popupPrefs.heightPx === preset.heightPx;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updatePopupPrefs({
                      scalePercent: preset.scalePercent,
                      widthPx: preset.widthPx,
                      heightPx: preset.heightPx,
                    })
                  }
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-medium transition cursor-pointer ${
                    isPresetActive
                      ? 'bg-current/[0.12] border-current/25 opacity-100'
                      : themeStyle.subtleBtn
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
        <RangeSetting
          label="Skala Kotak Popup"
          hint="Mengubah lebar, tinggi & padding kotak (ukuran teks diatur terpisah di bawah)."
          value={scalePercent}
          min={50}
          max={140}
          step={5}
          suffix="%"
          onChange={(nextScale) => updatePopupPrefs({ scalePercent: nextScale })}
          mutedTextClass={themeStyle.mutedText}
        />
      </div>

      {/* Auto-Audio Toggle */}
      <div className="pt-2 border-t border-current/10">
        <ToggleSetting
          label="Putar Suara Otomatis"
          checked={Boolean(dictPrefs.autoAudio)}
          onChange={(autoAudio) =>
            onUpdateDictPrefs({ ...dictPrefs, autoAudio })
          }
          mutedTextClass={themeStyle.mutedText}
        />
      </div>

      {/* Popup Design Settings */}
      <div className="pt-3 border-t border-current/10">
        <button
          type="button"
          onClick={() => setDesignOpen((v) => !v)}
          aria-expanded={designOpen}
          className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer hover:opacity-90 transition"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <Palette className="w-3.5 h-3.5 opacity-75 shrink-0" />
            <span className="min-w-0">
              <span className="block text-xs font-medium leading-tight">
                Tampilan Popup
              </span>
              <span className={`block text-[10.5px] leading-tight mt-0.5 ${themeStyle.mutedText}`}>
                {popupPrefs.widthPx}×{popupPrefs.heightPx}px ·{' '}
                {popupPrefs.textScalePercent}% ·{' '}
                {popupPrefs.theme === 'auto'
                  ? 'Ikuti Tema Web'
                  : popupPrefs.theme === 'dark'
                    ? 'Gelap'
                    : 'Terang'}
              </span>
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 opacity-70 shrink-0 transition-transform ${
              designOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {designOpen && (
          <div className="pt-3 space-y-3">
            {onToggleMobilePreview && (
              <div className="md:hidden flex justify-end">
                <button
                  type="button"
                  onClick={onToggleMobilePreview}
                  className="text-[11px] font-medium text-[var(--db-accent,var(--accent,#a8c7fa))] hover:underline cursor-pointer"
                >
                  {mobilePreviewOpen ? 'Sembunyikan Pratinjau' : 'Lihat Pratinjau'}
                </button>
              </div>
            )}
            {/* Theme + Glossary layout */}
            <div className="grid grid-cols-1 gap-2.5">
              <div className="space-y-1">
                <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                  Tema Popup
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {POPUP_THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePopupPrefs({ theme: opt.id })}
                      className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-extrabold cursor-pointer transition ${
                        popupPrefs.theme === opt.id
                          ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                          : themeStyle.subtleBtn
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className={`block text-[11px] font-bold ${themeStyle.mutedText}`}>
                  Layout Arti
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {GLOSSARY_LAYOUT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updatePopupPrefs({ glossaryLayout: opt.id })}
                      className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                        popupPrefs.glossaryLayout === opt.id
                          ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                          : themeStyle.subtleBtn
                      }`}
                    >
                      <span className="block text-[11px] font-extrabold leading-tight">
                        {opt.label}
                      </span>
                      <span className="block text-[10px] opacity-80 leading-tight mt-0.5">
                        {opt.desc}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Position mode selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold">Posisi Popup Kamus</span>
                <span className={`text-[10px] ${themeStyle.mutedText}`}>
                  Geser header popup untuk pindah pojok
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'auto', label: 'Auto Track' },
                    { id: 'top-left', label: 'Kiri Atas' },
                    { id: 'top-right', label: 'Kanan Atas' },
                    { id: 'bottom-left', label: 'Kiri Bawah' },
                    { id: 'bottom-right', label: 'Kanan Bawah' },
                    { id: 'custom', label: 'Bebas' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updatePopupPrefs({ positionMode: opt.id })}
                    className={`min-w-0 h-full px-3 py-2 rounded-lg border text-xs font-medium leading-tight whitespace-nowrap flex items-center justify-center text-center transition cursor-pointer ${
                      popupPrefs.positionMode === opt.id
                        ? 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))] font-semibold'
                        : `${themeStyle.subtleBtn} border-transparent`
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
                Mode Bebas tetap menempel di salah satu dari 4 pojok, tidak
                melayang di tengah layar.
              </p>
            </div>

            {/* Size, scale, opacity */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2.5">
              <RangeSetting
                label="Lebar Popup"
                value={popupPrefs.widthPx}
                min={260}
                max={760}
                step={10}
                suffix="px"
                onChange={(widthPx) => updatePopupPrefs({ widthPx })}
                mutedTextClass={themeStyle.mutedText}
              />
              <RangeSetting
                label="Tinggi Maksimum"
                value={popupPrefs.heightPx}
                min={180}
                max={800}
                step={10}
                suffix="px"
                onChange={(heightPx) => updatePopupPrefs({ heightPx })}
                mutedTextClass={themeStyle.mutedText}
              />
              <RangeSetting
                label="Ukuran Teks"
                value={popupPrefs.textScalePercent}
                min={85}
                max={150}
                step={5}
                suffix="%"
                onChange={(textScalePercent) =>
                  updatePopupPrefs({ textScalePercent })
                }
                mutedTextClass={themeStyle.mutedText}
              />
              <RangeSetting
                label="Ukuran Kanji Lookup"
                hint="Besar kanji/kata di judul popup"
                value={popupPrefs.wordScalePercent}
                min={100}
                max={260}
                step={5}
                suffix="%"
                onChange={(wordScalePercent) =>
                  updatePopupPrefs({ wordScalePercent })
                }
                mutedTextClass={themeStyle.mutedText}
              />
              <RangeSetting
                label="Opasitas Latar"
                value={popupPrefs.opacityPercent}
                min={55}
                max={100}
                step={1}
                suffix="%"
                onChange={(opacityPercent) => updatePopupPrefs({ opacityPercent })}
                mutedTextClass={themeStyle.mutedText}
              />
            </div>

            {/* Content toggles */}
            <div className="pt-2 border-t border-current/10 space-y-2">
              <label className="block space-y-1">
                <span className={`block text-[11px] font-medium ${themeStyle.mutedText}`}>
                  Font Kamus / Popup
                </span>
                <select
                  value={popupPrefs.fontFamily ?? 'system'}
                  onChange={(e) =>
                    updatePopupPrefs({
                      fontFamily: e.target.value as DictPopupPrefs['fontFamily'],
                    })
                  }
                  className="w-full rounded-lg border border-current/15 bg-black/20 px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:border-current/35"
                >
                  {DICT_POPUP_FONT_OPTIONS.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="bg-zinc-900 text-zinc-100"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="divide-y divide-current/[0.08]">
                <ToggleSetting
                  label="Tampilkan Romaji"
                  checked={Boolean(popupPrefs.showRomaji)}
                  onChange={(showRomaji) => updatePopupPrefs({ showRomaji })}
                  mutedTextClass={themeStyle.mutedText}
                />
                {popupPrefs.showRomaji && (
                  <div className="py-2">
                    <RangeSetting
                      label="Ukuran Romaji"
                      value={popupPrefs.romajiScalePercent ?? 100}
                      min={70}
                      max={150}
                      step={5}
                      suffix="%"
                      onChange={(romajiScalePercent) =>
                        updatePopupPrefs({ romajiScalePercent })
                      }
                      mutedTextClass={themeStyle.mutedText}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-current/10 space-y-1">
              <span className={`block text-[11px] font-medium ${themeStyle.mutedText}`}>
                Isi Popup
              </span>
              <div className="divide-y divide-current/[0.08]">
                <ToggleSetting
                  label="Ringkasan di Header"
                  checked={popupPrefs.showSummary}
                  onChange={(showSummary) => updatePopupPrefs({ showSummary })}
                  mutedTextClass={themeStyle.mutedText}
                />
                {popupPrefs.showSummary && (
                  <div className="py-2">
                    <RangeSetting
                      label="Jumlah Arti Ringkasan"
                      value={popupPrefs.summaryCount}
                      min={1}
                      max={4}
                      step={1}
                      suffix=""
                      onChange={(summaryCount) =>
                        updatePopupPrefs({ summaryCount })
                      }
                      mutedTextClass={themeStyle.mutedText}
                    />
                  </div>
                )}
                <ToggleSetting
                  label="Sembunyikan Tag Grammar"
                  checked={popupPrefs.hideGrammarTags}
                  onChange={(hideGrammarTags) =>
                    updatePopupPrefs({ hideGrammarTags })
                  }
                  mutedTextClass={themeStyle.mutedText}
                />
                <ToggleSetting
                  label="Grafik Pitch Accent"
                  checked={popupPrefs.showPitchGraph}
                  onChange={(showPitchGraph) =>
                    updatePopupPrefs({ showPitchGraph })
                  }
                  mutedTextClass={themeStyle.mutedText}
                />
                <ToggleSetting
                  label="Teks Bacaan Pitch"
                  checked={popupPrefs.showPitchText}
                  onChange={(showPitchText) =>
                    updatePopupPrefs({ showPitchText })
                  }
                  mutedTextClass={themeStyle.mutedText}
                />
                <ToggleSetting
                  label="Angka Posisi Pitch"
                  checked={popupPrefs.showPitchNumber}
                  onChange={(showPitchNumber) =>
                    updatePopupPrefs({ showPitchNumber })
                  }
                  mutedTextClass={themeStyle.mutedText}
                />
              </div>
            </div>

            {/* Watermark pojok popup */}
            <div className="pt-3 border-t border-current/10 space-y-2.5">
              <ToggleSetting
                label="Watermark Gambar"
                checked={popupPrefs.watermarkEnabled}
                onChange={(watermarkEnabled) =>
                  updatePopupPrefs({ watermarkEnabled })
                }
                mutedTextClass={themeStyle.mutedText}
              />
              {popupPrefs.watermarkEnabled && (
                <>
                  <input
                    type="url"
                    value={popupPrefs.watermarkUrl}
                    onChange={(e) =>
                      updatePopupPrefs({
                        watermarkUrl: e.target.value.slice(0, 2000),
                      })
                    }
                    spellCheck={false}
                    placeholder="https://.../gambar.png"
                    aria-label="URL gambar watermark"
                    className="w-full rounded-lg border border-current/15 bg-black/20 px-2.5 py-1.5 text-[11px] font-mono leading-relaxed focus:outline-none focus:border-current/35"
                  />
                  <div className="space-y-2.5">
                    <RangeSetting
                      label="Ukuran Watermark"
                      value={popupPrefs.watermarkSizePx}
                      min={120}
                      max={640}
                      step={20}
                      suffix="px"
                      onChange={(watermarkSizePx) =>
                        updatePopupPrefs({ watermarkSizePx })
                      }
                      mutedTextClass={themeStyle.mutedText}
                    />
                    <RangeSetting
                      label="Opasitas Watermark"
                      value={popupPrefs.watermarkOpacityPercent}
                      min={0}
                      max={100}
                      step={5}
                      suffix="%"
                      onChange={(watermarkOpacityPercent) =>
                        updatePopupPrefs({ watermarkOpacityPercent })
                      }
                      mutedTextClass={themeStyle.mutedText}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Custom CSS */}
            <details className="pt-3 border-t border-current/10">
              <summary className="cursor-pointer text-[11px] font-bold select-none">
                CSS Kustom (lanjutan)
              </summary>
              <div className="pt-2 space-y-1.5">
                <textarea
                  value={popupPrefs.customCss}
                  onChange={(e) =>
                    updatePopupPrefs({ customCss: e.target.value.slice(0, 8000) })
                  }
                  rows={4}
                  spellCheck={false}
                  placeholder={
                    '.philia-dict-head-word {\n  color: #38bdf8;\n}\n.philia-dict-glosses li {\n  font-size: 1.05em;\n}'
                  }
                  className="w-full rounded-lg border border-current/15 bg-black/25 px-2.5 py-2 text-[11px] font-mono leading-relaxed focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
                />
                <p className={`text-[10px] leading-snug ${themeStyle.mutedText}`}>
                  Semua class popup diawali <code>.philia-dict-popup</code>.
                  Contoh: <code>.philia-dict-head-word</code>,{' '}
                  <code>.philia-dict-glosses</code>,{' '}
                  <code>.philia-dict-entry</code>,{' '}
                  <code>.philia-dict-pill</code>. Perubahan langsung dipakai
                  saat popup dibuka berikutnya.
                </p>
              </div>
            </details>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className={`text-[10px] ${themeStyle.mutedText}`}>
                Tersimpan otomatis &amp; sinkron ke akun.
              </span>
              <button
                type="button"
                onClick={() => {
                  onUpdateDictPrefs({
                    ...DEFAULT_DICT_PREFS,
                    popup: { ...DEFAULT_DICT_POPUP_PREFS },
                  });
                  toast.success('Pengaturan kamus direset (kamus offline tetap tersimpan).');
                }}
                className={`px-2.5 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${themeStyle.subtleBtn}`}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Pengaturan</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Installed Dictionaries List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className={`text-[11px] font-bold ${themeStyle.mutedText}`}>
            Kamus Terpasang ({dicts.length})
          </span>
          {enabledTermCount > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] border border-[var(--db-border,var(--border-subtle,#333537))]">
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
                        ? 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))] border-[var(--db-border,var(--border-subtle,#333537))]'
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
              placeholder="Contoh: 食べた / 異世界 / hello"
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border border-current/15 bg-black/20 text-xs focus:outline-none focus:border-[var(--db-border,var(--border-subtle,#333537))]"
            />
            <button
              type="submit"
              data-testid="reader-dict-test-btn"
              disabled={testing}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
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
