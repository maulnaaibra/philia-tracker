-- Security Step 3:
-- 1. Remove hardcoded secret from public.get_public_leaderboard (store SHA-256 hash in locked table).
-- 2. Hash public.tracker_devices.token as token_hash (drop plaintext token column).

-- 1. Private hashed API keys table (RLS on, zero policies, no anon/authenticated grants)
CREATE TABLE IF NOT EXISTS public.private_api_keys (
  name text PRIMARY KEY,
  sha256_hash text NOT NULL CHECK (char_length(sha256_hash) = 64),
  rotated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.private_api_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.private_api_keys FROM PUBLIC, anon, authenticated;

INSERT INTO public.private_api_keys (name, sha256_hash, rotated_at)
VALUES (
  'public_leaderboard',
  '26a89fcde668c6a3b4862c29d1892000c3691d2d4034f763b93176712b04d26b',
  now()
)
ON CONFLICT (name) DO UPDATE
SET sha256_hash = EXCLUDED.sha256_hash,
    rotated_at = EXCLUDED.rotated_at;

CREATE OR REPLACE FUNCTION public.get_public_leaderboard(
  p_board text DEFAULT 'overall'::text,
  p_limit integer DEFAULT 50,
  p_key text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_expected_hash text;
  v_provided_hash text;
  v_board text := lower(coalesce(nullif(p_board, ''), 'overall'));
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_rows jsonb;
  v_total integer;
begin
  select sha256_hash into v_expected_hash
  from public.private_api_keys
  where name = 'public_leaderboard';

  v_provided_hash := encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if v_expected_hash is null or coalesce(p_key, '') = '' or v_provided_hash is distinct from v_expected_hash then
    return jsonb_build_object('error', 'unauthorized');
  end if;

  if v_board not in ('overall', 'reading', 'week') then
    return jsonb_build_object('error', 'board harus overall, reading, atau week');
  end if;

  with base as (
    select l.user_id,
           sum(l.duration_minutes)::bigint as minutes,
           count(*)::bigint as sessions,
           count(distinct l.logged_date)::bigint as days,
           coalesce(sum(l.characters_read), 0)::bigint as chars
    from public.immersion_logs l
    where (v_board <> 'reading' or l.category in ('light_novel','book','manga','visual_novel','reading'))
      and (v_board <> 'week' or l.logged_date >= date_trunc('week', (now() at time zone 'Asia/Jakarta'))::date)
    group by l.user_id
  ), ranked as (
    select b.*, p.full_name, p.username, p.avatar_url, p.jlpt_level,
           rank() over (order by b.minutes desc, b.chars desc) as rnk
    from base b
    join public.profiles p on p.id = b.user_id
    where coalesce(p.is_public, true) = true
  )
  select
    jsonb_agg(
      jsonb_build_object(
        'rank', rnk,
        'name', coalesce(nullif(full_name, ''), username, 'Pelajar'),
        'username', username,
        'avatar', avatar_url,
        'level', jlpt_level,
        'score', jsonb_build_object(
          'minutes', minutes,
          'hours', round(minutes / 60.0, 1),
          'sessions', sessions,
          'days', days,
          'characters', chars
        ),
        'display', jsonb_build_object(
          'value', round(minutes / 60.0, 1) || ' jam',
          'detail', sessions || ' sesi · ' || days || ' hari'
        ),
        'url', 'https://philiatracker.my.id/u/' || coalesce(username, user_id::text)
      )
      order by rnk
    ),
    (select count(*)::int from base)
  into v_rows, v_total
  from ranked
  where rnk <= v_limit;

  return jsonb_build_object(
    'board', v_board,
    'generated_at', (extract(epoch from now()) * 1000)::bigint,
    'total', coalesce(v_total, 0),
    'rows', coalesce(v_rows, '[]'::jsonb),
    'url', 'https://philiatracker.my.id/dashboard?tab=leaderboard'
  );
end;
$function$;

-- 2. Hash tracker_devices.token -> token_hash and drop plaintext column.
ALTER TABLE public.tracker_devices
  ADD COLUMN IF NOT EXISTS token_hash text;

UPDATE public.tracker_devices
SET token_hash = encode(extensions.digest(token, 'sha256'), 'hex')
WHERE token_hash IS NULL AND token IS NOT NULL;

ALTER TABLE public.tracker_devices
  ALTER COLUMN token_hash SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_devices_token_hash
  ON public.tracker_devices (token_hash);

ALTER TABLE public.tracker_devices
  DROP COLUMN IF EXISTS token;

CREATE OR REPLACE FUNCTION public.tracker_pair(p_name text DEFAULT 'PC'::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_token text;
  v_hash text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  insert into public.tracker_devices(user_id, name, token_hash)
  values (v_uid, coalesce(nullif(btrim(p_name), ''), 'PC'), v_hash)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'device_id', v_id, 'token', v_token);
end $function$;

CREATE OR REPLACE FUNCTION public.tracker_ingest(p_token text, p_sessions jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_dev public.tracker_devices;
  v_hash text;
  v_item jsonb;
  v_count int := 0;
  v_key text;
begin
  if char_length(coalesce(p_token, '')) < 16 then
    return jsonb_build_object('ok', false, 'error', 'invalid token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into v_dev from public.tracker_devices where token_hash = v_hash;
  if v_dev.id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid token');
  end if;
  update public.tracker_devices set last_seen_at = now() where id = v_dev.id;

  for v_item in select * from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) loop
    v_key := coalesce(nullif(v_item->>'source_key',''), (v_item->>'logged_date') || '|' || (v_item->>'category') || '|' || (v_item->>'title'));
    insert into public.tracker_sessions(
      user_id, device_id, source_key, title, category, episode, chapter, unit,
      duration_minutes, cards_mined, notes, logged_date
    ) values (
      v_dev.user_id, v_dev.id, v_key,
      v_item->>'title', v_item->>'category',
      nullif(v_item->>'episode','')::int,
      nullif(v_item->>'chapter','')::int,
      v_item->>'unit',
      coalesce(nullif(v_item->>'duration_minutes','')::int, 0),
      coalesce(nullif(v_item->>'cards_mined','')::int, 0),
      v_item->>'notes',
      coalesce(nullif(v_item->>'logged_date','')::date, current_date)
    )
    on conflict (device_id, source_key) do update
      set duration_minutes = least(600, tracker_sessions.duration_minutes + excluded.duration_minutes),
          notes = coalesce(excluded.notes, tracker_sessions.notes),
          updated_at = now(),
          status = 'pending';
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok', true, 'received', v_count);
end $function$;

REVOKE EXECUTE ON FUNCTION public.tracker_pair(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tracker_pair(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.tracker_ingest(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.tracker_ingest(text, jsonb) TO anon, authenticated;
