import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  probeDiscordCompanion,
  resetDiscordPresenceTimer,
  saveDiscordPresencePrefs,
  subscribeDiscordPresenceState,
  type DiscordPresenceRuntimeState,
} from '../lib/readerPresenceBridge';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface PairedDeviceRow {
  id: string;
  name: string;
  created_at: string;
  last_seen_at: string | null;
}

interface AnkiAddonCardProps {
  compact?: boolean;
}

export const AnkiAddonCard: React.FC<AnkiAddonCardProps> = ({
  compact = false,
}) => {
  const baseUrl = import.meta.env.BASE_URL;
  const addonDownloadHref = `${baseUrl}anki-addon/philia-tracker.ankiaddon`;
  const windowsDownloadHref = `${baseUrl}downloads/Philia-Discord-Companion.exe`;

  const [rpcState, setRpcState] = useState<DiscordPresenceRuntimeState | null>(
    null
  );
  const [devices, setDevices] = useState<PairedDeviceRow[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [creatingToken, setCreatingToken] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const loadDevices = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoadingDevices(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session?.user) {
        setDevices([]);
        return;
      }
      const { data, error } = await supabase
        .from('tracker_devices')
        .select('id, name, created_at, last_seen_at')
        .ilike('name', '%anki%')
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        setDevices(data as PairedDeviceRow[]);
      }
    } catch {
      // ignore fetch error
    } finally {
      setLoadingDevices(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeDiscordPresenceState((next) => setRpcState(next));
    void probeDiscordCompanion(false);
    void loadDevices();
    return unsub;
  }, [loadDevices]);

  const isEnabled = rpcState?.prefs.enabled ?? true;
  const isPrivacy = rpcState?.prefs.privacyMode ?? false;
  const activityStyle = rpcState?.prefs.activityStyle ?? 'auto';
  const isChecking = rpcState?.status === 'checking';
  const isActive = Boolean(rpcState?.prefs.enabled && rpcState?.status === 'ready');

  const statusTitle =
    rpcState?.status === 'discord_not_running'
      ? 'Discord belum terbuka'
      : rpcState?.status === 'blocked'
        ? 'Akses jaringan lokal diblokir browser'
        : rpcState?.status === 'error'
          ? 'Gagal terhubung ke Discord'
          : isActive
            ? 'Aktif'
            : 'Nonaktif';

  const handleProbe = async () => {
    const res = await probeDiscordCompanion(true);
    if (res.status === 'ready') {
      toast.success('Terhubung ke Discord');
    } else if (res.status === 'discord_not_running') {
      toast('Discord belum terbuka');
    } else if (res.status === 'blocked') {
      toast.error('Izinkan akses jaringan lokal di browser');
    } else if (res.status === 'not_detected') {
      toast('Add-on belum terdeteksi');
    }
  };

  const handleToggleEnabled = () => {
    const next = !isEnabled;
    saveDiscordPresencePrefs({ enabled: next });
    toast.success(next ? 'Status Discord aktif' : 'Status Discord nonaktif');
  };

  const handleTogglePrivacy = () => {
    const next = !isPrivacy;
    saveDiscordPresencePrefs({ privacyMode: next });
    toast.success(next ? 'Mode Privasi aktif' : 'Mode Privasi nonaktif');
  };

  const handleResetTimer = () => {
    resetDiscordPresenceTimer();
    toast.success('Timer direset');
  };

  const handleActivityStyle = (nextStyle: 'auto' | 'voice_icon') => {
    if (nextStyle === activityStyle) return;
    saveDiscordPresencePrefs({ activityStyle: nextStyle });
    toast.success(
      nextStyle === 'auto'
        ? 'Tampilan Discord: Otomatis'
        : 'Tampilan Discord: Ikon Voice Channel'
    );
  };

  const handleCreateToken = async () => {
    if (!isSupabaseConfigured) {
      toast.error('Layanan backend belum tersedia.');
      return;
    }
    setCreatingToken(true);
    try {
      const { data, error } = await supabase.rpc('tracker_pair', {
        p_name: 'Anki Add-on',
      });
      if (error) throw error;
      const payload = data as { ok?: boolean; token?: string } | null;
      if (!payload?.ok || !payload.token) {
        throw new Error('Gagal membuat Sync Token.');
      }
      setGeneratedToken(payload.token);
      setCopied(false);
      toast.success('Sync Token dibuat');
      void loadDevices();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuat Sync Token.'
      );
    } finally {
      setCreatingToken(false);
    }
  };

  const handleCopyToken = async () => {
    if (!generatedToken) return;
    try {
      await navigator.clipboard.writeText(generatedToken);
      setCopied(true);
      toast.success('Token disalin');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Gagal menyalin otomatis.');
    }
  };

  const handleRevokeDevice = async (id: string) => {
    try {
      const { error } = await supabase
        .from('tracker_devices')
        .delete()
        .eq('id', id);
      if (error) throw error;
      setDevices((prev) => prev.filter((d) => d.id !== id));
      toast.success('Token dicabut');
    } catch {
      toast.error('Gagal mencabut token.');
    }
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {/* Header */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="db-section-title">Anki &amp; Discord</h2>

          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className="inline-flex items-center gap-1.5 text-xs"
              style={{ color: isActive ? 'var(--db-ink)' : 'var(--db-ink-muted)' }}
              title={statusTitle}
            >
              <span
                className="db-status-dot"
                data-state={isActive ? 'ok' : undefined}
                style={
                  isActive
                    ? undefined
                    : { backgroundColor: 'var(--db-ink-faint)' }
                }
              />
              <span>{isActive ? 'Aktif' : 'Nonaktif'}</span>
            </span>

            {isActive && (
              <button
                type="button"
                onClick={handleResetTimer}
                className="text-xs underline underline-offset-2 transition hover:opacity-80 cursor-pointer"
                style={{ color: 'var(--db-ink-muted)' }}
              >
                Reset Timer
              </button>
            )}

            <button
              type="button"
              disabled={isChecking || !isEnabled}
              onClick={() => void handleProbe()}
              aria-label="Cek status"
              title="Cek status"
              className="p-1.5 rounded-[6px] transition hover:opacity-80 disabled:opacity-40 cursor-pointer"
              style={{
                color: 'var(--db-ink-muted)',
                backgroundColor: 'var(--db-surface-subtle)',
                border: '1px solid var(--db-border)',
              }}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
              />
            </button>
          </div>
        </div>

        <p className="db-muted leading-relaxed">
          Sinkronkan statistik Anki dan tampilkan aktivitas belajarmu di Discord.
        </p>
      </div>

      {/* Minimalist Toggles */}
      <div>
        <button
          type="button"
          role="switch"
          aria-checked={isEnabled}
          onClick={handleToggleEnabled}
          className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
          style={{
            borderTop: '1px solid var(--db-border)',
            borderBottom: '1px solid var(--db-border)',
          }}
        >
          <span className="min-w-0">
            <span
              className="block text-sm font-medium"
              style={{ color: 'var(--db-ink)' }}
            >
              Status Discord
            </span>
            <span className="block db-muted mt-0.5">
              Tampilkan novel, video, dan sesi belajar
            </span>
          </span>
          <span
            className="db-switch"
            data-checked={isEnabled ? 'true' : 'false'}
            aria-hidden="true"
          >
            <span className="db-switch-thumb" />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={isPrivacy}
          onClick={handleTogglePrivacy}
          className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
          style={{ borderBottom: '1px solid var(--db-border)' }}
        >
          <span className="min-w-0">
            <span
              className="block text-sm font-medium"
              style={{ color: 'var(--db-ink)' }}
            >
              Mode Privasi
            </span>
            <span className="block db-muted mt-0.5">
              Sembunyikan judul dan cover
            </span>
          </span>
          <span
            className="db-switch"
            data-checked={isPrivacy ? 'true' : 'false'}
            aria-hidden="true"
          >
            <span className="db-switch-thumb" />
          </span>
        </button>

        <div
          className="w-full py-3 space-y-2"
          style={{ borderBottom: '1px solid var(--db-border)' }}
        >
          <span
            className="block text-sm font-medium"
            style={{ color: 'var(--db-ink)' }}
          >
            Tampilan di Discord
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleActivityStyle('auto')}
              aria-pressed={activityStyle === 'auto'}
              className={
                activityStyle === 'auto' ? 'db-btn-secondary' : 'db-btn-outline'
              }
            >
              Otomatis (Watching untuk video)
            </button>
            <button
              type="button"
              onClick={() => handleActivityStyle('voice_icon')}
              aria-pressed={activityStyle === 'voice_icon'}
              className={
                activityStyle === 'voice_icon'
                  ? 'db-btn-secondary'
                  : 'db-btn-outline'
              }
            >
              Tampilkan ikon di Voice Channel
            </button>
          </div>
        </div>
      </div>

      {/* Primary + Secondary Actions */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
        <a
          href={addonDownloadHref}
          download="philia-tracker.ankiaddon"
          className="db-btn-primary justify-center"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Unduh Add-on Anki</span>
        </a>

        <button
          type="button"
          onClick={() => void handleCreateToken()}
          disabled={creatingToken}
          className="db-btn-secondary justify-center"
        >
          {creatingToken ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
          ) : (
            <KeyRound className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
          <span>Buat Sync Token</span>
        </button>
      </div>

      {generatedToken && (
        <div
          className="rounded-[8px] p-3 space-y-2"
          style={{
            backgroundColor: 'var(--db-surface-subtle)',
            border: '1px solid var(--db-border)',
          }}
        >
          <div className="text-xs font-medium" style={{ color: 'var(--db-ink)' }}>
            Salin token ini sekarang (hanya tampil sekali)
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-[6px] text-xs break-all select-all"
              style={{
                backgroundColor: 'var(--db-bg)',
                border: '1px solid var(--db-border)',
                color: 'var(--db-ink)',
              }}
            >
              {generatedToken}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyToken()}
              className="db-btn-outline shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span>{copied ? 'Disalin' : 'Salin Token'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Active tokens */}
      {devices.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="db-label">Token aktif</span>
            <button
              type="button"
              onClick={() => void loadDevices()}
              disabled={loadingDevices}
              className="db-btn-text text-xs"
            >
              Segarkan
            </button>
          </div>
          <div className="space-y-1.5">
            {devices.map((dev) => (
              <div
                key={dev.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] text-xs"
                style={{
                  backgroundColor: 'var(--db-surface-subtle)',
                  border: '1px solid var(--db-border)',
                }}
              >
                <div className="min-w-0">
                  <div
                    className="font-medium truncate"
                    style={{ color: 'var(--db-ink)' }}
                  >
                    {dev.name}
                  </div>
                  <div className="db-faint">
                    {dev.last_seen_at
                      ? `Terakhir sync: ${new Date(dev.last_seen_at).toLocaleString('id-ID')}`
                      : 'Belum pernah sync'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevokeDevice(dev.id)}
                  className="db-btn-text shrink-0"
                  style={{ color: 'var(--db-danger)' }}
                  title="Cabut token"
                  aria-label="Cabut token"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Setup Guide (closed by default) */}
      <div
        className="pt-3 space-y-2.5"
        style={{ borderTop: '1px solid var(--db-border)' }}
      >
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          aria-expanded={showGuide}
          className="w-full flex items-center justify-between gap-2 text-xs font-medium cursor-pointer"
          style={{ color: 'var(--db-ink-muted)' }}
        >
          <span>Cara pasang</span>
          {showGuide ? (
            <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
        </button>

        {showGuide && (
          <ol className="list-decimal pl-4 space-y-1.5 text-xs db-muted leading-relaxed">
            <li>Unduh dan buka file add-on, lalu restart Anki.</li>
            <li>Klik Buat Sync Token lalu salin kodenya.</li>
            <li>Buka Tools → Philia Tracker di Anki, lalu tempel tokennya.</li>
          </ol>
        )}

        <p className="text-xs db-faint">
          Tidak pakai Anki?{' '}
          <a
            href={windowsDownloadHref}
            download="Philia-Discord-Companion.exe"
            className="underline underline-offset-2 transition hover:opacity-80"
            style={{ color: 'var(--db-ink-muted)' }}
          >
            Unduh versi Windows
          </a>
        </p>
      </div>
    </div>
  );
};
