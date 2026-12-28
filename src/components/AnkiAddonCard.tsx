import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface LatestAddonManifest {
  version: string;
  changelog?: string;
  download_url?: string;
  updated_at?: string;
}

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
  const downloadHref = `${baseUrl}anki-addon/philia-tracker.ankiaddon`;

  const [manifest, setManifest] = useState<LatestAddonManifest | null>(null);
  const [devices, setDevices] = useState<PairedDeviceRow[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [creatingToken, setCreatingToken] = useState(false);
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadManifest = useCallback(async () => {
    try {
      const res = await fetch(`${baseUrl}anki-addon/latest.json`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = (await res.json()) as LatestAddonManifest;
      if (data && typeof data.version === 'string') {
        setManifest(data);
      }
    } catch {
      // optional metadata
    }
  }, [baseUrl]);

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
    void loadManifest();
    void loadDevices();
  }, [loadManifest, loadDevices]);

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
      toast.success('Sync Token dibuat. Salin & tempel di Anki Add-on.');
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
      toast.success('Sync Token disalin!');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Gagal menyalin otomatis. Pilih dan salin token secara manual.');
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
      toast.success('Token perangkat dicabut.');
    } catch {
      toast.error('Gagal mencabut token perangkat.');
    }
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="db-section-title">Philia Tracker Anki Add-on</h3>
          {manifest?.version && (
            <span className="db-faint font-mono">v{manifest.version}</span>
          )}
          <span className="inline-flex items-center gap-1.5 db-muted">
            <span className="db-status-dot" data-state="ok" />
            <span>Auto-Update</span>
          </span>
        </div>
        <p className="db-muted leading-relaxed">
          Satu add-on all-in-one: sinkronkan review harian, kartu baru, durasi
          belajar, dan streak Anki ke leaderboard, jalankan Discord Rich Presence
          dual-app (<strong style={{ color: 'var(--db-ink)' }}>Philia Reader</strong> ↔{' '}
          <strong style={{ color: 'var(--db-ink)' }}>Philia Tracker</strong>), plus
          Auto-Update otomatis langsung dari dalam Anki.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={downloadHref}
          download="philia-tracker.ankiaddon"
          className="db-btn-primary"
        >
          <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          <span>Download Anki Add-on (.ankiaddon)</span>
        </a>

        <button
          type="button"
          onClick={() => void handleCreateToken()}
          disabled={creatingToken}
          className="db-btn-secondary"
        >
          {creatingToken ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
          ) : (
            <KeyRound className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
          <span>Buat Sync Token Baru</span>
        </button>
      </div>

      {generatedToken && (
        <div className="db-note-bar space-y-2" data-tone="ok">
          <div className="text-xs font-medium">
            Simpan token ini sekarang (hanya ditampilkan sekali):
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <code
              className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-[6px] font-mono text-[11px] break-all select-all"
              style={{
                backgroundColor: 'var(--db-surface-subtle)',
                border: '1px solid var(--db-border)',
                color: 'var(--db-ink)',
              }}
            >
              {generatedToken}
            </code>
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

      <ol className="list-decimal pl-4 space-y-1 text-xs db-muted leading-relaxed">
        <li>
          Unduh <code className="font-mono">philia-tracker.ankiaddon</code> lalu
          klik dua kali (atau di Anki:{' '}
          <strong style={{ color: 'var(--db-ink)' }}>
            Tools → Add-ons → Install from file…
          </strong>
          ), kemudian restart Anki.
        </li>
        <li>
          Klik <strong style={{ color: 'var(--db-ink)' }}>Buat Sync Token Baru</strong>{' '}
          lalu salin tokennya.
        </li>
        <li>
          Di Anki, buka{' '}
          <strong style={{ color: 'var(--db-ink)' }}>
            Tools → Philia Tracker → Pengaturan &amp; Token…
          </strong>
          , tempel token, lalu klik{' '}
          <strong style={{ color: 'var(--db-ink)' }}>Simpan &amp; Sync Sekarang</strong>.
        </li>
      </ol>

      {devices.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="db-label">Token Anki Aktif</span>
            <button
              type="button"
              onClick={() => void loadDevices()}
              disabled={loadingDevices}
              className="db-btn-text text-xs"
            >
              Refresh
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
                  <div className="font-medium truncate" style={{ color: 'var(--db-ink)' }}>
                    {dev.name}
                  </div>
                  <div className="db-faint">
                    {dev.last_seen_at
                      ? `Sync terakhir: ${new Date(dev.last_seen_at).toLocaleString('id-ID')}`
                      : 'Belum pernah sync'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevokeDevice(dev.id)}
                  className="db-btn-text shrink-0"
                  style={{ color: 'var(--db-danger)' }}
                  title="Cabut token"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
