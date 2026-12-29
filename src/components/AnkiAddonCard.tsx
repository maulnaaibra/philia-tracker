import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  KeyRound,
  Link2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  pairLocalAnkiAddon,
  probeDiscordCompanion,
  probeLocalAnkiAddonStatus,
  resetDiscordPresenceTimer,
  saveDiscordPresencePrefs,
  subscribeDiscordPresenceState,
  triggerLocalAnkiAddonSync,
  type DiscordPresenceRuntimeState,
  type LocalAnkiAddonStatus,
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
  const [addonStatus, setAddonStatus] = useState<LocalAnkiAddonStatus>({
    detected: false,
    port: null,
    kind: null,
    version: null,
    paired: false,
    lastSyncedAt: null,
    lastSyncSummary: null,
    viaExtension: false,
  });
  const [devices, setDevices] = useState<PairedDeviceRow[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [pairing, setPairing] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [creatingToken, setCreatingToken] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showManualToken, setShowManualToken] = useState(false);
  const autoPairAttemptedRef = useRef(false);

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

  const refreshAddonAndDiscord = useCallback(async (force = false) => {
    const [, addon] = await Promise.all([
      probeDiscordCompanion(force),
      probeLocalAnkiAddonStatus(),
    ]);
    setAddonStatus(addon);
    return addon;
  }, []);

  const performAutoOrOneClickPair = useCallback(
    async (silentIfGuest: boolean) => {
      if (!isSupabaseConfigured || pairing) return;
      const { data: sessionData } = await supabase.auth.getSession();
      const user = sessionData.session?.user;
      if (!user) {
        if (!silentIfGuest) {
          toast.error('Silakan masuk ke akun Philia terlebih dahulu.');
        }
        return;
      }
      setPairing(true);
      try {
        const { data, error } = await supabase.rpc('tracker_pair', {
          p_name: 'Anki Add-on',
        });
        if (error) throw error;
        const payload = data as { ok?: boolean; token?: string } | null;
        if (!payload?.ok || !payload.token) {
          throw new Error('Gagal menyiapkan koneksi akun.');
        }
        const pairRes = await pairLocalAnkiAddon({
          syncToken: payload.token,
          apiBaseUrl: String(import.meta.env.VITE_SUPABASE_URL || '').trim() || undefined,
          accountLabel:
            String(user.user_metadata?.full_name || user.email || '').trim() ||
            undefined,
        });
        if (!pairRes.ok) {
          throw new Error(pairRes.error || 'Gagal menghubungkan ke add-on Anki.');
        }
        setAddonStatus((prev) => ({
          ...prev,
          detected: true,
          paired: true,
          lastSyncedAt: pairRes.lastSyncedAt ?? prev.lastSyncedAt,
          lastSyncSummary: pairRes.lastSyncSummary ?? prev.lastSyncSummary,
        }));
        toast.success(
          silentIfGuest ? 'Anki terhubung otomatis' : 'Berhasil terhubung ke Anki'
        );
        void loadDevices();
      } catch (err) {
        if (!silentIfGuest) {
          toast.error(
            err instanceof Error
              ? err.message
              : 'Gagal menghubungkan ke add-on Anki.'
          );
        }
      } finally {
        setPairing(false);
      }
    },
    [pairing, loadDevices]
  );

  useEffect(() => {
    const unsub = subscribeDiscordPresenceState((next) => setRpcState(next));
    void (async () => {
      const addon = await refreshAddonAndDiscord(false);
      void loadDevices();
      if (addon.detected && !addon.paired && !autoPairAttemptedRef.current) {
        autoPairAttemptedRef.current = true;
        void performAutoOrOneClickPair(true);
      }
    })();
    return unsub;
  }, [refreshAddonAndDiscord, loadDevices, performAutoOrOneClickPair]);

  const isEnabled = rpcState?.prefs.enabled ?? true;
  const isPrivacy = rpcState?.prefs.privacyMode ?? false;
  const activityStyle = rpcState?.prefs.activityStyle ?? 'voice_icon';
  const isVoicePriority = activityStyle === 'voice_icon';
  const isChecking = rpcState?.status === 'checking';
  const isDetected = addonStatus.detected || rpcState?.status === 'ready';
  const isPaired = addonStatus.paired;

  const activeBroadcastText =
    rpcState?.activeLabel && rpcState.activeLabel !== 'Idle'
      ? `Aktif: ${rpcState.activeLabel}`
      : isDetected
        ? 'Idle'
        : 'Nonaktif';

  const badgeText =
    isDetected && isPaired
      ? activeBroadcastText
      : isDetected
        ? `${activeBroadcastText} · Belum terhubung`
        : 'Nonaktif';

  const statusTitle =
    rpcState?.status === 'discord_not_running'
      ? 'Discord belum terbuka'
      : rpcState?.status === 'blocked'
        ? 'Akses jaringan lokal diblokir browser'
        : rpcState?.status === 'error'
          ? 'Gagal terhubung ke Discord'
          : badgeText;

  const handleProbe = async () => {
    const addon = await refreshAddonAndDiscord(true);
    if (addon.detected && addon.paired) {
      toast.success('Add-on aktif & terhubung');
    } else if (addon.detected) {
      toast('Add-on aktif, siap dihubungkan');
    } else if (rpcState?.status === 'blocked') {
      toast.error('Izinkan akses jaringan lokal di browser');
    } else {
      toast('Add-on belum terdeteksi');
    }
  };

  const handleSyncNow = async () => {
    if (syncingNow) return;
    setSyncingNow(true);
    try {
      const res = await triggerLocalAnkiAddonSync();
      if (!res.ok) {
        throw new Error(res.error || 'Gagal menyinkronkan statistik Anki.');
      }
      setAddonStatus((prev) => ({
        ...prev,
        lastSyncedAt: res.lastSyncedAt ?? prev.lastSyncedAt,
        lastSyncSummary: res.lastSyncSummary ?? prev.lastSyncSummary,
      }));
      toast.success(
        res.message ? `Sinkron berhasil: ${res.message}` : 'Sinkronisasi Anki berhasil'
      );
      void loadDevices();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal menyinkronkan Anki.'
      );
    } finally {
      setSyncingNow(false);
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

  const handleToggleVoicePriority = () => {
    const nextStyle: 'auto' | 'voice_icon' = isVoicePriority ? 'auto' : 'voice_icon';
    saveDiscordPresencePrefs({ activityStyle: nextStyle });
    toast.success(
      nextStyle === 'voice_icon'
        ? 'Prioritas Voice Channel aktif'
        : 'Prioritas Voice Channel nonaktif'
    );
  };

  const handleCreateManualToken = async () => {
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
        throw new Error('Gagal membuat token manual.');
      }
      setGeneratedToken(payload.token);
      setCopied(false);
      toast.success('Token manual dibuat');
      void loadDevices();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuat token manual.'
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
      toast.success('Perangkat dicabut');
    } catch {
      toast.error('Gagal mencabut perangkat.');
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
              style={{
                color: isDetected ? 'var(--db-ink)' : 'var(--db-ink-muted)',
              }}
              title={statusTitle}
            >
              <span
                className="db-status-dot"
                data-state={isDetected && isPaired ? 'ok' : undefined}
                style={
                  isDetected && isPaired
                    ? undefined
                    : isDetected
                      ? { backgroundColor: 'var(--db-accent)' }
                      : { backgroundColor: 'var(--db-ink-faint)' }
                }
              />
              <span>{badgeText}</span>
            </span>

            {rpcState?.status === 'ready' && isEnabled && (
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
              disabled={isChecking}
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

        <button
          type="button"
          role="switch"
          aria-checked={isVoicePriority}
          onClick={handleToggleVoicePriority}
          className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
          style={{ borderBottom: '1px solid var(--db-border)' }}
        >
          <span className="min-w-0">
            <span
              className="block text-sm font-medium"
              style={{ color: 'var(--db-ink)' }}
            >
              Prioritas Voice Channel (Tampil di Slot Utama)
            </span>
            <span className="block db-muted mt-0.5">
              Kirim mode Playing agar logo Philia tampil di slot utama Voice Channel
            </span>
          </span>
          <span
            className="db-switch"
            data-checked={isVoicePriority ? 'true' : 'false'}
            aria-hidden="true"
          >
            <span className="db-switch-thumb" />
          </span>
        </button>
      </div>

      {/* Smart 3-State Action Area */}
      {!isDetected ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <a
            href={addonDownloadHref}
            download="philia-tracker.ankiaddon"
            className="db-btn-primary justify-center"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Unduh Add-on Anki</span>
          </a>
        </div>
      ) : !isPaired ? (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <button
            type="button"
            disabled={pairing}
            onClick={() => void performAutoOrOneClickPair(false)}
            className="db-btn-primary justify-center"
          >
            {pairing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
            ) : (
              <Link2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            )}
            <span>{pairing ? 'Menghubungkan…' : 'Hubungkan ke Anki'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={syncingNow}
              onClick={() => void handleSyncNow()}
              className="db-btn-secondary justify-center"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingNow ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
              />
              <span>{syncingNow ? 'Menyinkronkan…' : 'Sinkronkan sekarang'}</span>
            </button>
            {addonStatus.lastSyncedAt && (
              <span className="text-xs db-faint">
                Terakhir sync: {addonStatus.lastSyncedAt}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs db-faint">
            <a
              href={addonDownloadHref}
              download="philia-tracker.ankiaddon"
              className="underline underline-offset-2 transition hover:opacity-80"
              style={{ color: 'var(--db-ink-muted)' }}
            >
              Unduh ulang add-on
            </a>
            <button
              type="button"
              onClick={() => setShowManualToken((v) => !v)}
              className="underline underline-offset-2 transition hover:opacity-80 cursor-pointer"
              style={{ color: 'var(--db-ink-muted)' }}
            >
              Atur token manual
            </button>
          </div>
        </div>
      )}

      {/* Hidden manual fallback for other devices */}
      {showManualToken && (
        <div
          className="rounded-[10px] p-3.5 space-y-3"
          style={{
            backgroundColor: 'var(--db-surface-subtle)',
            border: '1px solid var(--db-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-medium" style={{ color: 'var(--db-ink)' }}>
              Hubungkan perangkat lain secara manual
            </span>
            <button
              type="button"
              onClick={() => void handleCreateManualToken()}
              disabled={creatingToken}
              className="db-btn-outline"
            >
              {creatingToken ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <KeyRound className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
              <span>Buat token</span>
            </button>
          </div>

          {generatedToken && (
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
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
            </div>
          )}

          {devices.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs db-faint">Perangkat terdaftar</span>
                <button
                  type="button"
                  onClick={() => void loadDevices()}
                  disabled={loadingDevices}
                  className="text-xs underline underline-offset-2 cursor-pointer"
                  style={{ color: 'var(--db-ink-muted)' }}
                >
                  Segarkan
                </button>
              </div>
              {devices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-[6px] text-xs"
                  style={{
                    backgroundColor: 'var(--db-bg)',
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
                    title="Cabut perangkat"
                    aria-label="Cabut perangkat"
                  >
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                </div>
              ))}
            </div>
          )}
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
            <li>Buka kembali halaman ini untuk menghubungkan otomatis.</li>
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

        <p className="text-xs db-faint">
          Jika masih memakai AnkiCord atau PreMiD (YouTube) bersamaan, nonaktifkan keduanya agar tidak bentrok dengan Philia RPC.
        </p>
      </div>
    </div>
  );
};
