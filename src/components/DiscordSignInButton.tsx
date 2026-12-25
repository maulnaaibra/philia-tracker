import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  supabase,
} from '../lib/supabase';

const DISCORD_COMMUNITY_URL = 'https://discord.gg/9ZbwNtxe';

interface DiscordSignInButtonProps {
  onSuccess?: () => void;
  disabled?: boolean;
}

const DiscordLogo: React.FC<{ className?: string }> = ({
  className = 'w-4 h-4',
}) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#5865F2"
      d="M20.317 4.369A19.79 19.79 0 0 0 15.432 3c-.21.375-.45.88-.63 1.283a18.27 18.27 0 0 0-5.601 0A12.8 12.8 0 0 0 8.57 3a19.74 19.74 0 0 0-4.886 1.369C.558 8.843-.25 13.2.154 17.492a19.9 19.9 0 0 0 6.019 3.045c.485-.66.918-1.362 1.29-2.1-.71-.267-1.388-.595-2.026-.983.17-.123.336-.252.496-.383 3.9 1.8 8.12 1.8 11.975 0 .162.132.328.26.497.383a12.7 12.7 0 0 1-2.03.985c.372.737.804 1.44 1.29 2.1a19.87 19.87 0 0 0 6.023-3.045c.474-4.984-.812-9.307-3.364-13.125ZM8.02 14.89c-1.18 0-2.15-1.085-2.15-2.42 0-1.334.95-2.42 2.15-2.42 1.21 0 2.17 1.095 2.15 2.42 0 1.335-.95 2.42-2.15 2.42Zm7.96 0c-1.18 0-2.15-1.085-2.15-2.42 0-1.334.95-2.42 2.15-2.42 1.21 0 2.17 1.095 2.15 2.42 0 1.335-.94 2.42-2.15 2.42Z"
    />
  </svg>
);

let discordEnabledPromise: Promise<boolean> | null = null;

async function isDiscordProviderEnabled(): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  if (!discordEnabledPromise) {
    discordEnabledPromise = (async () => {
      try {
        const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
          headers: { apikey: SUPABASE_ANON_KEY },
        });
        if (!res.ok) return false;
        const data = (await res.json()) as {
          external?: Record<string, boolean>;
        };
        return data.external?.discord === true;
      } catch {
        return false;
      }
    })();
  }
  return discordEnabledPromise;
}

export const DiscordSignInButton: React.FC<DiscordSignInButtonProps> = ({
  onSuccess,
  disabled = false,
}) => {
  const [busy, setBusy] = useState(false);
  const [providerEnabled, setProviderEnabled] = useState<boolean | null>(null);

  const customAuthDomain = (
    import.meta.env.VITE_AUTH_CUSTOM_DOMAIN as string | undefined
  )
    ?.trim()
    .replace(/\/+$/, '');

  useEffect(() => {
    if (customAuthDomain) {
      setProviderEnabled(true);
      return;
    }
    let active = true;
    void isDiscordProviderEnabled().then((enabled) => {
      if (active) setProviderEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, [customAuthDomain]);

  if (providerEnabled === false) {
    // OAuth Discord belum aktif di Supabase: jangan tampilkan tombol login yang
    // buntu, arahkan ke server komunitas saja.
    return (
      <a
        href={DISCORD_COMMUNITY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full py-2.5 px-4 rounded-xl bg-[#5865F2] hover:bg-[#4a55d8] text-white font-bold text-sm flex items-center justify-center gap-2.5 transition shadow-2xs"
      >
        <DiscordLogo className="w-4 h-4 shrink-0" />
        Gabung Discord Komunitas
        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
      </a>
    );
  }

  const handleClick = async () => {
    if (!isSupabaseConfigured) {
      toast.error('Layanan autentikasi belum siap. Silakan coba beberapa saat lagi.');
      return;
    }

    setBusy(true);
    try {
      if (customAuthDomain) {
        window.location.assign(
          `${customAuthDomain}/discord/login?next=${encodeURIComponent('/dashboard')}`
        );
        return;
      }

      const enabled = await isDiscordProviderEnabled();
      if (!enabled) {
        setProviderEnabled(false);
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'discord',
        options: {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}auth/callback`,
          scopes: 'identify',
        },
      });
      if (error) throw error;
      if (!data?.url) onSuccess?.();
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal membuka login Discord.';
      if (/not enabled|unsupported provider/i.test(message)) {
        setProviderEnabled(false);
      } else {
        toast.error('Login Discord gagal dimulai. Silakan coba lagi.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={disabled || busy || providerEnabled === null}
        className="w-full py-2.5 px-4 rounded-xl bg-[#5865F2] hover:bg-[#4a55d8] text-white font-bold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer shadow-2xs disabled:opacity-60"
      >
        <DiscordLogo className="w-4 h-4 shrink-0" />
        {busy ? 'Menghubungkan Discord...' : 'Lanjutkan dengan Discord'}
      </button>
    </div>
  );
};
