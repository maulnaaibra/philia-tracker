// Membuat akun "nomor telepon" (fallback tanpa provider SMS) dengan email
// sintetis yang langsung dikonfirmasi, supaya tetap bisa dipakai walau
// "Confirm email" menyala. Hanya membuat user baru, tidak bisa login.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: 'no service key' }, 500);

  let body: { phone?: unknown; password?: unknown; fullName?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad json' }, 400);
  }

  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 60) : '';

  if (!/^\+[1-9]\d{7,15}$/.test(phone)) return json({ error: 'bad phone' }, 400);
  if (password.length < 8) return json({ error: 'weak password' }, 400);

  const digits = phone.replace(/\D/g, '');
  const email = `hp.${digits}@phone.nihongotracker.my.id`;

  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName || undefined,
        phone,
        auth_method: 'phone',
      },
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    if (/already|exists|registered/i.test(text)) {
      // Akun lama mungkin dibuat saat konfirmasi email belum aktif -> pastikan
      // email sintetisnya dianggap terkonfirmasi (tanpa mengubah password).
      try {
        const linkRes = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
          method: 'POST',
          headers: {
            apikey: SERVICE_KEY,
            Authorization: `Bearer ${SERVICE_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ type: 'magiclink', email }),
        });
        const linkJson = (await linkRes.json()) as { user?: { id?: string } };
        const id = linkJson.user?.id;
        if (id) {
          await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
            method: 'PUT',
            headers: {
              apikey: SERVICE_KEY,
              Authorization: `Bearer ${SERVICE_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email_confirm: true }),
          });
        }
      } catch {
        // ignore
      }
      return json({ error: 'exists' }, 409);
    }
    return json({ error: text.slice(0, 240) }, 502);
  }

  let userId: string | undefined;
  try {
    userId = (JSON.parse(text) as { id?: string }).id;
  } catch {
    // ignore
  }

  return json({ ok: true, userId, email });
});
