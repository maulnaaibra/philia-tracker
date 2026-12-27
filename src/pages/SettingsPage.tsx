import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Loader2, Send, Upload } from 'lucide-react';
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
  DEFAULT_DISCORD_BRIDGE_URL,
  checkDiscordBridgeHealth,
  loadDiscordRpcConfig,
  normalizeDiscordBridgeUrl,
  saveDiscordRpcConfig,
  type DiscordBridgeHealth,
} from '../lib/discordRpcClient';
import {
  exportWorkspaceJson,
  loadDemoLogs,
  loadUserGoals,
  parseWorkspaceBackup,
  saveUserGoals,
} from '../lib/demoData';
import { useAuth } from '../context/AuthContext';
import { LinkedAccountsSection } from '../components/LinkedAccountsSection';
import { JejakSettingsSection } from '../components/JejakSettingsSection';
import { LANGUAGES, useI18n, type Language } from '../lib/i18n';
import type { ImmersionLog } from '../types';
import { getLocalDateString } from '../utils/stats';
import '../styles/dashboard.css';

export const SettingsPage: React.FC = () => {
  const { t, lang, setLang } = useI18n();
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
  const [rpcConfig, setRpcConfig] = useState(() => loadDiscordRpcConfig());
  const [rpcUrlDraft, setRpcUrlDraft] = useState(() => loadDiscordRpcConfig().bridgeUrl);
  const [checkingRpc, setCheckingRpc] = useState(false);
  const [rpcHealth, setRpcHealth] = useState<DiscordBridgeHealth | null>(null);

  useEffect(() => {
    if (!rpcConfig.enabled) return;
    let active = true;
    void checkDiscordBridgeHealth(rpcConfig.bridgeUrl).then((res) => {
      if (active) setRpcHealth(res);
    });
    return () => {
      active = false;
    };
  }, [rpcConfig.enabled, rpcConfig.bridgeUrl]);

  const handleToggleRpc = (nextEnabled: boolean) => {
    const normalized = normalizeDiscordBridgeUrl(rpcUrlDraft);
    const next = { enabled: nextEnabled, bridgeUrl: normalized };
    setRpcConfig(next);
    setRpcUrlDraft(normalized);
    saveDiscordRpcConfig(next);
    if (!nextEnabled) {
      setRpcHealth(null);
    }
  };

  const handleSaveRpcUrl = (raw: string) => {
    const normalized = normalizeDiscordBridgeUrl(raw);
    const next = { enabled: rpcConfig.enabled, bridgeUrl: normalized };
    setRpcUrlDraft(normalized);
    setRpcConfig(next);
    saveDiscordRpcConfig(next);
    return normalized;
  };

  const handleCheckRpcBridge = async () => {
    const url = handleSaveRpcUrl(rpcUrlDraft);
    setCheckingRpc(true);
    const health = await checkDiscordBridgeHealth(url);
    setRpcHealth(health);
    setCheckingRpc(false);
  };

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
        toast.error(
          'Sesi login sudah tidak aktif atau akun sudah terhapus. Silakan keluar lalu masuk ulang.'
        );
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
          toast.error(
            'Sesi login sudah tidak valid atau akun sudah terhapus. Silakan keluar lalu masuk ulang.'
          );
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
    <div
      data-app-surface="dashboard"
      className="philia-dashboard-shell app-bg-canvas db-settings-shell"
    >
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-fade-up">
        <header className="space-y-3">
          <Link to="/dashboard" className="db-btn-text">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('settings.backToDashboard')}</span>
          </Link>
          <div>
            <h1 className="db-page-title">Pengaturan</h1>
            <p className="db-muted mt-1">
              Bahasa, tampilan, filter Jejak Immersion, notifikasi Discord, dan akun terhubung.
            </p>
          </div>
        </header>

        {/* 1. Bahasa tampilan */}
        <section
          className="db-settings-section flex items-center justify-between gap-4 flex-wrap"
        >
          <div className="min-w-0">
            <h2 className="db-section-title">{t('settings.language')}</h2>
            <p className="db-muted mt-0.5">{t('settings.languageHint')}</p>
          </div>
          <div className="db-segmented shrink-0" role="group" aria-label="Language">
            {LANGUAGES.map((item) => (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-pressed={lang === item.id}
                data-active={lang === item.id ? 'true' : undefined}
                onClick={() => setLang(item.id as Language)}
                className="db-segmented-item"
              >
                {item.short}
              </button>
            ))}
          </div>
        </section>

        {/* 2. Tampilan, wallpaper & warna */}
        <section className="db-settings-section space-y-5">
          <div>
            <h2 className="db-section-title">{t('settings.appearanceTitle')}</h2>
            <p className="db-muted mt-0.5">{t('settings.appearanceDesc')}</p>
          </div>
          <AppearanceControlsContent />
        </section>

        {/* 3. Data & backup (guest) */}
        {!user && (
          <section className="db-settings-section space-y-4">
            <div>
              <h2 className="db-section-title">{t('settings.dataTitle')}</h2>
              <p className="db-muted mt-0.5">{t('settings.dataDesc')}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={backingUp}
                onClick={handleExport}
                className="db-btn-outline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('settings.export')}</span>
              </button>
              <button
                type="button"
                disabled={backingUp}
                onClick={() => fileInputRef.current?.click()}
                className="db-btn-outline"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{t('settings.import')}</span>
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
                className="db-btn-secondary"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {migratingLogs ? t('settings.syncing') : t('settings.syncLocal')}
                </span>
              </button>
            )}
          </section>
        )}

        {/* 4. Jejak Immersion (Profil) */}
        <section className="db-settings-section">
          <JejakSettingsSection />
        </section>

        {/* 5. Notifikasi Channel Discord */}
        {user && (
          <section className="db-settings-section space-y-4">
            <div className="space-y-1">
              <h2 className="db-section-title">Notifikasi channel Discord</h2>
              <p className="db-muted leading-relaxed">
                Kirim otomatis ringkasan sesi baru dari Catat Sesi &amp; timer selesai ke
                channel Discord lewat Edge Function{' '}
                <code className="font-mono text-[11px]">discord-notify</code> (secret{' '}
                <code className="font-mono text-[11px]">DISCORD_WEBHOOK_URL</code>).
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={discordAutoSend}
              onClick={() => handleToggleDiscordAutoSend(!discordAutoSend)}
              className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
              style={{
                borderTop: '1px solid var(--db-border)',
                borderBottom: '1px solid var(--db-border)',
              }}
            >
              <span className="text-sm font-medium" style={{ color: 'var(--db-ink)' }}>
                Kirim otomatis saat Catat Sesi / timer selesai
              </span>
              <span
                className="db-switch"
                data-checked={discordAutoSend ? 'true' : 'false'}
                aria-hidden="true"
              >
                <span className="db-switch-thumb" />
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={testingDiscord}
                onClick={() => void handleTestDiscord()}
                className="db-btn-secondary"
              >
                {testingDiscord ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {testingDiscord ? 'Mengirim tes…' : 'Tes Kirim ke Discord'}
                </span>
              </button>
            </div>

            {discordTestResult && (
              <div
                className="db-note-bar space-y-1 break-words"
                data-tone={discordTestResult.ok ? 'ok' : 'danger'}
              >
                {discordTestResult.ok ? (
                  <div className="font-medium tabular-nums">
                    Terkirim ke Discord (HTTP {discordTestResult.discordStatus ?? 200}
                    {discordTestResult.messageId
                      ? ` · ID ${discordTestResult.messageId}`
                      : ''}
                    )
                  </div>
                ) : (
                  <>
                    <div className="font-semibold tabular-nums">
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
                      <div className="db-muted">{discordTestResult.hint}</div>
                    )}
                    {discordTestResult.discordBody && (
                      <pre
                        className="mt-1.5 p-2 rounded-[6px] font-mono text-[10.5px] whitespace-pre-wrap break-all overflow-x-auto"
                        style={{
                          backgroundColor: 'var(--db-surface-subtle)',
                          border: '1px solid var(--db-border)',
                          color: 'var(--db-ink)',
                        }}
                      >
                        {discordTestResult.discordBody}
                      </pre>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {/* 5b. Discord Rich Presence (Lokal) */}
        <section className="db-settings-section space-y-4">
          <div className="space-y-1">
            <h2 className="db-section-title">Discord Rich Presence (Lokal)</h2>
            <p className="db-muted leading-relaxed">
              Tampilkan aktivitas membaca live <strong style={{ color: 'var(--db-ink)' }}>Philia Reader</strong>{' '}
              (judul novel, cover buku, status Reading/Paused, dan timer) di profil Discord Desktop
              melalui bridge lokal{' '}
              <code className="font-mono text-[11px]">discord-bridge/</code>.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={rpcConfig.enabled}
            onClick={() => handleToggleRpc(!rpcConfig.enabled)}
            className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
            style={{
              borderTop: '1px solid var(--db-border)',
              borderBottom: '1px solid var(--db-border)',
            }}
          >
            <span className="text-sm font-medium" style={{ color: 'var(--db-ink)' }}>
              Aktifkan Discord Rich Presence (Philia Reader)
            </span>
            <span
              className="db-switch"
              data-checked={rpcConfig.enabled ? 'true' : 'false'}
              aria-hidden="true"
            >
              <span className="db-switch-thumb" />
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={rpcUrlDraft}
              onChange={(e) => setRpcUrlDraft(e.target.value)}
              onBlur={() => handleSaveRpcUrl(rpcUrlDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleSaveRpcUrl(rpcUrlDraft);
                  e.currentTarget.blur();
                }
              }}
              placeholder={DEFAULT_DISCORD_BRIDGE_URL}
              aria-label="URL Discord RPC Bridge"
              className="db-input flex-1 min-w-[210px] font-mono text-xs"
            />
            <button
              type="button"
              disabled={checkingRpc}
              onClick={() => void handleCheckRpcBridge()}
              className="db-btn-secondary shrink-0"
            >
              {checkingRpc && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{checkingRpc ? 'Mengecek…' : 'Cek'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--db-ink-muted)' }}>
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: !rpcConfig.enabled && !rpcHealth
                  ? 'var(--db-border-strong, #64748b)'
                  : rpcHealth?.reachable && rpcHealth.discordConnected
                    ? '#10b981'
                    : rpcHealth?.reachable
                      ? '#38bdf8'
                      : '#f59e0b',
              }}
            />
            <span>
              {!rpcConfig.enabled && !rpcHealth
                ? 'Nonaktif'
                : checkingRpc
                  ? 'Mengecek koneksi bridge lokal…'
                  : rpcHealth?.reachable && rpcHealth.discordConnected
                    ? `Terhubung ke Discord${rpcHealth.discordUser ? ` (${rpcHealth.discordUser})` : ''}`
                    : rpcHealth?.reachable
                      ? 'Bridge aktif · Menunggu Discord Desktop'
                      : rpcHealth
                        ? 'Bridge tidak aktif — jalankan discord-bridge/start-bridge.bat'
                        : 'Siap digunakan saat bridge aktif'}
            </span>
          </div>
        </section>

        {/* 6. Akun terhubung */}
        <section className="db-settings-section">
          <LinkedAccountsSection />
        </section>

        {/* 7. Zona bahaya */}
        <section className="db-settings-section space-y-4 pb-12">
          <div className="space-y-1">
            <h2 className="db-section-title" style={{ color: 'var(--db-danger)' }}>
              Hapus akun
            </h2>
            <p className="db-muted">
              Menghapus akun beserta profil, riwayat sesi, dan data library secara permanen.
              Tindakan ini tidak bisa dibatalkan.
            </p>
          </div>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="db-btn-danger"
            >
              Hapus Akun Saya
            </button>
          ) : (
            <div className="space-y-2.5">
              <p className="db-muted">
                Ketik <code className="font-mono font-semibold" style={{ color: 'var(--db-ink)' }}>HAPUS</code> untuk konfirmasi penghapusan permanen.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={deleteWord}
                  onChange={(e) => setDeleteWord(e.target.value)}
                  placeholder="HAPUS"
                  className="db-input font-mono w-40"
                />
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => void handleDeleteAccount()}
                  className="db-btn-danger"
                >
                  {deletingAccount ? 'Menghapus…' : 'Ya, hapus permanen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    setDeleteWord('');
                  }}
                  className="db-btn-outline"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
