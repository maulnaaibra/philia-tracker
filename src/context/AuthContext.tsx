import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEMO_MODE_KEY } from '../lib/demoData';
import {
  composeBioWithMetadataTags,
  extractBioMetadataTags,
  extractDiscordIdentityFromAuthMeta,
  sanitizeSafeImageUrl,
  sanitizeUsername,
} from '../lib/profileMeta';
import type { Profile } from '../types';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  passwordRecoveryMode: boolean;
  clearPasswordRecovery: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [loading, setLoading] = useState<boolean>(() => isSupabaseConfigured);

  useEffect(() => {
    try {
      localStorage.removeItem(DEMO_MODE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const fetchOrInitProfile = useCallback(async (authUser: User) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error) return;

    const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
    const provider =
      typeof authUser.app_metadata?.provider === 'string'
        ? authUser.app_metadata.provider
        : authUser.identities?.some((id) => id.provider === 'discord')
          ? 'discord'
          : null;
    const rawPhone =
      (authUser.phone && authUser.phone.trim()) ||
      (typeof meta.phone === 'string' && meta.phone.trim()) ||
      (authUser.email?.startsWith('hp.') &&
      authUser.email.endsWith('@phone.nihongotracker.my.id')
        ? `+${authUser.email.slice(3).split('@')[0]}`
        : null);
    const emailLocal =
      authUser.email &&
      !authUser.email.endsWith('@phone.nihongotracker.my.id')
        ? authUser.email.split('@')[0]
        : '';
    const discordMeta = extractDiscordIdentityFromAuthMeta(meta, provider);

    const rawName =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      discordMeta.displayName ||
      emailLocal ||
      (rawPhone ? `Pelajar ${rawPhone.slice(-4)}` : 'Pelajar Immersion');
    const fallbackName = rawName.slice(0, 100);
    const fallbackUsername = sanitizeUsername(
      (typeof meta.username === 'string' && meta.username) ||
        emailLocal ||
        discordMeta.displayName ||
        fallbackName,
      fallbackName
    );
    const rawAvatar =
      (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
      (typeof meta.picture === 'string' && meta.picture.trim()) ||
      null;
    const fallbackAvatar = sanitizeSafeImageUrl(rawAvatar);

    if (data) {
      const existing = data as Profile & {
        username?: string | null;
        bio?: string | null;
        phone?: string | null;
        is_public?: boolean | null;
      };
      const patch: Record<string, unknown> = {};
      if (!existing.full_name && fallbackName) {
        patch.full_name = fallbackName;
      }
      if (!existing.avatar_url && fallbackAvatar) {
        patch.avatar_url = fallbackAvatar;
      }
      if (!existing.username && fallbackUsername) {
        patch.username = fallbackUsername;
      }
      if (!existing.phone && rawPhone) {
        patch.phone = rawPhone.slice(0, 24);
      }
      const existingBioMeta = extractBioMetadataTags(existing.bio);
      if (discordMeta.discordHandle && !existingBioMeta.discordHandle) {
        patch.bio = composeBioWithMetadataTags(existingBioMeta.cleanBio, {
          discordHandle: discordMeta.discordHandle,
          astraDisplayName:
            existingBioMeta.astraDisplayName || discordMeta.displayName,
          astraExam: existingBioMeta.astraExam,
        });
      }
      if (Object.keys(patch).length > 0) {
        const { data: updated } = await supabase
          .from('profiles')
          .update(patch)
          .eq('id', authUser.id)
          .select()
          .maybeSingle();
        if (updated) {
          setProfile(updated as Profile);
          return;
        }
      }
      setProfile(existing);
      return;
    }

    const initialBio = discordMeta.discordHandle
      ? composeBioWithMetadataTags('', {
          discordHandle: discordMeta.discordHandle,
          astraDisplayName: discordMeta.displayName,
        })
      : undefined;

    const { data: created } = await supabase
      .from('profiles')
      .upsert({
        id: authUser.id,
        full_name: fallbackName,
        username: fallbackUsername,
        ...(rawPhone ? { phone: rawPhone.slice(0, 24) } : {}),
        ...(initialBio ? { bio: initialBio } : {}),
        avatar_url: fallbackAvatar,
        is_public: false,
      })
      .select()
      .single();

    if (created) {
      setProfile(created as Profile);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: currentSession } }) => {
        if (!active) return;
        if (currentSession?.user) {
          setSession(currentSession);
          void fetchOrInitProfile(currentSession.user).finally(() => {
            if (active) setLoading(false);
          });
        } else {
          setSession(null);
          setProfile(null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!active) return;

      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryMode(true);
        // Link reset dari email bisa mendarat di halaman mana saja (Site URL).
        // Pastikan user langsung dibawa ke form reset password.
        try {
          const desired = `${import.meta.env.BASE_URL}login?mode=reset`;
          if (!window.location.pathname.endsWith('/login')) {
            window.location.replace(desired);
          }
        } catch {
          // ignore
        }
      } else if (event === 'SIGNED_OUT') {
        setPasswordRecoveryMode(false);
      }

      setSession(newSession);

      if (newSession?.user) {
        void fetchOrInitProfile(newSession.user);
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchOrInitProfile]);

  const refreshProfile = async () => {
    if (session?.user) {
      await fetchOrInitProfile(session.user);
    }
  };

  const signOut = async () => {
    try {
      localStorage.removeItem(DEMO_MODE_KEY);
    } catch {
      // ignore storage errors
    }
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setPasswordRecoveryMode(false);
    setSession(null);
    setProfile(null);
  };

  const clearPasswordRecovery = () => setPasswordRecoveryMode(false);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        passwordRecoveryMode,
        clearPasswordRecovery,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
