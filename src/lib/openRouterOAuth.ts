const PKCE_STORAGE_KEY = 'philia_openrouter_pkce_v1';

interface StoredPkceState {
  verifier: string;
  returnPath: string;
  createdAt: number;
}

export const OPENROUTER_MODEL_OPTIONS = [
  {
    id: 'openrouter/free',
    label: 'Auto Model Gratis (Gratis · Tanpa Saldo)',
    shortLabel: 'Free Auto',
    tier: 'free',
  },
  {
    id: 'google/gemini-2.5-flash',
    label: 'Google Gemini 2.5 Flash (Cepat)',
    shortLabel: 'Gemini 2.5 Flash',
    tier: 'paid',
  },
  {
    id: 'anthropic/claude-3.5-haiku',
    label: 'Anthropic Claude 3.5 Haiku (Cepat)',
    shortLabel: 'Claude 3.5 Haiku',
    tier: 'paid',
  },
  {
    id: 'anthropic/claude-sonnet-4',
    label: 'Anthropic Claude Sonnet 4 (Akurat)',
    shortLabel: 'Claude Sonnet 4',
    tier: 'paid',
  },
  {
    id: 'openai/gpt-4o-mini',
    label: 'OpenAI GPT-4o Mini',
    shortLabel: 'GPT-4o Mini',
    tier: 'paid',
  },
  {
    id: 'deepseek/deepseek-chat',
    label: 'DeepSeek Chat',
    shortLabel: 'DeepSeek Chat',
    tier: 'paid',
  },
] as const;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function generatePkcePair(): Promise<{
  verifier: string;
  challenge: string;
}> {
  const randomBytes = new Uint8Array(48);
  crypto.getRandomValues(randomBytes);
  const verifier = bytesToBase64Url(randomBytes);
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  const challenge = bytesToBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

function savePkceState(state: StoredPkceState): void {
  const raw = JSON.stringify(state);
  try {
    sessionStorage.setItem(PKCE_STORAGE_KEY, raw);
  } catch {
    // ignore storage errors
  }
  try {
    localStorage.setItem(PKCE_STORAGE_KEY, raw);
  } catch {
    // ignore storage errors
  }
}

function loadPkceState(): StoredPkceState | null {
  for (const store of [
    () => sessionStorage.getItem(PKCE_STORAGE_KEY),
    () => localStorage.getItem(PKCE_STORAGE_KEY),
  ]) {
    try {
      const raw = store();
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<StoredPkceState>;
      if (
        typeof parsed?.verifier === 'string' &&
        parsed.verifier.length >= 20
      ) {
        return {
          verifier: parsed.verifier,
          returnPath:
            typeof parsed.returnPath === 'string' &&
            parsed.returnPath.startsWith('/')
              ? parsed.returnPath
              : '/settings',
          createdAt:
            typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
        };
      }
    } catch {
      // continue to fallback store
    }
  }
  return null;
}

export function clearOpenRouterPkceState(): void {
  try {
    sessionStorage.removeItem(PKCE_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(PKCE_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function buildOpenRouterCallbackUrl(): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
  return `${window.location.origin}${base}/ai-oauth/openrouter`;
}

/**
 * Starts OpenRouter's official browser OAuth PKCE flow so users can link
 * their AI account in 1 click without manually copying/pasting an API key.
 */
export async function buildOpenRouterAuthUrl(
  returnPath?: string
): Promise<string> {
  const safeReturn =
    returnPath && returnPath.startsWith('/')
      ? returnPath
      : `${window.location.pathname}${window.location.search}` || '/settings';

  const { verifier, challenge } = await generatePkcePair();
  savePkceState({
    verifier,
    returnPath: safeReturn,
    createdAt: Date.now(),
  });

  const callbackUrl = buildOpenRouterCallbackUrl();
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `https://openrouter.ai/auth?${params.toString()}`;
}

export async function startOpenRouterOAuth(
  returnPath?: string
): Promise<void> {
  const url = await buildOpenRouterAuthUrl(returnPath);
  window.location.assign(url);
}

export interface OpenRouterKeyMeta {
  label: string;
  isFreeTier: boolean;
  limitRemaining: number | null;
}

export async function fetchOpenRouterKeyMeta(
  apiKey: string,
  signal?: AbortSignal
): Promise<OpenRouterKeyMeta | null> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return null;
  try {
    const res = await fetch('https://openrouter.ai/api/v1/key', {
      method: 'GET',
      signal,
      headers: {
        Authorization: `Bearer ${cleanKey}`,
      },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        label?: string;
        is_free_tier?: boolean;
        limit_remaining?: number | null;
      };
    };
    const data = json?.data;
    if (!data) return null;
    return {
      label: typeof data.label === 'string' && data.label.trim() ? data.label.trim() : 'Akun OpenRouter',
      isFreeTier: Boolean(data.is_free_tier),
      limitRemaining:
        typeof data.limit_remaining === 'number' ? data.limit_remaining : null,
    };
  } catch {
    return null;
  }
}

export interface OpenRouterExchangeResult {
  key: string;
  label: string;
  isFreeTier: boolean;
  limitRemaining: number | null;
  returnPath: string;
}

export async function exchangeOpenRouterOAuthCode(
  code: string
): Promise<OpenRouterExchangeResult> {
  const cleanCode = code.trim();
  if (!cleanCode) {
    throw new Error('Kode otorisasi OpenRouter kosong.');
  }

  const state = loadPkceState();
  if (!state?.verifier) {
    throw new Error(
      'Sesi verifikasi OpenRouter tidak ditemukan atau sudah kedaluwarsa. Coba klik Hubungkan lagi.'
    );
  }

  const res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      code: cleanCode,
      code_verifier: state.verifier,
      code_challenge_method: 'S256',
    }),
  });

  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as {
        error?: { message?: string };
        message?: string;
      };
      detail = errJson?.error?.message || errJson?.message || '';
    } catch {
      detail = '';
    }
    throw new Error(
      detail
        ? `Gagal menukar kode OpenRouter: ${detail}`
        : `Gagal menghubungkan akun OpenRouter (HTTP ${res.status}).`
    );
  }

  const json = (await res.json()) as { key?: string };
  const mintedKey = typeof json?.key === 'string' ? json.key.trim() : '';
  if (!mintedKey) {
    throw new Error('OpenRouter tidak mengembalikan token akses.');
  }

  clearOpenRouterPkceState();

  const meta = await fetchOpenRouterKeyMeta(mintedKey);
  return {
    key: mintedKey,
    label: meta?.label ?? 'Akun OpenRouter',
    isFreeTier: meta?.isFreeTier ?? true,
    limitRemaining: meta?.limitRemaining ?? null,
    returnPath: state.returnPath,
  };
}
