import React, { useEffect, useMemo, useState } from 'react';
import {
  Link2,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ASTRA_DISCORD_AUTH_URL,
  ASTRA_JLPT_LEVELS,
  ASTRA_LEADERBOARD_URL,
  loadAstraSyncStore,
  parseAstraLeaderboardPaste,
  saveAstraSyncStore,
  type AstraJlptLevel,
  type AstraLeaderboardCategory,
  type AstraSyncStore,
} from '../lib/astraLeaderboard';
import type { AstraExamSummary } from '../lib/publicShowcase';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { ExtendedUserProfile } from '../lib/profileMeta';

interface AstraConnectModalProps {
  open: boolean;
  profile: ExtendedUserProfile;
  onClose: () => void;
  onSave: (
    updated: ExtendedUserProfile
  ) => Promise<{ ok: boolean; error?: string }>;
  onStoreChange: (store: AstraSyncStore) => void;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

export const AstraConnectModal: React.FC<AstraConnectModalProps> = ({
  open,
  profile,
  onClose,
  onSave,
  onStoreChange,
}) => {
  const [discordHandle, setDiscordHandle] = useState('');
  const [astraName, setAstraName] = useState('');
  const [examLevel, setExamLevel] = useState<AstraJlptLevel>('N4');
  const [correct, setCorrect] = useState('0');
  const [total, setTotal] = useState('75');
  const [duration, setDuration] = useState('0:00');
  const [examDate, setExamDate] = useState(todayIso());
  const [linkingDiscord, setLinkingDiscord] = useState(false);
  const [saving, setSaving] = useState(false);

  const [pasteCategory, setPasteCategory] =
    useState<AstraLeaderboardCategory>('jlpt_exam');
  const [pasteLevel, setPasteLevel] = useState<AstraJlptLevel>('N4');
  const [pasteText, setPasteText] = useState('');
  const [syncing, setSyncing] = useState(false);

  const handleLinkDiscord = async () => {
    if (!isSupabaseConfigured) {
      toast.error('Layanan autentikasi belum siap.');
      return;
    }
    setLinkingDiscord(true);
    try {
      const { error } = await supabase.auth.linkIdentity({
        provider: 'discord',
        options: {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}auth/callback`,
        },
      });
      if (error) throw error;
      toast.success('Lanjutkan di Discord untuk menautkan akun…');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/manual linking|not enabled/i.test(msg)) {
        toast.error('Penautan akun belum diaktifkan di Supabase.');
      } else if (/provider is not enabled|unsupported provider/i.test(msg)) {
        toast.error('Discord OAuth belum aktif.');
      } else {
        toast.error(msg || 'Gagal menautkan Discord.');
      }
    } finally {
      setLinkingDiscord(false);
    }
  };

  useEffect(() => {
  if (!open) return;
    setDiscordHandle(profile.discord_handle || '');
    setAstraName(profile.astra_display_name || '');
    const exam = profile.astra_exam;
    setExamLevel(exam?.level ?? 'N4');
    setCorrect(String(exam?.correct ?? 0));
    setTotal(String(exam?.total ?? 75));
    setDuration(exam?.durationText ?? '0:00');
    setExamDate(exam?.date ?? todayIso());
  }, [open, profile]);

  const store = useMemo(() => loadAstraSyncStore(), [open]);

  if (!open) return null;

  const handleSave = async () => {
    const cleanDuration = duration.trim();
    if (!/^\d+:\d{2}(?::\d{2})?$/.test(cleanDuration)) {
      toast.error('Format durasi harus mm:ss atau h:mm:ss (contoh 1:28:36).');
      return;
    }
    const safeTotal = Math.max(1, Number(total) || 1);
    const safeCorrect = Math.max(0, Math.min(safeTotal, Number(correct) || 0));
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(examDate)
      ? examDate
      : todayIso();

    const astraExam: AstraExamSummary | null =
      safeCorrect > 0
        ? {
            level: examLevel,
            correct: safeCorrect,
            total: safeTotal,
            percentage: Math.round((safeCorrect / safeTotal) * 100),
            durationText: cleanDuration,
            date: safeDate,
          }
        : null;

    setSaving(true);
    try {
      const res = await onSave({
        ...profile,
        discord_handle: discordHandle.trim(),
        astra_display_name: astraName.trim(),
        astra_exam: astraExam,
      });
      if (!res.ok) {
        toast.error(res.error || 'Gagal menyimpan koneksi astraJLPT.');
        return;
      }
      toast.success('Koneksi astraJLPT disimpan');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleSync = () => {
    if (!pasteText.trim()) {
      toast.error('Tempel dulu teks/HTML dari halaman leaderboard astraJLPT.');
      return;
    }
    setSyncing(true);
    try {
      const parsed = parseAstraLeaderboardPaste(
        pasteText,
        pasteCategory,
        pasteLevel
      );
      const next: AstraSyncStore = {
        updatedAt: new Date().toISOString(),
        examsByLevel: { ...store.examsByLevel },
        weeklyEntries: [...store.weeklyEntries],
        knownCardsEntries: [...store.knownCardsEntries],
      };

      if (parsed.exams.length > 0) {
        next.examsByLevel[pasteLevel] = parsed.exams;
      }
      if (parsed.weekly.length > 0) {
        next.weeklyEntries = parsed.weekly;
      }
      if (parsed.knownCards.length > 0) {
        next.knownCardsEntries = parsed.knownCards;
      }

      const totalParsed =
        parsed.exams.length + parsed.weekly.length + parsed.knownCards.length;
      if (totalParsed === 0) {
        toast.error(
          'Tidak ada baris yang terbaca. Pastikan kamu menyalin bagian daftar peringkat, bukan seluruh halaman kosong.'
        );
        return;
      }

      saveAstraSyncStore(next);
      onStoreChange(next);
      toast.success(`${totalParsed} entri astraJLPT berhasil disinkronkan.`);
      setPasteText('');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[260] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-[4px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="relative w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto border p-5 sm:p-6 space-y-5 animate-scale-in rounded-b-none sm:rounded-2xl shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
          borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#5865F2] to-[#3f48c4] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2
                className="text-base sm:text-lg font-semibold"
                style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
              >
                Hubungkan Discord / astraJLPT
              </h2>
              <p
                className="text-xs"
                style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
              >
                Data tersimpan di profil Supabase-mu dan langsung tampil di
                leaderboard komunitas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer"
            style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => void handleLinkDiscord()}
            disabled={linkingDiscord}
            className="w-full py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4a55d8] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
          >
            <Link2 className="w-4 h-4" />
            {linkingDiscord ? 'Membuka Discord…' : 'Hubungkan dengan Discord'}
          </button>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Klik tombol di atas untuk menautkan akun Discord lewat OAuth. Kalau
            tidak muncul apa-apa, isi username Discord manual di bawah atau
            masuk lewat{' '}
            <a
              href={ASTRA_DISCORD_AUTH_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-[#4752C4] hover:underline"
            >
              astraJLPT
            </a>
            .
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600">
              Username Discord
            </span>
            <input
              type="text"
              value={discordHandle}
              onChange={(e) => setDiscordHandle(e.target.value)}
              placeholder="ibracihuy17"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium focus:outline-none focus:border-rose-500 focus:bg-white"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[11px] font-bold text-slate-600">
              Nama Tampilan di astraJLPT
            </span>
            <input
              type="text"
              value={astraName}
              onChange={(e) => setAstraName(e.target.value)}
              placeholder="MAUL"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium focus:outline-none focus:border-rose-500 focus:bg-white"
            />
          </label>
        </div>

        {false && (
        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-600">
            Skor Ujian astraJLPT (opsional)
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="space-y-1 block">
              <span className="text-[10px] font-mono text-slate-500">Level</span>
              <select
                value={examLevel}
                onChange={(e) => setExamLevel(e.target.value as AstraJlptLevel)}
                className="w-full px-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:border-rose-500"
              >
                {ASTRA_JLPT_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-[10px] font-mono text-slate-500">Benar</span>
              <input
                type="number"
                min={0}
                value={correct}
                onChange={(e) => setCorrect(e.target.value)}
                className="w-full px-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:border-rose-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[10px] font-mono text-slate-500">Total</span>
              <input
                type="number"
                min={1}
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                className="w-full px-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:border-rose-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[10px] font-mono text-slate-500">Durasi</span>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="1:28:36"
                className="w-full px-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:border-rose-500"
              />
            </label>
          </div>
          <label className="space-y-1 block">
            <span className="text-[10px] font-mono text-slate-500">
              Tanggal ujian
            </span>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold focus:outline-none focus:border-rose-500"
            />
          </label>
        </div>

        )}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="btn-crimson w-full py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Menyimpan...' : 'Simpan Koneksi & Skor'}
        </button>

        {false && (
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Sinkron cepat dari astraJLPT
              </h3>
              <p className="text-[11px] text-slate-500">
                Salin daftar peringkat dari{' '}
                <a
                  href={ASTRA_LEADERBOARD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-rose-600 hover:underline"
                >
                  astra.philiaspace.my.id/leaderboard
                </a>{' '}
                lalu tempel di sini.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={pasteCategory}
                onChange={(e) =>
                  setPasteCategory(e.target.value as AstraLeaderboardCategory)
                }
                className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold focus:outline-none"
              >
                <option value="jlpt_exam">JLPT exam</option>
                <option value="this_week">This week</option>
                <option value="known_cards">Known cards</option>
              </select>
              <select
                value={pasteLevel}
                onChange={(e) => setPasteLevel(e.target.value as AstraJlptLevel)}
                className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold focus:outline-none"
              >
                {ASTRA_JLPT_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={4}
            placeholder={'#1  常に一歩一歩\n47/75 right · 1:28:36 · 2026-11-29\n63%'}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono focus:outline-none focus:border-rose-500 focus:bg-white"
          />

          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="w-full py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {syncing ? 'Menyinkronkan...' : 'Sinkronkan Data Tempelan'}
          </button>
        </div>
        )}
      </div>
    </div>
  );
};
