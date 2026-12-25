import React, { useCallback, useEffect, useState } from 'react';
import { Link2, Unlink, RefreshCw } from 'lucide-react';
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
    // Jangan pernah menimpa foto profil yang sudah dipilih pengguna.
    // Avatar Discord hanya dipakai kalau profil belum punya avatar sendiri.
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

  return (
    <div className="card-pro p-6 space-y-3">
      <div>
        <h2 className="text-base font-extrabold text-slate-900">
          Akun Terhubung
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Hubungkan akun Discord/Google ke akun ini — bukan membuat akun baru.
          Setelah terhubung, kamu bisa login pakai Discord dengan data yang sama.
        </p>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500">Memuat…</p>
      ) : (
        <div className="space-y-2">
          {identities.map((identity) => (
            <div
              key={identity.id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">
                  {PROVIDER_LABEL[identity.provider] ?? identity.provider}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {identity.provider === 'email'
                    ? 'Login utama'
                    : identity.handle || 'Terhubung'}
                </div>
              </div>
              {identity.provider !== 'email' && (
                <button
                  type="button"
                  disabled={busy === identity.provider}
                  onClick={() => void disconnect(identity)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-600 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Unlink className="w-3 h-3" />
                  Lepas
                </button>
              )}
            </div>
          ))}

          {!identities.some((i) => i.provider === 'discord') && (
            <button
              type="button"
              disabled={busy === 'discord'}
              onClick={() => void connect('discord')}
              className="w-full py-2.5 rounded-xl bg-[#5865F2] hover:bg-[#4a55d8] text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Link2 className="w-4 h-4" />
              Hubungkan Discord ke Akun Ini
            </button>
          )}

          {!identities.some((i) => i.provider === 'google') && (
            <button
              type="button"
              disabled={busy === 'google'}
              onClick={() => void connect('google')}
              className="w-full py-2.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Link2 className="w-4 h-4" />
              Hubungkan Google ke Akun Ini
            </button>
          )}

          <button
            type="button"
            onClick={() => void load()}
            className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Muat ulang status
          </button>
        </div>
      )}
    </div>
  );
};
