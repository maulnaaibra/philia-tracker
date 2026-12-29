import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import { FileArchive, Loader2, Upload, X, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';

interface YatsuImportModalProps {
  open: boolean;
  onClose: () => void;
  userId?: string;
  onImported?: () => void;
}

interface DayEntry {
  title: string;
  dateKey: string;
  seconds: number;
  chars: number;
}

interface TitleSummary {
  title: string;
  seconds: number;
  chars: number;
  days: number;
}

interface ParsedBackup {
  entries: DayEntry[];
  titles: TitleSummary[];
  statsFiles: number;
  skipped: number;
}

function formatMinutes(totalSeconds: number): string {
  const minutes = Math.round(totalSeconds / 60);
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} jam ${m} mnt` : `${h} jam`;
}

async function parseYatsuZip(file: File): Promise<ParsedBackup> {
  const zip = await JSZip.loadAsync(file);
  const statFiles = Object.values(zip.files).filter(
    (entry) => !entry.dir && /statistics.*\.json$/i.test(entry.name)
  );

  const byDay = new Map<string, DayEntry>();
  let skipped = 0;

  for (const entry of statFiles) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await entry.async('string'));
    } catch {
      skipped += 1;
      continue;
    }
    const list = Array.isArray(parsed) ? parsed : [parsed];
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') {
        skipped += 1;
        continue;
      }
      const rec = raw as Record<string, unknown>;
      const title = String(rec.title ?? '').trim();
      const dateKey = String(rec.dateKey ?? '').slice(0, 10);
      const seconds = Number(rec.readingTime) || 0;
      const chars = Number(rec.charactersRead) || 0;
      if (
        !title ||
        !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
        (seconds <= 0 && chars <= 0)
      ) {
        skipped += 1;
        continue;
      }
      const key = `${title}\u0000${dateKey}`;
      const existing = byDay.get(key);
      if (!existing) {
        byDay.set(key, { title, dateKey, seconds, chars });
      } else {
        existing.seconds = Math.max(existing.seconds, seconds);
        existing.chars = Math.max(existing.chars, chars);
      }
    }
  }

  const titlesMap = new Map<string, TitleSummary>();
  for (const entry of byDay.values()) {
    const row =
      titlesMap.get(entry.title) ??
      { title: entry.title, seconds: 0, chars: 0, days: 0 };
    row.seconds += entry.seconds;
    row.chars += entry.chars;
    row.days += 1;
    titlesMap.set(entry.title, row);
  }

  return {
    entries: [...byDay.values()],
    titles: [...titlesMap.values()].sort((a, b) => b.seconds - a.seconds),
    statsFiles: statFiles.length,
    skipped,
  };
}

export const YatsuImportModal: React.FC<YatsuImportModalProps> = ({
  open,
  onClose,
  userId,
  onImported,
}) => {
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [fileName, setFileName] = useState('');
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const selectedTotals = useMemo(() => {
    if (!parsed) return { days: 0, minutes: 0, chars: 0 };
    let days = 0;
    let seconds = 0;
    let chars = 0;
    for (const entry of parsed.entries) {
      if (!selected.has(entry.title)) continue;
      days += 1;
      seconds += entry.seconds;
      chars += entry.chars;
    }
    return { days, minutes: Math.round(seconds / 60), chars };
  }, [parsed, selected]);

  if (!open) return null;

  const reset = () => {
    setParsed(null);
    setFileName('');
    setSelected(new Set());
    setParsing(false);
    setImporting(false);
  };

  const handleClose = () => {
    if (importing) return;
    reset();
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setParsing(true);
    setParsed(null);
    setFileName(file.name);
    try {
      const result = await parseYatsuZip(file);
      setParsed(result);
      setSelected(new Set(result.titles.map((t) => t.title)));
      if (!result.entries.length) {
        toast.error(
          'Tidak ada data statistik baca yang terbaca di backup ini.'
        );
      } else {
        toast.success(
          `${result.titles.length} judul • ${result.entries.length} hari baca ditemukan.`
        );
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membaca file backup.'
      );
    } finally {
      setParsing(false);
    }
  };

  const toggleTitle = (title: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };

  const handleImport = async () => {
    if (!parsed || !userId || !selectedTotals.days) return;
    setImporting(true);
    try {
      const chosen = parsed.entries.filter((e) => selected.has(e.title));

      const { data: existingRows, error: existingError } = await supabase
        .from('immersion_logs')
        .select('title, logged_date')
        .eq('user_id', userId)
        .like('notes', 'Impor Yatsu%');
      if (existingError) throw existingError;

      const existingKeys = new Set(
        ((existingRows ?? []) as Array<{ title: string; logged_date: string }>).map(
          (row) => `${row.title}\u0000${row.logged_date}`
        )
      );

      const rows = chosen
        .filter((entry) => !existingKeys.has(`${entry.title}\u0000${entry.dateKey}`))
        .map((entry) => ({
          user_id: userId,
          title: entry.title,
          category: 'light_novel',
          duration_minutes: Math.max(1, Math.ceil(entry.seconds / 60)),
          cards_mined: 0,
          characters_read: entry.chars,
          notes: `Impor Yatsu • ${entry.chars.toLocaleString('id-ID')} karakter`,
          logged_date: entry.dateKey,
        }));

      if (!rows.length) {
        toast('Semua data yang dipilih sudah pernah diimpor.');
        setImporting(false);
        return;
      }

      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await supabase.from('immersion_logs').insert(chunk);
        if (error) throw error;
      }

      toast.success(
        `${rows.length} hari baca berhasil diimpor dari Yatsu!`
      );
      onImported?.();
      reset();
      onClose();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengimpor data Yatsu.'
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[260] flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[4px]"
        onClick={handleClose}
      />
      <div
        className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border p-5 space-y-4 animate-scale-in shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
          borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileArchive
              className="w-5 h-5 shrink-0"
              style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
            />
            <div>
              <h3
                className="text-sm font-semibold"
                style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
              >
                Impor Progress Baca dari Yatsu
              </h3>
              <p
                className="text-xs"
                style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
              >
                Ambil dari Yatsu: Library → More library actions → Get complete
                local backup (.zip).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer disabled:opacity-50"
            style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block">
          <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 hover:border-rose-300 bg-slate-50 text-center cursor-pointer transition">
            <Upload className="w-6 h-6 text-rose-500 mx-auto mb-1.5" />
            <div className="text-xs font-bold text-slate-700">
              {fileName || 'Pilih file backup Yatsu (.zip)'}
            </div>
            <div className="text-[11px] text-slate-500">
              Statistik baca per hari, per judul — diimpor sebagai sesi reading.
            </div>
            <input
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => {
                void handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>
        </label>

        {parsing && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            Membaca isi backup…
          </div>
        )}

        {parsed && parsed.titles.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
              <span>
                Ditemukan {parsed.titles.length} judul • {parsed.entries.length}{' '}
                hari baca
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSelected(new Set(parsed.titles.map((t) => t.title)))
                  }
                  className="text-rose-600 hover:underline cursor-pointer"
                >
                  Pilih semua
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="text-slate-500 hover:underline cursor-pointer"
                >
                  Kosongkan
                </button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
              {parsed.titles.map((item) => {
                const checked = selected.has(item.title);
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => toggleTitle(item.title)}
                    className={`w-full text-left p-2.5 rounded-xl border flex items-center gap-2.5 transition cursor-pointer ${
                      checked
                        ? 'border-rose-300 bg-rose-50/70'
                        : 'border-slate-200 bg-white hover:border-rose-200'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {checked && <CheckCircle2 className="w-3 h-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-slate-800 truncate">
                        {item.title}
                      </span>
                      <span className="block text-[11px] text-slate-500">
                        {formatMinutes(item.seconds)} •{' '}
                        {item.chars.toLocaleString('id-ID')} karakter •{' '}
                        {item.days} hari
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="text-[11px] text-slate-500">
              Dipilih: {selectedTotals.days} hari •{' '}
              {selectedTotals.minutes.toLocaleString('id-ID')} menit •{' '}
              {selectedTotals.chars.toLocaleString('id-ID')} karakter
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleClose}
            disabled={importing}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={
              importing ||
              parsing ||
              !parsed ||
              !parsed.titles.length ||
              selectedTotals.days === 0
            }
            onClick={() => void handleImport()}
            className="btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {importing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileArchive className="w-3.5 h-3.5" />
            )}
            {importing ? 'Mengimpor…' : 'Impor ke Philia'}
          </button>
        </div>
      </div>
    </div>
  );
};
