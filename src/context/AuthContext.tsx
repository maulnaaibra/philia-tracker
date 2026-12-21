import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  pullAppearanceFromUserMeta,
} from '../lib/appearance';
import {
  DEMO_MODE_KEY,
  pullUserGoalsFromUserMeta,
} from '../lib/demoData';
import {
  pullBuiltinOptinFromUserMeta,
  pullDictPrefsFromUserMeta,
} from '../lib/yomitanDictStore';
import {
  clearProfileMetaCache,
  composeBioWithMetadataTags,
  extractBioMetadataTags,
  extractDiscordIdentityFromAuthMeta,
  sanitizeUsername,
  syncProfileCacheFromCloud,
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
  const [freshUser, setFreshUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState(false);
  const [loading, setLoading] = useState<boolean>(() => isSupabaseConfigured);
  const lastUserIdRef = useRef<string | null>(null);
  const lastCloudSyncRef = useRef<number>(0);

  useEffect(() => {
    try {
      localStorage.removeItem(DEMO_MODE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const fetchOrInitProfile = useCallback(
    async (authUser: User, options?: { fetchFreshUser?: boolean }) => {
      let resolvedUser = authUser;
      if (options?.fetchFreshUser !== false) {
        try {
          const { data: userData, error: userErr } =
            await supabase.auth.getUser();
          if (
            !userErr &&
            userData?.user &&
            userData.user.id === authUser.id
          ) {
            resolvedUser = userData.user;
          }
        } catch {
          // fallback to current session user if network fails
        }
      }

      if (
        lastUserIdRef.current !== null &&
        lastUserIdRef.current !== resolvedUser.id
      ) {
        return;
      }

      setFreshUser(resolvedUser);
      pullAppearanceFromUserMeta(resolvedUser.user_metadata);
      pullUserGoalsFromUserMeta(resolvedUser.id, resolvedUser.user_metadata);
      pullDictPrefsFromUserMeta(resolvedUser.user_metadata);
      pullBuiltinOptinFromUserMeta(resolvedUser.user_metadata);

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', resolvedUser.id)
        .maybeSingle();

      if (error) return;
      if (
        lastUserIdRef.current !== null &&
        lastUserIdRef.current !== resolvedUser.id
      ) {
        return;
      }

      const meta = (resolvedUser.user_metadata ?? {}) as Record<
        string,
        unknown
      >;
      const provider =
        typeof resolvedUser.app_metadata?.provider === 'string'
          ? resolvedUser.app_metadata.provider
          : resolvedUser.identities?.some((id) => id.provider === 'discord')
            ? 'discord'
            : null;
      const rawPhone =
        (resolvedUser.phone && resolvedUser.phone.trim()) ||
        (typeof meta.phone === 'string' && meta.phone.trim()) ||
        (resolvedUser.email?.startsWith('hp.') &&
        resolvedUser.email.endsWith('@phone.nihongotracker.my.id')
          ? `+${resolvedUser.email.slice(3).split('@')[0]}`
          : null);
      const emailLocal =
        resolvedUser.email &&
        !resolvedUser.email.endsWith('@phone.nihongotracker.my.id')
          ? resolvedUser.email.split('@')[0]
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
      // Avatar OAuth (Google/Discord) sengaja tidak dipakai otomatis.
      // Pengguna memilih sendiri foto profilnya agar tidak tertimpa.

      const applyResolvedProfile = (resolvedProfile: Profile) => {
        syncProfileCacheFromCloud(
          resolvedUser.id,
          resolvedProfile,
          resolvedUser.email,
          resolvedUser.user_metadata
        );
        setProfile(resolvedProfile);
        lastCloudSyncRef.current = Date.now();
      };

      if (data) {
        const existing = data as Profile;
        const patch: Record<string, unknown> = {};
        if (!existing.full_name && fallbackName) {
          patch.full_name = fallbackName;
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
            .eq('id', resolvedUser.id)
            .select()
            .maybeSingle();
          if (updated) {
            applyResolvedProfile(updated as Profile);
            return;
          }
        }
        applyResolvedProfile(existing);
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
          id: resolvedUser.id,
          full_name: fallbackName,
          username: fallbackUsername,
          ...(rawPhone ? { phone: rawPhone.slice(0, 24) } : {}),
          ...(initialBio ? { bio: initialBio } : {}),
          is_public: true,
        })
        .select()
        .single();

      if (created) {
        applyResolvedProfile(created as Profile);
      }
    },
    []
  );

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
          lastUserIdRef.current = currentSession.user.id;
          setSession(currentSession);
          setFreshUser(currentSession.user);
          void fetchOrInitProfile(currentSession.user).finally(() => {
            if (active) setLoading(false);
          });
        } else {
          lastUserIdRef.current = null;
          setSession(null);
          setFreshUser(null);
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
        clearProfileMetaCache(lastUserIdRef.current);
        lastUserIdRef.current = null;
        setPasswordRecoveryMode(false);
        setFreshUser(null);
        setSession(null);
        setProfile(null);
        return;
      }

      if (event === 'INITIAL_SESSION') {
        return;
      }

      setSession(newSession);

      if (newSession?.user) {
        lastUserIdRef.current = newSession.user.id;
        setFreshUser(newSession.user);
        void fetchOrInitProfile(newSession.user, {
          fetchFreshUser: event !== 'USER_UPDATED',
        });
      } else {
        lastUserIdRef.current = null;
        setFreshUser(null);
        setProfile(null);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [fetchOrInitProfile]);

  useEffect(() => {
    const activeUser = freshUser ?? session?.user;
    if (!isSupabaseConfigured || !activeUser) return;

    const syncIfStale = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastCloudSyncRef.current < 15_000) return;
      lastCloudSyncRef.current = now;
      void fetchOrInitProfile(activeUser);
    };

    window.addEventListener('focus', syncIfStale);
    document.addEventListener('visibilitychange', syncIfStale);
    return () => {
      window.removeEventListener('focus', syncIfStale);
      document.removeEventListener('visibilitychange', syncIfStale);
    };
  }, [freshUser, session?.user, fetchOrInitProfile]);

  const refreshProfile = async () => {
    const targetUser = freshUser ?? session?.user;
    if (targetUser) {
      await fetchOrInitProfile(targetUser);
    }
  };

  const signOut = async () => {
    const uid = freshUser?.id ?? session?.user?.id ?? lastUserIdRef.current;
    try {
      localStorage.removeItem(DEMO_MODE_KEY);
    } catch {
      // ignore storage errors
    }
    clearProfileMetaCache(uid);
    lastUserIdRef.current = null;
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setPasswordRecoveryMode(false);
    setFreshUser(null);
    setSession(null);
    setProfile(null);
  };

  const clearPasswordRecovery = () => setPasswordRecoveryMode(false);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: freshUser ?? session?.user ?? null,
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
