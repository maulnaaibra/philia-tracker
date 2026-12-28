import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const LEGACY_RUNTIME_SUPABASE_KEY = 'immersiontrack_supabase_config_v1';

const DEFAULT_SUPABASE_URL = 'https://api.philiatracker.my.id';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk4NDMyNzY5LCJleHAiOjIxMTM3OTI3Njl9.KgEzLxrjku6gEEnR9PdOBwY95TqSNwS6ZYczn1-FCeo';

const envUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const envKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_RUNTIME_SUPABASE_KEY);
  }
} catch {
  // ignore storage cleanup errors
}

function isValidSupabaseConfig(url: string, key: string): boolean {
  try {
    const parsed = new URL(url);
    return Boolean(
      parsed.protocol === 'https:' &&
        parsed.hostname &&
        key &&
        !url.includes('your-project-id') &&
        !url.includes('your-project.supabase.co') &&
        !url.includes('placeholder.supabase.co') &&
        !key.includes('your-anon-public-key') &&
        !key.includes('your-anon-key') &&
        !key.includes('placeholder-anon-key')
    );
  } catch {
    return false;
  }
}

const resolvedUrl = isValidSupabaseConfig(envUrl, envKey)
  ? envUrl
  : DEFAULT_SUPABASE_URL;
const resolvedKey = isValidSupabaseConfig(envUrl, envKey)
  ? envKey
  : DEFAULT_SUPABASE_ANON_KEY;

export const SUPABASE_URL: string = resolvedUrl;
export const SUPABASE_ANON_KEY: string = resolvedKey;

export const isSupabaseConfigured: boolean = isValidSupabaseConfig(
  resolvedUrl,
  resolvedKey
);

function buildClient(url: string, anonKey: string): SupabaseClient {
  return createClient(
    url || 'https://placeholder.supabase.co',
    anonKey || 'placeholder-anon-key',
    {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    }
  );
}

export const supabase: SupabaseClient = buildClient(resolvedUrl, resolvedKey);
