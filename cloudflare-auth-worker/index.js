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
const LINK_TICKET_TTL_MS = 5 * 60 * 1000;
const SAFE_NEXT_RE = /^\/(?:dashboard|settings|auth\/callback)(?:\?[^#]*)?$/;
const SAFE_DISCORD_HASH_RE = /^[a-zA-Z0-9_]{4,80}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

async function createSignedToken(secret, payload) {
  const encoded = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(secret, encoded);
  return `${encoded}.${sig}`;
}

async function verifySignedToken(secret, token, ttlMs) {
  if (!token) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = await hmacSign(secret, encoded);
  if (!constantTimeEqual(sig, expectedSig)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(base64UrlDecode(encoded)));
    if (!data || typeof data !== 'object') return null;
    if (!Number.isFinite(data.ts) || Date.now() - data.ts > ttlMs) return null;
    return data;
  } catch {
    return null;
  }
}

async function createStateCookie(secret, payload) {
  const token = await createSignedToken(secret, payload);
  return `${STATE_COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`;
}

async function verifyStateCookie(secret, cookieVal, expectedProvider, returnedState) {
  if (!cookieVal || !returnedState) return null;
  const data = await verifySignedToken(secret, cookieVal, STATE_TTL_MS);
  if (!data) return null;
  if (data.provider !== expectedProvider) return null;
  if (!constantTimeEqual(String(data.state || ''), String(returnedState))) return null;
  return data;
}

function linkErrorRedirect(appOrigin, code) {
  return redirectWithHeaders(
    `${appOrigin}/settings?link_error=${encodeURIComponent(code)}`,
    { 'Set-Cookie': clearStateCookie() }
  );
}

function corsHeaders(req, appOrigin) {
  const origin = String(req.headers.get('origin') || '').replace(/\/+$/, '');
  const allowed = origin === appOrigin ? origin : appOrigin;
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

async function linkSupabaseIdentity(env, { userId, provider, providerId, identityData }) {
  const supaUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const svcKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!supaUrl || !svcKey) throw new Error('missing_supabase_env');

  const res = await fetch(`${supaUrl}/rest/v1/rpc/link_oauth_identity`, {
    method: 'POST',
    headers: {
      apikey: svcKey,
      Authorization: `Bearer ${svcKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_user_id: userId,
      p_provider: provider,
      p_provider_id: providerId,
      p_identity_data: identityData,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    console.error('[philia-auth] link_oauth_identity error:', res.status, errText.slice(0, 300));
    throw new Error(`link_oauth_identity_${res.status}`);
  }
  const result = await res.json();
  return typeof result === 'string' ? result : '';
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

    // ─── CORS PREFLIGHT & TICKET ISSUER FOR CUSTOM-DOMAIN ACCOUNT LINKING ───
    if (url.pathname === '/link/start' && req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: securityHeaders(corsHeaders(req, appOrigin)),
      });
    }

    if (url.pathname === '/link/start' && req.method === 'POST') {
      const cors = corsHeaders(req, appOrigin);
      if (
        !assertEnv(env, ['STATE_SIGNING_SECRET', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'], 'link_start')
      ) {
        return new Response(JSON.stringify({ error: 'server_not_configured' }), {
          status: 500,
          headers: securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8' }),
        });
      }
      const authHeader = String(req.headers.get('authorization') || '');
      const accessToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      if (!accessToken) {
        return new Response(JSON.stringify({ error: 'unauthorized' }), {
          status: 401,
          headers: securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8' }),
        });
      }
      let body = {};
      try {
        body = await req.json();
      } catch {
        body = {};
      }
      const provider = String(body?.provider || '').trim().toLowerCase();
      if (provider !== 'google' && provider !== 'discord') {
        return new Response(JSON.stringify({ error: 'invalid_provider' }), {
          status: 400,
          headers: securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8' }),
        });
      }
      const supaUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
      const svcKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
      const userRes = await fetch(`${supaUrl}/auth/v1/user`, {
        headers: {
          apikey: svcKey,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!userRes.ok) {
        return new Response(JSON.stringify({ error: 'invalid_session' }), {
          status: 401,
          headers: securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8' }),
        });
      }
      const userData = await userRes.json();
      const uid = String(userData?.id || '').trim();
      if (!UUID_RE.test(uid)) {
        return new Response(JSON.stringify({ error: 'invalid_session' }), {
          status: 401,
          headers: securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8' }),
        });
      }
      const ticket = await createSignedToken(env.STATE_SIGNING_SECRET, {
        purpose: 'link',
        uid,
        provider,
        ts: Date.now(),
      });
      const next = sanitizeNextPath(body?.next || '/settings');
      const redirectUrl = `${authOrigin}/${provider}/link?ticket=${encodeURIComponent(ticket)}&next=${encodeURIComponent(next)}`;
      return new Response(JSON.stringify({ redirectUrl }), {
        status: 200,
        headers: securityHeaders({ ...cors, 'Content-Type': 'application/json; charset=utf-8' }),
      });
    }

    if (req.method !== 'GET') {
      return new Response('Method Not Allowed', { status: 405, headers: securityHeaders() });
    }

    // ─── GOOGLE / DISCORD ACCOUNT LINK START (TOP-LEVEL REDIRECT) ───
    if (url.pathname === '/google/link' || url.pathname === '/discord/link') {
      const provider = url.pathname === '/google/link' ? 'google' : 'discord';
      const requiredClientKey = provider === 'google' ? 'GOOGLE_CLIENT_ID' : 'DISCORD_CLIENT_ID';
      if (!assertEnv(env, [requiredClientKey, 'STATE_SIGNING_SECRET'], `${provider}_link`)) {
        return linkErrorRedirect(appOrigin, 'server_not_configured');
      }
      const ticketStr = url.searchParams.get('ticket') || '';
      const ticket = await verifySignedToken(env.STATE_SIGNING_SECRET, ticketStr, LINK_TICKET_TTL_MS);
      if (
        !ticket ||
        ticket.purpose !== 'link' ||
        ticket.provider !== provider ||
        !UUID_RE.test(String(ticket.uid || ''))
      ) {
        return linkErrorRedirect(appOrigin, 'invalid_ticket');
      }
      const state = randomToken(32);
      const codeVerifier = randomToken(32);
      const codeChallenge = await sha256Base64Url(codeVerifier);
      const next = sanitizeNextPath(url.searchParams.get('next') || '/settings');
      const cookie = await createStateCookie(env.STATE_SIGNING_SECRET, {
        provider,
        mode: 'link',
        linkUid: String(ticket.uid),
        state,
        cv: codeVerifier,
        next,
        ts: Date.now(),
      });
      if (provider === 'google') {
        const authorize = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authorize.searchParams.set('client_id', String(env.GOOGLE_CLIENT_ID || '').trim());
        authorize.searchParams.set('redirect_uri', `${authOrigin}/google/callback`);
        authorize.searchParams.set('response_type', 'code');
        authorize.searchParams.set('scope', 'openid email profile');
        authorize.searchParams.set('state', state);
        authorize.searchParams.set('code_challenge', codeChallenge);
        authorize.searchParams.set('code_challenge_method', 'S256');
        authorize.searchParams.set('prompt', 'select_account');
        authorize.searchParams.set('access_type', 'online');
        return redirectWithHeaders(authorize.toString(), { 'Set-Cookie': cookie });
      }
      const authorize = new URL('https://discord.com/oauth2/authorize');
      authorize.searchParams.set('client_id', String(env.DISCORD_CLIENT_ID || '').trim());
      authorize.searchParams.set('redirect_uri', `${authOrigin}/discord/callback`);
      authorize.searchParams.set('response_type', 'code');
      authorize.searchParams.set('scope', 'identify email');
      authorize.searchParams.set('state', state);
      authorize.searchParams.set('code_challenge', codeChallenge);
      authorize.searchParams.set('code_challenge_method', 'S256');
      return redirectWithHeaders(authorize.toString(), { 'Set-Cookie': cookie });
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

        const googleSub = String(profile.sub || '').trim();
        const fullName = String(profile.name || '').trim();
        const avatarUrl = String(profile.picture || '').trim();

        if (stateData.mode === 'link' && UUID_RE.test(String(stateData.linkUid || ''))) {
          if (!googleSub) return linkErrorRedirect(appOrigin, 'profile_fetch_failed');
          const linkStatus = await linkSupabaseIdentity(env, {
            userId: String(stateData.linkUid),
            provider: 'google',
            providerId: googleSub,
            identityData: {
              sub: googleSub,
              provider_id: googleSub,
              email,
              email_verified: true,
              ...(fullName ? { full_name: fullName.slice(0, 100), name: fullName.slice(0, 100) } : {}),
              ...(avatarUrl.startsWith('https://') ? { avatar_url: avatarUrl.slice(0, 2000), picture: avatarUrl.slice(0, 2000) } : {}),
            },
          });
          if (linkStatus === 'already_linked_other') {
            return linkErrorRedirect(appOrigin, 'already_linked');
          }
          if (linkStatus !== 'linked' && linkStatus !== 'already_linked_self') {
            return linkErrorRedirect(appOrigin, 'link_failed');
          }
          return redirectWithHeaders(
            `${appOrigin}/settings?linked=google`,
            { 'Set-Cookie': clearStateCookie() }
          );
        }

        const hashedToken = await mintSupabaseLink(env, {
          email,
          fullName,
          avatarUrl,
          provider: 'google',
          providerId: googleSub,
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

        const discordId = String(profile.id || '').trim();
        const avatarHash = String(profile.avatar || '');
        const avatarUrl =
          /^\d{10,25}$/.test(discordId) && SAFE_DISCORD_HASH_RE.test(avatarHash)
            ? `https://cdn.discordapp.com/avatars/${discordId}/${avatarHash}.png`
            : '';
        const discordName = String(profile.global_name || profile.username || '').trim();
        const discordUsername = String(profile.username || '').trim();

        if (stateData.mode === 'link' && UUID_RE.test(String(stateData.linkUid || ''))) {
          if (!discordId) return linkErrorRedirect(appOrigin, 'profile_fetch_failed');
          const linkStatus = await linkSupabaseIdentity(env, {
            userId: String(stateData.linkUid),
            provider: 'discord',
            providerId: discordId,
            identityData: {
              sub: discordId,
              provider_id: discordId,
              email,
              email_verified: true,
              ...(discordUsername ? { username: discordUsername.slice(0, 100), preferred_username: discordUsername.slice(0, 100) } : {}),
              ...(discordName ? { full_name: discordName.slice(0, 100) } : {}),
              ...(avatarUrl ? { avatar_url: avatarUrl, picture: avatarUrl } : {}),
            },
          });
          if (linkStatus === 'already_linked_other') {
            return linkErrorRedirect(appOrigin, 'already_linked');
          }
          if (linkStatus !== 'linked' && linkStatus !== 'already_linked_self') {
            return linkErrorRedirect(appOrigin, 'link_failed');
          }
          return redirectWithHeaders(
            `${appOrigin}/settings?linked=discord`,
            { 'Set-Cookie': clearStateCookie() }
          );
        }

        const hashedToken = await mintSupabaseLink(env, {
          email,
          fullName: discordName,
          avatarUrl,
          provider: 'discord',
          providerId: discordId,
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
