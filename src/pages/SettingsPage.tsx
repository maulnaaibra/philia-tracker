import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Languages,
  ArrowLeft,
  Bell,
  Download,
  Loader2,
  Palette,
  Send,
  Trash2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AppearanceControlsContent } from '../components/WallpaperCustomizerPopover';
import { supabase } from '../lib/supabase';
import {
  loadDiscordNotifyEnabled,
  saveDiscordNotifyEnabled,
  testDiscordWebhook,
  type DiscordNotifyResult,
} from '../lib/discordNotify';
import {
  exportWorkspaceJson,
  loadDemoLogs,
  loadUserGoals,
  parseWorkspaceBackup,
  saveUserGoals,
} from '../lib/demoData';
import { useAuth } from '../context/AuthContext';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { LinkedAccountsSection } from '../components/LinkedAccountsSection';
import { JejakSettingsSection } from '../components/JejakSettingsSection';
import { useI18n } from '../lib/i18n';
import type { ImmersionLog } from '../types';
import { getLocalDateString } from '../utils/stats';

export const SettingsPage: React.FC = () => {
  const { t } = useI18n();
  const { user, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const [migratingLogs, setMigratingLogs] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteWord, setDeleteWord] = useState('');
  const [discordAutoSend, setDiscordAutoSend] = useState<boolean>(() =>
    loadDiscordNotifyEnabled()
  );
  const [testingDiscord, setTestingDiscord] = useState(false);
  const [discordTestResult, setDiscordTestResult] =
    useState<DiscordNotifyResult | null>(null);

  const handleToggleDiscordAutoSend = (next: boolean) => {
    setDiscordAutoSend(next);
    saveDiscordNotifyEnabled(next);
    toast.success(
      next
        ? 'Notifikasi Discord otomatis diaktifkan.'
        : 'Notifikasi Discord otomatis dimatikan.'
    );
  };

  const handleTestDiscord = async () => {
    setTestingDiscord(true);
    setDiscordTestResult(null);
    const result = await testDiscordWebhook();
    setDiscordTestResult(result);
    setTestingDiscord(false);
    if (result.ok) {
      toast.success(
        `Tes koneksi Philia Tracker → Discord berhasil (HTTP ${result.discordStatus ?? 200}).`
      );
    } else {
      toast.error(result.error || 'Gagal mengirim pesan uji coba ke Discord.');
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (!user) return;
    const localLogs = loadDemoLogs();
    if (localLogs.length === 0) {
      toast('Tidak ada data lokal untuk disinkronkan.');
      return;
    }
    setMigratingLogs(true);
    try {
      const rows = localLogs.map((l) => ({
        user_id: user.id,
        title: l.title,
        category: l.category,
        duration_minutes: l.duration_minutes,
        cards_mined: l.cards_mined,
        notes: l.notes,
        logged_date: l.logged_date,
      }));
      const { error } = await supabase.from('immersion_logs').insert(rows);
      if (error) throw error;
      toast.success(
        `${rows.length} catatan lokal berhasil diunggah ke akun cloud!`
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal menyinkronkan data ke cloud'
      );
    } finally {
      setMigratingLogs(false);
    }
  };


  const handleDeleteAccount = async () => {
    if (!user) return;
    if (deleteWord.trim().toUpperCase() !== 'HAPUS') {
      toast.error('Ketik HAPUS untuk konfirmasi.');
      return;
    }
    setDeletingAccount(true);
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.refreshSession();
      if (sessionErr || !sessionData.session?.access_token) {
        toast.error('Sesi login sudah tidak aktif atau akun sudah terhapus. Silakan keluar lalu masuk ulang.');
        return;
      }
      const { error } = await supabase.functions.invoke('delete-account', {
        body: {},
        headers: {
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
      });
      if (error) {
        const status = (error as { context?: { status?: number } }).context?.status;
        if (status === 401) {
          toast.error('Sesi login sudah tidak valid atau akun sudah terhapus. Silakan keluar lalu masuk ulang.');
          return;
        }
        throw error;
      }
      toast.success('Akun dihapus. Sampai jumpa!');
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menghapus akun.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleExport = async () => {
    if (!user) return;
    setBackingUp(true);
    try {
      const { data, error } = await supabase
        .from('immersion_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('logged_date', { ascending: false });
      if (error) throw error;

      const logs = (data as ImmersionLog[]) ?? [];
      const goals = loadUserGoals(user.id);
      const json = exportWorkspaceJson(logs, profile, goals);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `immersiontrack-backup-${getLocalDateString()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(`Backup JSON berhasil diunduh (${logs.length} sesi)`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengekspor data backup'
      );
    } finally {
      setBackingUp(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setBackingUp(true);
    try {
      const text = await file.text();
      const backup = parseWorkspaceBackup(text);
      if (backup.logs.length > 0) {
        const rows = backup.logs.map((l) => ({
          user_id: user.id,
          title: l.title,
          category: l.category,
          duration_minutes: l.duration_minutes,
          cards_mined: l.cards_mined,
          notes: l.notes,
          logged_date: l.logged_date,
        }));
        const { error } = await supabase.from('immersion_logs').insert(rows);
        if (error) throw error;
      }
      if (backup.goals.length > 0) {
        saveUserGoals(user.id, backup.goals);
      }
      if (backup.profile) {
        await supabase.from('profiles').upsert({
          full_name: backup.profile.full_name ?? null,
          target_language: backup.profile.target_language ?? 'Japanese',
          daily_goal_minutes: backup.profile.daily_goal_minutes ?? 90,
          id: user.id,
        });
        await refreshProfile();
      }
      toast.success(
        `Backup dipulihkan ke cloud (${backup.logs.length} sesi immersion)!`
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membaca file backup'
      );
    } finally {
      setBackingUp(false);
      e.target.value = '';
    }
  };

  return (
    <div className="app-bg-canvas text-slate-900 px-4 py-10">
      <div className="max-w-2xl mx-auto space-y-6 animate-fade-up">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-rose-600 app-canvas-subtitle transition"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('settings.backToDashboard')}
        </Link>

        <div className="card-pro p-6 space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-600">
              <Languages className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <h2 className="text-base font-extrabold text-slate-900">
                {t('settings.language')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('settings.languageHint')}
              </p>
              <div className="mt-2">
                <LanguageSwitcher />
              </div>
            </div>
          </div>
        </div>

        <div className="card-pro p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600">
              <Palette className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {t('settings.appearanceTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('settings.appearanceDesc')}
              </p>
            </div>
          </div>

          <AppearanceControlsContent />
        </div>

        {!user && (
        <div className="card-pro p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {t('settings.dataTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {t('settings.dataDesc')}
              </p>
            </div>
            {user && (
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1.5 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                {t('settings.rls')}
              </span>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={backingUp}
              onClick={handleExport}
              className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-300 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4 text-rose-600" />
              {t('settings.export')}
            </button>

            <button
              type="button"
              disabled={backingUp}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-slate-300 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-4 h-4 text-slate-500" />
              {t('settings.import')}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
          </div>

          {user && loadDemoLogs().length > 0 && (
            <button
              type="button"
              disabled={migratingLogs}
              onClick={handleMigrateLocalToCloud}
              className="w-full px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {migratingLogs
                ? t('settings.syncing')
                : t('settings.syncLocal')}
            </button>
          )}
        </div>
        )}

        <JejakSettingsSection />

        {user && (
          <div className="card-pro p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-600 shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-extrabold text-slate-900">
                  Notifikasi Channel Discord
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Kirim otomatis ringkasan sesi baru dari <strong>Catat Sesi</strong> &amp; timer selesai ke channel Discord lewat Supabase Edge Function{' '}
                  <code className="font-mono text-[11px]">discord-notify</code>{' '}
                  (secret server <code className="font-mono text-[11px]">DISCORD_WEBHOOK_URL</code>).
                </p>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 py-2 cursor-pointer select-none">
              <span className="text-xs font-semibold text-slate-700">
                Kirim otomatis saat Catat Sesi / timer selesai
              </span>
              <input
                type="checkbox"
                checked={discordAutoSend}
                onChange={(e) => handleToggleDiscordAutoSend(e.target.checked)}
                className="w-4 h-4 accent-sky-500 cursor-pointer shrink-0"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={testingDiscord}
                onClick={() => void handleTestDiscord()}
                className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                {testingDiscord ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {testingDiscord ? 'Mengirim tes…' : 'Tes Kirim ke Discord'}
              </button>
            </div>

            {discordTestResult && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-1 break-words ${
                  discordTestResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                {discordTestResult.ok ? (
                  <div className="font-semibold">
                    Terkirim ke Discord (HTTP {discordTestResult.discordStatus ?? 200}
                    {discordTestResult.messageId
                      ? ` · ID ${discordTestResult.messageId}`
                      : ''}
                    )
                  </div>
                ) : (
                  <>
                    <div className="font-bold">
                      Gagal ({discordTestResult.code || 'ERROR'}
                      {discordTestResult.discordStatus
                        ? ` · Discord HTTP ${discordTestResult.discordStatus}`
                        : discordTestResult.httpStatus
                          ? ` · HTTP ${discordTestResult.httpStatus}`
                          : ''}
                      )
                    </div>
                    <div>{discordTestResult.error}</div>
                    {discordTestResult.hint && (
                      <div className="opacity-85">{discordTestResult.hint}</div>
                    )}
                    {discordTestResult.discordBody && (
                      <pre className="mt-1.5 p-2 rounded-lg bg-black/5 font-mono text-[10px] whitespace-pre-wrap break-all overflow-x-auto">
                        {discordTestResult.discordBody}
                      </pre>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <LinkedAccountsSection />

        <div className="card-pro p-6 space-y-3 border-red-200/80 bg-red-50/40">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-red-100 border border-red-200 text-red-600">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                Hapus Akun
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Menghapus akun beserta profil, riwayat sesi, dan data library
                secara permanen. Tindakan ini tidak bisa dibatalkan.
              </p>
            </div>
          </div>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Hapus Akun Saya
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-red-700">
                Ketik <span className="font-mono">HAPUS</span> lalu klik tombol
                merah untuk konfirmasi.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={deleteWord}
                  onChange={(e) => setDeleteWord(e.target.value)}
                  placeholder="HAPUS"
                  className="px-3 py-2 rounded-xl bg-white border border-red-200 text-sm font-mono w-40 focus:outline-none focus:border-red-500"
                />
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => void handleDeleteAccount()}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {deletingAccount ? 'Menghapus…' : 'Ya, hapus permanen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    setDeleteWord('');
                  }}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
