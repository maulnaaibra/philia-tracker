import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Unlink, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import {
  ASTRA_LEADERBOARD_URL,
  type AstraSyncStore,
} from '../lib/astraLeaderboard';
import type { ExtendedUserProfile } from '../lib/profileMeta';

interface AstraConnectModalProps {
  open: boolean;
  profile: ExtendedUserProfile;
  onClose: () => void;
  onSave: (
    updated: ExtendedUserProfile
  ) => Promise<{ ok: boolean; error?: string }>;
  onStoreChange?: (store: AstraSyncStore) => void;
}

function getDiscordIdentityHandle(
  user: ReturnType<typeof useAuth>['user']
): string {
  const identities = user?.identities;
  if (!Array.isArray(identities)) return '';
  const discordId = identities.find((id) => id.provider === 'discord');
  const data = (discordId?.identity_data ?? null) as Record<
    string,
    unknown
  > | null;
  if (!data) return '';
  const raw =
    (typeof data.preferred_username === 'string' && data.preferred_username) ||
    (typeof data.user_name === 'string' && data.user_name) ||
    (typeof data.full_name === 'string' && data.full_name) ||
    (typeof data.name === 'string' && data.name) ||
    '';
  return raw.trim().replace(/^@+/, '');
}

export const AstraConnectModal: React.FC<AstraConnectModalProps> = ({
  open,
  profile,
  onClose,
  onSave,
}) => {
  const { user } = useAuth();
  const [discordHandle, setDiscordHandle] = useState('');
  const [astraName, setAstraName] = useState('');
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [formError, setFormError] = useState('');

  const oauthDiscordHandle = useMemo(
    () => getDiscordIdentityHandle(user),
    [user]
  );

  useEffect(() => {
    if (!open) return;
    setDiscordHandle(profile.discord_handle || oauthDiscordHandle || '');
    setAstraName(profile.astra_display_name || '');
    setFormError('');
  }, [open, profile, oauthDiscordHandle]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !disconnecting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, saving, disconnecting]);

  if (!open) return null;

  const savedHandle = (profile.discord_handle || '').trim().replace(/^@+/, '');
  const savedAstraName = (profile.astra_display_name || '').trim();
  const isLinked = Boolean(savedHandle || savedAstraName);
  const connectedLabel =
    savedHandle || oauthDiscordHandle || savedAstraName || '';

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanHandle = discordHandle.trim().replace(/^@+/, '');
    const cleanName = astraName.trim();

    if (!cleanHandle && !cleanName) {
      setFormError(
        'Isi minimal Username Discord atau Nama Tampilan. Untuk melepas koneksi, gunakan tombol Putuskan.'
      );
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const res = await onSave({
        ...profile,
        discord_handle: cleanHandle,
        astra_display_name: cleanName,
      });
      if (!res.ok) {
        const msg = res.error || 'Gagal menyimpan koneksi Discord / astraJLPT.';
        setFormError(msg);
        return;
      }
      toast.success('Koneksi Discord / astraJLPT disimpan');
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat menyimpan koneksi.';
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setFormError('');
    setDisconnecting(true);
    try {
      const res = await onSave({
        ...profile,
        discord_handle: '',
        astra_display_name: '',
      });
      if (!res.ok) {
        const msg = res.error || 'Gagal memutuskan koneksi.';
        setFormError(msg);
        return;
      }
      setDiscordHandle('');
      setAstraName('');
      toast.success('Koneksi Discord / astraJLPT diputuskan');
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat memutuskan koneksi.';
      setFormError(msg);
    } finally {
      setDisconnecting(false);
    }
  };

  const busy = saving || disconnecting;

  return createPortal(
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="absolute inset-0 bg-black/72"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />
      <form
        onSubmit={(e) => void handleSave(e)}
        role="dialog"
        aria-modal="true"
        aria-label="Hubungkan Discord / astraJLPT"
        className="relative w-full sm:max-w-lg max-h-[85dvh] rounded-t-2xl sm:rounded-2xl border flex flex-col overflow-hidden shadow-2xl animate-scale-in"
        style={{
          backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
          borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
        }}
      >
        {/* Header sticky */}
        <div
          className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3.5 border-b"
          style={{
            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
          }}
        >
          <div className="min-w-0">
            <h2
              className="text-base sm:text-lg font-semibold leading-snug"
              style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
            >
              Hubungkan Discord / astraJLPT
            </h2>
            <p
              className="text-xs mt-0.5"
              style={{
                color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
              }}
            >
              Tautkan akun untuk tampil di leaderboard komunitas.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Tutup"
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated,var(--db-surface-subtle))] transition cursor-pointer shrink-0 disabled:opacity-50"
            style={{
              color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body scrollable */}
        <div
          className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {(isLinked || oauthDiscordHandle) && (
            <div
              className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border"
              style={{
                backgroundColor:
                  'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
              }}
            >
              <div className="min-w-0 text-xs">
                <span
                  style={{
                    color:
                      'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                  }}
                >
                  Terhubung sebagai{' '}
                </span>
                <span
                  className="font-semibold break-all"
                  style={{
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                >
                  {savedHandle || oauthDiscordHandle
                    ? `@${savedHandle || oauthDiscordHandle}`
                    : connectedLabel}
                </span>
              </div>
              {isLinked && (
                <button
                  type="button"
                  onClick={() => void handleDisconnect()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border hover:opacity-85 transition cursor-pointer shrink-0 disabled:opacity-50"
                  style={{
                    borderColor:
                      'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--danger, var(--db-danger, #f2b8b5))',
                  }}
                >
                  <Unlink className="w-3 h-3" />
                  <span>{disconnecting ? 'Memutus...' : 'Putuskan'}</span>
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5 min-w-0">
              <span
                className="block text-xs font-medium"
                style={{
                  color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                }}
              >
                Username Discord
              </span>
              <input
                type="text"
                value={discordHandle}
                onChange={(e) => {
                  setDiscordHandle(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="ibracihuy17"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full min-w-0 box-border px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:border-[var(--accent,var(--db-accent))]"
                style={{
                  backgroundColor:
                    'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor:
                    'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              />
            </label>

            <label className="block space-y-1.5 min-w-0">
              <span
                className="block text-xs font-medium"
                style={{
                  color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                }}
              >
                Nama Tampilan
              </span>
              <input
                type="text"
                value={astraName}
                onChange={(e) => {
                  setAstraName(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="MAUL"
                className="w-full min-w-0 box-border px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:border-[var(--accent,var(--db-accent))]"
                style={{
                  backgroundColor:
                    'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor:
                    'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              />
            </label>
          </div>

          <div
            className="text-xs flex items-center gap-1.5"
            style={{
              color: 'var(--text-muted, var(--db-ink-faint, #8e918f))',
            }}
          >
            <span>Leaderboard eksternal:</span>
            <a
              href={ASTRA_LEADERBOARD_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium hover:underline"
              style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
            >
              <span>astraJLPT</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {formError && (
            <p
              role="alert"
              className="text-xs leading-relaxed px-3 py-2 rounded-xl border"
              style={{
                borderColor:
                  'color-mix(in srgb, var(--danger, var(--db-danger, #f2b8b5)) 40%, transparent)',
                backgroundColor:
                  'color-mix(in srgb, var(--danger, var(--db-danger, #f2b8b5)) 10%, transparent)',
                color: 'var(--danger, var(--db-danger, #f2b8b5))',
              }}
            >
              {formError}
            </p>
          )}
        </div>

        {/* Footer sticky */}
        <div
          className="shrink-0 flex items-center justify-end gap-2 px-5 pt-3 border-t"
          style={{
            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-full border text-sm font-medium hover:opacity-85 transition cursor-pointer disabled:opacity-50"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
              color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
            }}
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2 rounded-full text-sm font-medium hover:brightness-105 transition cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
              color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
            }}
          >
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
