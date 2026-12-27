import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';

interface IdentityView {
  id: string;
  provider: string;
  handle?: string;
}

const PROVIDER_LABEL: Record<string, string> = {
  email: 'Email',
  google: 'Google',
  discord: 'Discord',
};

export const LinkedAccountsSection: React.FC = () => {
  const [identities, setIdentities] = useState<IdentityView[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.auth.getUserIdentities();
    if (error) {
      setLoading(false);
      return;
    }
    const list = (data?.identities ?? []).map((identity) => {
      const meta = (identity.identity_data ?? {}) as Record<string, unknown>;
      const handle =
        (meta.username as string) ||
        (meta.preferred_username as string) ||
        (meta.full_name as string) ||
        '';
      return {
        id: identity.identity_id,
        provider: identity.provider ?? '',
        handle,
      } as IdentityView;
    });
    setIdentities(list);
    setLoading(false);
  }, []);

  const syncDiscordProfile = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return;
    const discord = (user.identities ?? []).find(
      (i) => i.provider === 'discord'
    );
    if (!discord) return;
    const meta = (discord.identity_data ?? {}) as Record<string, unknown>;
    const avatar =
      (meta.avatar_url as string) || (meta.picture as string) || '';
    const handle =
      (meta.user_name as string) ||
      (meta.preferred_username as string) ||
      (meta.username as string) ||
      '';
    const { data: profileRow } = await supabase
      .from('profiles')
      .select('avatar_url')
      .eq('id', user.id)
      .maybeSingle();
    const currentAvatar = (profileRow?.avatar_url as string | null) ?? '';
    const patch: Record<string, string> = {};
    if (avatar && !currentAvatar) patch.avatar_url = avatar;
    if (handle) patch.discord_handle = handle;
    if (!Object.keys(patch).length) return;
    await supabase.from('profiles').update(patch).eq('id', user.id);
  }, []);

  useEffect(() => {
    void load();
    void syncDiscordProfile();
  }, [load, syncDiscordProfile]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linked = params.get('linked');
    const linkError = params.get('link_error');
    if (!linked && !linkError) return;

    if (linked === 'discord' || linked === 'google') {
      toast.success(`Akun ${PROVIDER_LABEL[linked]} berhasil ditautkan!`);
      void load().then(() => {
        if (linked === 'discord') void syncDiscordProfile();
      });
    } else if (linkError === 'already_linked') {
      toast.error('Akun tersebut sudah terhubung ke akun lain.');
    } else if (linkError) {
      toast.error('Gagal menautkan akun. Silakan coba lagi.');
    }

    params.delete('linked');
    params.delete('link_error');
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, [load, syncDiscordProfile]);

  const connect = async (provider: 'discord' | 'google') => {
    setBusy(provider);
    try {
      const customAuthDomain = (
        import.meta.env.VITE_AUTH_CUSTOM_DOMAIN as string | undefined
      )
        ?.trim()
        .replace(/\/+$/, '');

      if (customAuthDomain) {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) {
          throw new Error('Sesi login tidak ditemukan. Silakan masuk ulang.');
        }
        const res = await fetch(`${customAuthDomain}/link/start`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ provider, next: '/settings' }),
        });
        if (!res.ok) {
          throw new Error('Gagal memulai penautan akun. Silakan coba lagi.');
        }
        const payload = (await res.json()) as { redirectUrl?: string };
        if (!payload.redirectUrl) {
          throw new Error('URL penautan akun tidak valid.');
        }
        window.location.assign(payload.redirectUrl);
        return;
      }

      const { error } = await supabase.auth.linkIdentity({
        provider,
        options: {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}settings`,
        },
      });
      if (error) throw error;
      toast.success('Lanjutkan di Discord/Google untuk menautkan akun…');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/manual linking/i.test(msg)) {
        toast.error('Penautan akun belum diaktifkan di Supabase.');
      } else if (/already/i.test(msg)) {
        toast.error('Akun tersebut sudah terhubung ke akun lain.');
      } else {
        toast.error(msg || 'Gagal menautkan akun.');
      }
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (identity: IdentityView) => {
    if (identity.provider === 'email') {
      toast.error('Login email utama tidak bisa dilepas.');
      return;
    }
    setBusy(identity.provider);
    try {
      const { error } = await supabase.auth.unlinkIdentity({
        identity_id: identity.id,
        provider: identity.provider,
      } as never);
      if (error) throw error;
      toast.success('Akun dilepas.');
      await load();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal melepas akun.'
      );
    } finally {
      setBusy(null);
    }
  };

  const emailIdentity = identities.find((i) => i.provider === 'email');
  const googleIdentity = identities.find((i) => i.provider === 'google');
  const discordIdentity = identities.find((i) => i.provider === 'discord');
  const otherIdentities = identities.filter(
    (i) => !['email', 'google', 'discord'].includes(i.provider)
  );

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="space-y-1">
          <h2 className="db-section-title">Akun terhubung</h2>
          <p className="db-muted">
            Hubungkan Google atau Discord ke akun ini agar bisa masuk dengan data yang sama.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="db-btn-text"
        >
          <RefreshCw className="w-3 h-3" />
          <span>Muat ulang</span>
        </button>
      </div>

      {loading ? (
        <p className="db-muted py-2">Memuat status akun…</p>
      ) : (
        <div style={{ borderTop: '1px solid var(--db-border)' }}>
          {emailIdentity && (
            <div
              className="py-3 flex items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--db-border)' }}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium" style={{ color: 'var(--db-ink)' }}>
                  Email
                </div>
                <div className="db-muted truncate">Login utama</div>
              </div>
              <span className="db-faint shrink-0">Terhubung</span>
            </div>
          )}

          <div
            className="py-3 flex items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--db-border)' }}
          >
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--db-ink)' }}>
                Google
              </div>
              <div className="db-muted truncate">
                {googleIdentity
                  ? googleIdentity.handle || 'Terhubung'
                  : 'Belum terhubung'}
              </div>
            </div>
            {googleIdentity ? (
              <button
                type="button"
                disabled={busy === 'google'}
                onClick={() => void disconnect(googleIdentity)}
                className="db-btn-text shrink-0"
              >
                {busy === 'google' ? 'Melepas…' : 'Lepas'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy === 'google'}
                onClick={() => void connect('google')}
                className="db-btn-outline shrink-0"
              >
                {busy === 'google' ? 'Menghubungkan…' : 'Hubungkan'}
              </button>
            )}
          </div>

          <div
            className="py-3 flex items-center justify-between gap-3"
            style={{ borderBottom: '1px solid var(--db-border)' }}
          >
            <div className="min-w-0">
              <div className="text-sm font-medium" style={{ color: 'var(--db-ink)' }}>
                Discord
              </div>
              <div className="db-muted truncate">
                {discordIdentity
                  ? discordIdentity.handle || 'Terhubung'
                  : 'Belum terhubung'}
              </div>
            </div>
            {discordIdentity ? (
              <button
                type="button"
                disabled={busy === 'discord'}
                onClick={() => void disconnect(discordIdentity)}
                className="db-btn-text shrink-0"
              >
                {busy === 'discord' ? 'Melepas…' : 'Lepas'}
              </button>
            ) : (
              <button
                type="button"
                disabled={busy === 'discord'}
                onClick={() => void connect('discord')}
                className="db-btn-outline shrink-0"
              >
                {busy === 'discord' ? 'Menghubungkan…' : 'Hubungkan'}
              </button>
            )}
          </div>

          {otherIdentities.map((identity) => (
            <div
              key={identity.id}
              className="py-3 flex items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--db-border)' }}
            >
              <div className="min-w-0">
                <div className="text-sm font-medium" style={{ color: 'var(--db-ink)' }}>
                  {PROVIDER_LABEL[identity.provider] ?? identity.provider}
                </div>
                <div className="db-muted truncate">
                  {identity.handle || 'Terhubung'}
                </div>
              </div>
              <button
                type="button"
                disabled={busy === identity.provider}
                onClick={() => void disconnect(identity)}
                className="db-btn-text shrink-0"
              >
                Lepas
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
