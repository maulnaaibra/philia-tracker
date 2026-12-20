-- Kuota harian "Tanya AI" (relay OpenCode Go) untuk web Philia Tracker.
-- Hanya diakses oleh Edge Function reader-ai lewat service_role.

create table if not exists public.reader_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  used_tokens bigint not null default 0,
  requests integer not null default 0,
  last_request_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.reader_ai_usage enable row level security;

-- Tidak ada policy untuk anon/authenticated: akses hanya lewat service_role.

create or replace function public.reader_ai_reserve(
  p_user_id uuid,
  p_day date,
  p_token_limit bigint,
  p_request_limit integer,
  p_cooldown_seconds integer,
  p_reserve_tokens bigint
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rec public.reader_ai_usage%rowtype;
  v_now timestamptz := now();
  v_retry integer := 0;
  v_remaining bigint;
  v_reserved bigint;
begin
  insert into public.reader_ai_usage (user_id, day)
  values (p_user_id, p_day)
  on conflict (user_id, day) do nothing;

  select * into v_rec
  from public.reader_ai_usage
  where user_id = p_user_id and day = p_day
  for update;

  if p_cooldown_seconds > 0 and v_rec.last_request_at is not null then
    v_retry := greatest(
      0,
      ceil(p_cooldown_seconds - extract(epoch from (v_now - v_rec.last_request_at)))
    )::integer;
    if v_retry > 0 then
      return jsonb_build_object(
        'ok', false,
        'reason', 'cooldown',
        'retry_after', v_retry,
        'used_tokens', v_rec.used_tokens,
        'requests', v_rec.requests,
        'token_limit', p_token_limit,
        'request_limit', p_request_limit
      );
    end if;
  end if;

  if p_request_limit > 0 and v_rec.requests >= p_request_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'request_limit',
      'used_tokens', v_rec.used_tokens,
      'requests', v_rec.requests,
      'token_limit', p_token_limit,
      'request_limit', p_request_limit
    );
  end if;

  v_remaining := greatest(0, p_token_limit - v_rec.used_tokens);
  if p_token_limit > 0 and v_remaining < 64 then
    return jsonb_build_object(
      'ok', false,
      'reason', 'token_limit',
      'used_tokens', v_rec.used_tokens,
      'requests', v_rec.requests,
      'token_limit', p_token_limit,
      'request_limit', p_request_limit
    );
  end if;

  if p_token_limit > 0 then
    v_reserved := least(greatest(1, p_reserve_tokens), v_remaining);
  else
    v_reserved := greatest(0, p_reserve_tokens);
  end if;

  update public.reader_ai_usage
  set used_tokens = used_tokens + v_reserved,
      requests = requests + 1,
      last_request_at = v_now,
      updated_at = v_now
  where user_id = p_user_id and day = p_day
  returning * into v_rec;

  return jsonb_build_object(
    'ok', true,
    'reserved_tokens', v_reserved,
    'used_tokens', v_rec.used_tokens,
    'requests', v_rec.requests,
    'token_limit', p_token_limit,
    'request_limit', p_request_limit,
    'remaining_tokens', greatest(0, p_token_limit - v_rec.used_tokens)
  );
end;
$$;

create or replace function public.reader_ai_finalize(
  p_user_id uuid,
  p_day date,
  p_delta_tokens bigint
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.reader_ai_usage
  set used_tokens = greatest(0, used_tokens + coalesce(p_delta_tokens, 0)),
      updated_at = now()
  where user_id = p_user_id and day = p_day;
end;
$$;

revoke all on function public.reader_ai_reserve(uuid, date, bigint, integer, integer, bigint) from public, anon, authenticated;
revoke all on function public.reader_ai_finalize(uuid, date, bigint) from public, anon, authenticated;
grant execute on function public.reader_ai_reserve(uuid, date, bigint, integer, integer, bigint) to service_role;
grant execute on function public.reader_ai_finalize(uuid, date, bigint) to service_role;
grant select, insert, update, delete on public.reader_ai_usage to service_role;
