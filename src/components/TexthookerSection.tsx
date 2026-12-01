import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Eraser,
  Loader2,
  Pause,
  Play,
  Save,
  Timer as TimerIcon,
  Type,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import type { PrimaryMediaCategory } from '../types';

interface TexthookerSectionProps {
  userId?: string;
  onSaved?: () => void;
}

const TEXT_KEY = 'philia_texthooker_text_v1';

const CATEGORIES: Array<{ id: PrimaryMediaCategory; label: string }> = [
  { id: 'visual_novel', label: 'Visual Novel' },
  { id: 'light_novel', label: 'Light Novel / Novel' },
  { id: 'manga', label: 'Manga' },
  { id: 'book', label: 'Buku' },
];

function countChars(text: string): number {
  return (text.match(/[^\s]/g) ?? []).length;
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h.toString().padStart(2, '0')}:${m
    .toString()
    .padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

export const TexthookerSection: React.FC<TexthookerSectionProps> = ({
  userId,
  onSaved,
}) => {
  const [text, setText] = useState(() => {
    try {
      return localStorage.getItem(TEXT_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [elapsedBase, setElapsedBase] = useState(0);
  const [runStart, setRunStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [title, setTitle] = useState('');
  const [category, setCategory] =
    useState<PrimaryMediaCategory>('visual_novel');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(TEXT_KEY, text);
    } catch {
      // ignore
    }
  }, [text]);

  const chars = useMemo(() => countChars(text), [text]);
  const uniqueChars = useMemo(() => new Set(text.replace(/\s/g, '')).size, [text]);
  const elapsedMs =
    elapsedBase + (runStart !== null ? Math.max(0, now - runStart) : 0);
  const minutes = Math.floor(elapsedMs / 60000);
  const perMinute = minutes > 0 ? Math.round(chars / minutes) : 0;

  const handleChange = (value: string) => {
    setText(value);
  };

  const handleToggleTimer = () => {
    if (runStart !== null) {
      setElapsedBase((prev) => prev + Math.max(0, Date.now() - runStart));
      setRunStart(null);
      setNow(Date.now());
    } else {
      setRunStart(Date.now());
      setNow(Date.now());
    }
  };

  const handleClear = () => {
    if (text && !window.confirm('Hapus semua teks dan mulai sesi baru?')) {
      return;
    }
    setText('');
    setElapsedBase(0);
    setRunStart(null);
    setNow(Date.now());
  };

  const handleSave = async () => {
    if (!userId) {
      toast.error('Sesi belum siap. Coba muat ulang.');
      return;
    }
    const charCount = countChars(text);
    if (charCount < 10) {
      toast.error('Belum ada teks yang dibaca.');
      return;
    }
    const durationMinutes = Math.max(1, Math.round(elapsedMs / 60000));
    setSaving(true);
    try {
      const today = new Date();
      const loggedDate = `${today.getFullYear()}-${String(
        today.getMonth() + 1
      ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const { error } = await supabase.from('immersion_logs').insert({
        user_id: userId,
        title: title.trim() || 'Texthooker — Visual Novel',
        category,
        duration_minutes: durationMinutes,
        cards_mined: 0,
        characters_read: charCount,
        notes: 'Texthooker',
        logged_date: loggedDate,
      });
      if (error) throw error;
      toast.success(
        `Sesi disimpan: ${durationMinutes} menit • ${charCount.toLocaleString(
          'id-ID'
        )} karakter`
      );
      onSaved?.();
      setText('');
      setElapsedBase(0);
      setRunStart(null);
      setNow(Date.now());
      setTitle('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan sesi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-tab-in">
      <div className="card-pro p-5 space-y-3">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">
              Texthooker — Catat Baca Sekali Klik
            </h2>
            <p className="text-xs text-slate-500">
              Tempel teks Jepang dari game/novel (Anki, Yomitan, clipboard) lalu
              simpan sebagai sesi membaca. Karakter terhitung otomatis.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-mono font-bold inline-flex items-center gap-1.5">
              <TimerIcon className="w-3.5 h-3.5" />
              {formatDuration(elapsedMs)}
            </span>
            <button
              type="button"
              onClick={handleToggleTimer}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                runStart !== null
                  ? 'bg-amber-500 hover:bg-amber-600 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              {runStart !== null ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              {runStart !== null ? 'Jeda' : elapsedBase > 0 ? 'Lanjut' : 'Mulai'}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
              <Type className="w-3 h-3" />
              Karakter
            </div>
            <div className="text-sm font-extrabold font-mono text-slate-900">
              {chars.toLocaleString('id-ID')}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Unik
            </div>
            <div className="text-sm font-extrabold font-mono text-slate-900">
              {uniqueChars.toLocaleString('id-ID')}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              Menit
            </div>
            <div className="text-sm font-extrabold font-mono text-slate-900">
              {minutes}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-500">
              Karakter/menit
            </div>
            <div className="text-sm font-extrabold font-mono text-rose-600">
              {perMinute.toLocaleString('id-ID')}
            </div>
          </div>
        </div>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Tempel teks Jepang di sini… (Ctrl+V)"
          className="w-full min-h-[280px] p-4 rounded-2xl bg-slate-50 border border-slate-200 text-sm leading-relaxed text-slate-800 focus:outline-none focus:border-rose-500 focus:bg-white resize-y font-japanese"
        />

        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <label className="flex-1 space-y-1">
            <span className="text-[11px] font-bold text-slate-600">
              Judul / sumber
            </span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Mis. とあるゲーム — Chapter 3"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500 focus:bg-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-bold text-slate-600">
              Kategori
            </span>
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as PrimaryMediaCategory)
              }
              className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 focus:outline-none focus:border-rose-500 cursor-pointer"
            >
              {CATEGORIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={saving || chars < 10}
            onClick={() => void handleSave()}
            className="btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Simpan Sesi
          </button>
        </div>
      </div>

      <div className="card-pro p-4 text-[11px] text-slate-500 flex items-start gap-2">
        <BookOpen className="w-4 h-4 text-rose-600 shrink-0" />
        <p>
          Tips: gunakan fitur salin teks dari Yomitan/Anki atau clipboard
          texthooker, tempel di sini, lalu tekan Mulai saat mulai membaca dan
          Simpan Sesi saat selesai. Timer tidak berjalan otomatis.
        </p>
      </div>
    </div>
  );
};
