import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  probeDiscordCompanion,
  resetDiscordPresenceTimer,
  saveDiscordPresencePrefs,
  subscribeDiscordPresenceState,
  type DiscordCompanionStatus,
  type DiscordPresenceRuntimeState,
} from '../lib/readerPresenceBridge';

interface DiscordPresenceControlsProps {
  className?: string;
}

function formatStatusLabel(status: DiscordCompanionStatus): {
  label: string;
  tone?: 'warn' | 'danger';
  faint?: boolean;
} {
  switch (status) {
    case 'ready':
      return { label: 'Terhubung' };
    case 'checking':
      return { label: 'Mengecek…', tone: 'warn' };
    case 'discord_not_running':
      return { label: 'Discord Tertutup', tone: 'warn' };
    case 'blocked':
      return { label: 'Diblokir Browser', tone: 'danger' };
    case 'error':
      return { label: 'Error RPC', tone: 'danger' };
    case 'disabled':
      return { label: 'Nonaktif', faint: true };
    case 'not_detected':
    default:
      return { label: 'Companion Belum Jalan', tone: 'warn' };
  }
}

export const DiscordPresenceControls: React.FC<DiscordPresenceControlsProps> = ({
  className = '',
}) => {
  const [rpcState, setRpcState] = useState<DiscordPresenceRuntimeState | null>(
    null
  );
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    const unsub = subscribeDiscordPresenceState((next) => setRpcState(next));
    void probeDiscordCompanion(false);
    return unsub;
  }, []);

  if (!rpcState) return null;

  const badge = formatStatusLabel(rpcState.status);
  const isChecking = rpcState.status === 'checking';

  const handleToggleEnabled = () => {
    const next = !rpcState.prefs.enabled;
    saveDiscordPresencePrefs({ enabled: next });
    toast.success(
      next
        ? 'Discord Rich Presence diaktifkan.'
        : 'Discord Rich Presence dimatikan.'
    );
  };

  const handleTogglePrivacy = () => {
    const next = !rpcState.prefs.privacyMode;
    saveDiscordPresencePrefs({ privacyMode: next });
    toast.success(
      next
        ? 'Privacy Mode aktif — judul novel & bab disembunyikan.'
        : 'Privacy Mode dimatikan.'
    );
  };

  const handleResetTimer = () => {
    resetDiscordPresenceTimer();
    toast.success('Timer Discord Rich Presence direset.');
  };

  const handleProbe = async () => {
    const res = await probeDiscordCompanion(true);
    if (res.status === 'ready') {
      toast.success(
        `Terhubung ke Discord Companion (port ${res.port}${res.viaExtension ? ' via Ekstensi' : ''}).`
      );
    } else if (res.status === 'discord_not_running') {
      toast('Companion aktif, tetapi Discord Desktop belum terbuka.');
    } else if (res.status === 'blocked') {
      toast.error('Akses ke 127.0.0.1 diblokir browser. Izinkan jaringan lokal.');
    } else if (res.status === 'not_detected') {
      toast('Companion belum terdeteksi. Jalankan Companion Windows atau Add-on Anki.');
    }
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="db-section-title">
              Discord Rich Presence (Philia Reader)
            </h2>
            <span className="inline-flex items-center gap-1.5 db-muted">
              <span
                className="db-status-dot"
                data-tone={badge.tone}
                style={
                  badge.faint
                    ? { backgroundColor: 'var(--db-ink-faint)' }
                    : undefined
                }
              />
              <span>
                {badge.label}
                {rpcState.status === 'ready' && rpcState.port
                  ? ` · :${rpcState.port}`
                  : ''}
              </span>
            </span>
          </div>

          <button
            type="button"
            disabled={isChecking || !rpcState.prefs.enabled}
            onClick={() => void handleProbe()}
            className="db-btn-secondary shrink-0"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`}
              strokeWidth={1.5}
            />
            Cek status
          </button>
        </div>

        <p className="db-muted leading-relaxed">
          Tampilkan judul novel, bab, dan timer baca di Discord Desktop tanpa
          Node.js, tanpa <code className="font-mono">.env</code>, dan tanpa
          Discord User Token. Cukup jalankan Companion Windows atau Add-on Anki.
        </p>
      </div>

      <div>
        <button
          type="button"
          role="switch"
          aria-checked={rpcState.prefs.enabled}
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
              Aktifkan Discord Rich Presence
            </span>
            <span className="block db-muted mt-0.5">
              Otomatis kirim status baca saat membuka novel di Library (jeda di-debounce 5 detik).
            </span>
          </span>
          <span
            className="db-switch"
            data-checked={rpcState.prefs.enabled ? 'true' : 'false'}
            aria-hidden="true"
          >
            <span className="db-switch-thumb" />
          </span>
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={rpcState.prefs.privacyMode}
          onClick={handleTogglePrivacy}
          className="w-full py-3 flex items-center justify-between gap-4 text-left cursor-pointer"
          style={{ borderBottom: '1px solid var(--db-border)' }}
        >
          <span className="min-w-0">
            <span
              className="block text-sm font-medium"
              style={{ color: 'var(--db-ink)' }}
            >
              Privacy Mode
            </span>
            <span className="block db-muted mt-0.5">
              Sembunyikan judul novel, bab, dan cover — tampil sebagai &ldquo;Membaca di Philia Reader&rdquo;.
            </span>
          </span>
          <span
            className="db-switch"
            data-checked={rpcState.prefs.privacyMode ? 'true' : 'false'}
            aria-hidden="true"
          >
            <span className="db-switch-thumb" />
          </span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`${import.meta.env.BASE_URL}downloads/Philia-Discord-Companion.exe`}
          download="Philia-Discord-Companion.exe"
          className="db-btn-secondary shrink-0"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          Unduh Companion Windows (.exe)
        </a>
        <a
          href={`${import.meta.env.BASE_URL}downloads/Philia-DiscordCompanion.ankiaddon`}
          download="Philia-DiscordCompanion.ankiaddon"
          className="db-btn-secondary shrink-0"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          Unduh Add-on Anki (.ankiaddon)
        </a>
        <button
          type="button"
          disabled={!rpcState.prefs.enabled}
          onClick={handleResetTimer}
          className="db-btn-outline shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          Reset Timer
        </button>
      </div>

      {rpcState.lastError && rpcState.prefs.enabled && rpcState.status !== 'ready' && (
        <p className="db-faint leading-relaxed">{rpcState.lastError}</p>
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="db-btn-text"
        >
          {showGuide ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          {showGuide ? 'Sembunyikan panduan' : 'Panduan cepat (3 langkah)'}
        </button>

        {showGuide && (
          <div className="db-panel mt-2.5 space-y-2 text-xs">
            <ol className="list-decimal pl-4 space-y-1.5 db-muted leading-relaxed">
              <li>
                <strong style={{ color: 'var(--db-ink)' }}>Pilih salah satu Companion:</strong>{' '}
                di Windows cukup jalankan{' '}
                <code className="font-mono">Philia-Discord-Companion.exe</code>{' '}
                (ikon muncul di System Tray + opsi <em>Start at login</em>). Di macOS/Linux atau jika selalu membuka Anki, install{' '}
                <code className="font-mono">Philia-DiscordCompanion.ankiaddon</code>{' '}
                lewat <em>Tools → Add-ons → Install from file…</em> lalu restart Anki.
              </li>
              <li>
                Pastikan <strong style={{ color: 'var(--db-ink)' }}>Discord Desktop</strong> sedang terbuka di perangkat yang sama.
              </li>
              <li>
                Buka novel apa pun di <strong style={{ color: 'var(--db-ink)' }}>Library → Reader</strong> — status langsung muncul di profil Discord! (Alternatif tanpa Companion: folder <code className="font-mono">premid/Philia Reader/</code> tetap didukung.)
              </li>
            </ol>
          </div>
        )}
      </div>
    </div>
  );
};
