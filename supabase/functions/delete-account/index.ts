// Menghapus akun milik user yang sedang login (butuh verifikasi JWT user).
// Data profil/log/user_library_state dihapus dulu, lalu user auth-nya.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

async function svc(path: string, init: RequestInit = {}) {
  return fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
    return json({ error: 'missing env' }, 500);
  }

  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.toLowerCase().startsWith('bearer ')) {
    return json({ error: 'unauthorized' }, 401);
  }

  // Pastikan token benar-benar milik user yang valid.
  const me = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: auth },
  });
  if (!me.ok) return json({ error: 'unauthorized' }, 401);
  const user = (await me.json()) as { id?: string; email?: string };
  if (!user.id) return json({ error: 'unauthorized' }, 401);

  const id = user.id;

  try {
    await svc(`/rest/v1/immersion_logs?user_id=eq.${id}`, { method: 'DELETE' });
    await svc(`/rest/v1/user_library_state?user_id=eq.${id}`, { method: 'DELETE' });
    await svc(`/rest/v1/profiles?id=eq.${id}`, { method: 'DELETE' });

    const del = await svc(`/auth/v1/admin/users/${id}`, { method: 'DELETE' });
    if (!del.ok) {
      const detail = await del.text();
      return json({ error: `delete ${del.status}`, detail: detail.slice(0, 200) }, 502);
    }
    return json({ ok: true });
  } catch (err) {
    return json({ error: String(err).slice(0, 200) }, 500);
  }
});
