// Philia Tracker — Custom-Domain OAuth Worker (https://auth.philiatracker.my.id)
// Zero dependencies, Cloudflare Workers Free Tier (100k req/day).
// Handles Google (+ YouTube readonly scope) and Discord OAuth2 with PKCE +
// HMAC-SHA256 signed HttpOnly state cookie, verifies email_verified === true,
// and mints a genuine Supabase session preserving existing UUIDs via generate_link.
//
// Required Worker Secrets (NEVER commit real values):
//   - SUPABASE_URL          (var: https://zxdkyvxxtpnmitlcrhql.supabase.co)
//   - SUPABASE_SERVICE_ROLE_KEY
//   - GOOGLE_CLIENT_ID
//   - GOOGLE_CLIENT_SECRET
//   - DISCORD_CLIENT_ID
//   - DISCORD_CLIENT_SECRET
//   - STATE_SIGNING_SECRET  (random >= 32 bytes hex)

const STATE_COOKIE_NAME = 'philia_oauth_state';
const STATE_TTL_MS = 10 * 60 * 1000;
const SAFE_NEXT_RE = /^\/(?:dashboard|settings|auth\/callback)(?:\?[^#]*)?$/;
const SAFE_DISCORD_HASH_RE = /^[a-zA-Z0-9_]{4,80}$/;

function base64UrlEncode(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const bin = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function randomToken(byteLen = 32) {
  const buf = new Uint8Array(byteLen);
  crypto.getRandomValues(buf);
  return base64UrlEncode(buf);
}

async function sha256Base64Url(input) {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(digest);
}

async function hmacSign(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return base64UrlEncode(sig);
}

function constantTimeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function sanitizeNextPath(raw) {
  const s = String(raw || '').trim();
  if (SAFE_NEXT_RE.test(s) && !s.startsWith('//') && !s.includes('\\')) return s;
  return '/dashboard';
}

function resolveAppOrigin(env) {
  return String(env.APP_ORIGIN || 'https://philiatracker.my.id').replace(/\/+$/, '');
}

function resolveAuthOrigin(url) {
  return `${url.protocol}//${url.host}`;
}

function securityHeaders(extra = {}) {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

function redirectWithHeaders(location, extraHeaders = {}) {
  return new Response(null, {
    status: 302,
    headers: securityHeaders({ Location: location, ...extraHeaders }),
  });
}

function errorRedirect(appOrigin, code) {
  return redirectWithHeaders(
    `${appOrigin}/login?error=${encodeURIComponent(code)}`,
    { 'Set-Cookie': clearStateCookie() }
  );
}

function readCookie(req, name) {
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

function clearStateCookie() {
  return `${STATE_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

async function createStateCookie(secret, payload) {
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(secret, encoded);
  return `${STATE_COOKIE_NAME}=${encoded}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

async function verifyStateCookie(secret, cookieVal, expectedProvider, returnedState) {
  if (!cookieVal || !returnedState) return null;
  const dot = cookieVal.indexOf('.');
  if (dot <= 0) return null;
  const encoded = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expectedSig = await hmacSign(secret, encoded);
  if (!constantTimeEqual(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded)));
    if (!data || typeof data !== 'object') return null;
    if (data.provider !== expectedProvider) return null;
    if (!constantTimeEqual(String(data.state || ''), String(returnedState))) return null;
    if (!Number.isFinite(data.ts) || Date.now() - data.ts > STATE_TTL_MS) return null;
    return data;
  } catch {
    return null;
  }
}

async function resolveLinkedPrimaryEmail(supaUrl, svcKey, provider, providerId) {
  const cleanProvider = String(provider || '').trim().toLowerCase();
  const cleanId = String(providerId || '').trim();
  if (!cleanId || (cleanProvider !== 'google' && cleanProvider !== 'discord')) {
    return '';
  }
  const res = await fetch(`${supaUrl}/rest/v1/rpc/resolve_oauth_user_email`, {
    method: 'POST',
    headers: {
      apikey: svcKey,
      Authorization: `Bearer ${svcKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_provider: cleanProvider,
      p_provider_id: cleanId,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[philia-auth] resolve_oauth_user_email error:', res.status, errText.slice(0, 300));
    throw new Error(`resolve_oauth_email_${res.status}`);
  }
  const data = await res.json();
  const resolved = typeof data === 'string' ? data.trim().toLowerCase() : '';
  return resolved.includes('@') ? resolved : '';
}

async function mintSupabaseLink(env, { email, fullName, avatarUrl, provider, providerId }) {
  const supaUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const svcKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supaUrl || !svcKey) throw new Error('missing_supabase_env');

  // Resolve already-linked OAuth identities by (provider, provider_id) first so
  // users whose linked Google/Discord email differs from their primary account
  // email sign into their existing account instead of creating a duplicate.
  const linkedEmail = await resolveLinkedPrimaryEmail(supaUrl, svcKey, provider, providerId);
  const targetEmail = linkedEmail || email;

  const res = await fetch(`${supaUrl}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      apikey: svcKey,
      Authorization: `Bearer ${svcKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'magiclink',
      email: targetEmail,
      data: {
        ...(fullName ? { full_name: fullName.slice(0, 100) } : {}),
        ...(avatarUrl && avatarUrl.startsWith('https://')
          ? { avatar_url: avatarUrl.slice(0, 2000) }
          : {}),
        auth_provider: provider,
      },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[philia-auth] generate_link error:', res.status, errText.slice(0, 300));
    throw new Error(`generate_link_${res.status}`);
  }
  const data = await res.json();
  const hashedToken = data?.hashed_token || data?.properties?.hashed_token || '';
  if (!hashedToken) throw new Error('missing_hashed_token');

  // Preserve existing user metadata; only backfill empty full_name/avatar_url.
  const userId = data?.id || data?.user?.id || '';
  const existingMeta = data?.user_metadata || data?.user?.user_metadata || {};
  const validHttpsAvatar = avatarUrl && avatarUrl.startsWith('https://') ? avatarUrl.slice(0, 2000) : '';
  if (userId && ((!existingMeta.full_name && fullName) || (!existingMeta.avatar_url && validHttpsAvatar))) {
    const patchMeta = { ...existingMeta };
    if (!patchMeta.full_name && fullName) patchMeta.full_name = fullName.slice(0, 100);
    if (!patchMeta.avatar_url && validHttpsAvatar) patchMeta.avatar_url = validHttpsAvatar;
    await fetch(`${supaUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      headers: {
        apikey: svcKey,
        Authorization: `Bearer ${svcKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ user_metadata: patchMeta }),
    }).catch(() => {});
  }
  return hashedToken;
}

function missingEnvKeys(env, keys) {
  return keys.filter((k) => !String(env[k] || '').trim());
}

function assertEnv(env, keys, context = '') {
  const missing = missingEnvKeys(env, keys);
  if (missing.length > 0) {
    console.error(`[philia-auth] missing env (${context}):`, missing.join(', '));
    return false;
  }
  return true;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const appOrigin = resolveAppOrigin(env);
    const authOrigin = resolveAuthOrigin(url);

    if (req.method === 'GET' && url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, service: 'philia-auth-worker' }), {
        status: 200,
        headers: securityHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
      });
    }

    if (req.method !== 'GET') {
      return new Response('Method Not Allowed', { status: 405, headers: securityHeaders() });
    }

    // ─── GOOGLE (+ optional YOUTUBE readonly scope) LOGIN ───
    if (url.pathname === '/google/login' || url.pathname === '/youtube/login') {
      if (!assertEnv(env, ['GOOGLE_CLIENT_ID', 'STATE_SIGNING_SECRET'], 'google_login')) {
        return errorRedirect(appOrigin, 'server_not_configured');
      }
      const isYt = url.pathname === '/youtube/login';
      const state = randomToken(32);
      const codeVerifier = randomToken(32);
      const codeChallenge = await sha256Base64Url(codeVerifier);
      const next = sanitizeNextPath(
        url.searchParams.get('next') || (isYt ? '/dashboard?tab=watch' : '/dashboard')
      );
      const cookie = await createStateCookie(env.STATE_SIGNING_SECRET, {
        provider: isYt ? 'youtube' : 'google',
        state,
        cv: codeVerifier,
        next,
        ts: Date.now(),
      });
      const scope = isYt
        ? 'openid email profile https://www.googleapis.com/auth/youtube.readonly'
        : 'openid email profile';
      const authorize = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authorize.searchParams.set('client_id', env.GOOGLE_CLIENT_ID);
      authorize.searchParams.set('redirect_uri', `${authOrigin}/google/callback`);
      authorize.searchParams.set('response_type', 'code');
      authorize.searchParams.set('scope', scope);
      authorize.searchParams.set('state', state);
      authorize.searchParams.set('code_challenge', codeChallenge);
      authorize.searchParams.set('code_challenge_method', 'S256');
      authorize.searchParams.set('prompt', 'select_account');
      authorize.searchParams.set('access_type', 'online');
      return redirectWithHeaders(authorize.toString(), { 'Set-Cookie': cookie });
    }

    // ─── GOOGLE / YOUTUBE CALLBACK ───
    if (url.pathname === '/google/callback') {
      if (
        !assertEnv(env, [
          'GOOGLE_CLIENT_ID',
          'GOOGLE_CLIENT_SECRET',
          'STATE_SIGNING_SECRET',
          'SUPABASE_URL',
          'SUPABASE_SERVICE_ROLE_KEY',
        ], 'google_callback')
      ) {
        return errorRedirect(appOrigin, 'server_not_configured');
      }
      if (url.searchParams.get('error')) {
        return errorRedirect(appOrigin, 'oauth_denied');
      }
      const code = url.searchParams.get('code') || '';
      const returnedState = url.searchParams.get('state') || '';
      const cookieVal = readCookie(req, STATE_COOKIE_NAME);
      const stateData =
        (await verifyStateCookie(env.STATE_SIGNING_SECRET, cookieVal, 'google', returnedState)) ||
        (await verifyStateCookie(env.STATE_SIGNING_SECRET, cookieVal, 'youtube', returnedState));
      if (!code || !stateData) {
        return errorRedirect(appOrigin, 'invalid_state');
      }

      try {
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: String(env.GOOGLE_CLIENT_ID || '').trim(),
            client_secret: String(env.GOOGLE_CLIENT_SECRET || '').trim(),
            code,
            code_verifier: String(stateData.cv || ''),
            grant_type: 'authorization_code',
            redirect_uri: `${authOrigin}/google/callback`,
          }),
        });
        if (!tokenRes.ok) {
          const errText = await tokenRes.text().catch(() => '');
          console.error('[philia-auth] google token error:', tokenRes.status, errText.slice(0, 300));
          return errorRedirect(appOrigin, 'token_exchange_failed');
        }
        const tokens = await tokenRes.json();
        const accessToken = String(tokens.access_token || '');
        if (!accessToken) return errorRedirect(appOrigin, 'token_exchange_failed');

        const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!profileRes.ok) {
          const errText = await profileRes.text().catch(() => '');
          console.error('[philia-auth] google profile error:', profileRes.status, errText.slice(0, 300));
          return errorRedirect(appOrigin, 'profile_fetch_failed');
        }
        const profile = await profileRes.json();
        const email = String(profile.email || '').trim().toLowerCase();
        if (!email || profile.email_verified !== true) {
          return errorRedirect(appOrigin, 'unverified_email');
        }

        const hashedToken = await mintSupabaseLink(env, {
          email,
          fullName: String(profile.name || '').trim(),
          avatarUrl: String(profile.picture || '').trim(),
          provider: 'google',
          providerId: String(profile.sub || '').trim(),
        });

        const hashParams = new URLSearchParams({
          philia_token_hash: hashedToken,
          philia_next: sanitizeNextPath(stateData.next),
        });
        if (stateData.provider === 'youtube' && accessToken) {
          hashParams.set('yt_token', accessToken);
          hashParams.set('yt_exp', String(Math.max(300, Number(tokens.expires_in || 3600))));
        }
        return redirectWithHeaders(
          `${appOrigin}/auth/callback#${hashParams.toString()}`,
          { 'Set-Cookie': clearStateCookie() }
        );
      } catch {
        return errorRedirect(appOrigin, 'auth_bridge_failed');
      }
    }

    // ─── DISCORD LOGIN ───
    if (url.pathname === '/discord/login') {
      if (!assertEnv(env, ['DISCORD_CLIENT_ID', 'STATE_SIGNING_SECRET'], 'discord_login')) {
        return errorRedirect(appOrigin, 'server_not_configured');
      }
      const state = randomToken(32);
      const codeVerifier = randomToken(32);
      const codeChallenge = await sha256Base64Url(codeVerifier);
      const next = sanitizeNextPath(url.searchParams.get('next') || '/dashboard');
      const cookie = await createStateCookie(env.STATE_SIGNING_SECRET, {
        provider: 'discord',
        state,
        cv: codeVerifier,
        next,
        ts: Date.now(),
      });
      const authorize = new URL('https://discord.com/oauth2/authorize');
      authorize.searchParams.set('client_id', env.DISCORD_CLIENT_ID);
      authorize.searchParams.set('redirect_uri', `${authOrigin}/discord/callback`);
      authorize.searchParams.set('response_type', 'code');
      authorize.searchParams.set('scope', 'identify email');
      authorize.searchParams.set('state', state);
      authorize.searchParams.set('code_challenge', codeChallenge);
      authorize.searchParams.set('code_challenge_method', 'S256');
      return redirectWithHeaders(authorize.toString(), { 'Set-Cookie': cookie });
    }

    // ─── DISCORD CALLBACK ───
    if (url.pathname === '/discord/callback') {
      if (
        !assertEnv(env, [
          'DISCORD_CLIENT_ID',
          'DISCORD_CLIENT_SECRET',
          'STATE_SIGNING_SECRET',
          'SUPABASE_URL',
          'SUPABASE_SERVICE_ROLE_KEY',
        ], 'discord_callback')
      ) {
        return errorRedirect(appOrigin, 'server_not_configured');
      }
      if (url.searchParams.get('error')) {
        return errorRedirect(appOrigin, 'oauth_denied');
      }
      const code = url.searchParams.get('code') || '';
      const returnedState = url.searchParams.get('state') || '';
      const cookieVal = readCookie(req, STATE_COOKIE_NAME);
      const stateData = await verifyStateCookie(
        env.STATE_SIGNING_SECRET,
        cookieVal,
        'discord',
        returnedState
      );
      if (!code || !stateData) {
        return errorRedirect(appOrigin, 'invalid_state');
      }

      try {
        const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: String(env.DISCORD_CLIENT_ID || '').trim(),
            client_secret: String(env.DISCORD_CLIENT_SECRET || '').trim(),
            grant_type: 'authorization_code',
            code,
            code_verifier: String(stateData.cv || ''),
            redirect_uri: `${authOrigin}/discord/callback`,
          }),
        });
        if (!tokenRes.ok) {
          const errText = await tokenRes.text().catch(() => '');
          console.error('[philia-auth] discord token error:', tokenRes.status, errText.slice(0, 300));
          return errorRedirect(appOrigin, 'token_exchange_failed');
        }
        const tokens = await tokenRes.json();
        const accessToken = String(tokens.access_token || '');
        if (!accessToken) return errorRedirect(appOrigin, 'token_exchange_failed');

        const profileRes = await fetch('https://discord.com/api/users/@me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!profileRes.ok) {
          const errText = await profileRes.text().catch(() => '');
          console.error('[philia-auth] discord profile error:', profileRes.status, errText.slice(0, 300));
          return errorRedirect(appOrigin, 'profile_fetch_failed');
        }
        const profile = await profileRes.json();
        const email = String(profile.email || '').trim().toLowerCase();
        if (!email || profile.verified !== true) {
          return errorRedirect(appOrigin, 'unverified_email');
        }

        const discordId = String(profile.id || '');
        const avatarHash = String(profile.avatar || '');
        const avatarUrl =
          /^\d{10,25}$/.test(discordId) && SAFE_DISCORD_HASH_RE.test(avatarHash)
            ? `https://cdn.discordapp.com/avatars/${discordId}/${avatarHash}.png`
            : '';

        const hashedToken = await mintSupabaseLink(env, {
          email,
          fullName: String(profile.global_name || profile.username || '').trim(),
          avatarUrl,
          provider: 'discord',
          providerId: discordId.trim(),
        });

        const hashParams = new URLSearchParams({
          philia_token_hash: hashedToken,
          philia_next: sanitizeNextPath(stateData.next),
        });
        return redirectWithHeaders(
          `${appOrigin}/auth/callback#${hashParams.toString()}`,
          { 'Set-Cookie': clearStateCookie() }
        );
      } catch {
        return errorRedirect(appOrigin, 'auth_bridge_failed');
      }
    }

    return new Response('Not Found', { status: 404, headers: securityHeaders() });
  },
};
