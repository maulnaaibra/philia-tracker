-- Hardened ImmersionTrack PostgreSQL Schema & Row Level Security (RLS)
-- Apply in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql/new

-- 1. Lock down public schema defaults against unauthenticated & unexpected roles
revoke all on schema public from public;
grant usage on schema public to anon, authenticated;

alter default privileges in schema public revoke all on tables from public, anon;
alter default privileges in schema public revoke all on sequences from public, anon;
alter default privileges in schema public revoke all on routines from public, anon, authenticated;

-- 2. Profiles table (private by default, strictly scoped to owning user)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (full_name is null or char_length(full_name) <= 100),
  username text check (username is null or (char_length(username) <= 32 and username ~ '^[a-z0-9_.-]*$')),
  phone text check (phone is null or char_length(phone) <= 24),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 250000),
  banner_url text check (banner_url is null or char_length(banner_url) <= 250000),
  bio text check (bio is null or char_length(bio) <= 600),
  jlpt_level text not null default 'auto',
  jlpt_target text not null default 'N2',
  favorite_media text check (favorite_media is null or char_length(favorite_media) <= 180),
  banner_theme text not null default 'sakura-crimson',
  is_public boolean not null default true,
  target_language text not null default 'Japanese' check (char_length(target_language) <= 40),
  daily_goal_minutes integer not null default 90 check (daily_goal_minutes >= 5 and daily_goal_minutes <= 1440),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists username text,
  add column if not exists phone text,
  add column if not exists bio text,
  add column if not exists jlpt_level text not null default 'auto',
  add column if not exists jlpt_target text not null default 'N2',
  add column if not exists favorite_media text,
  add column if not exists banner_theme text not null default 'sakura-crimson',
  add column if not exists banner_url text,
  add column if not exists is_public boolean not null default true,
  add column if not exists updated_at timestamptz not null default now();

-- Ensure new signups default is_public to true so learners appear on community leaderboard unless opted out
alter table public.profiles
  alter column is_public set default true;

create index if not exists profiles_lower_username_idx
  on public.profiles (lower(username))
  where username is not null and char_length(username) > 0;

create index if not exists profiles_is_public_idx
  on public.profiles (is_public)
  where is_public = true;

-- 3. Immersion Logs table
create table if not exists public.immersion_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  category text not null check (char_length(category) between 1 and 64),
  duration_minutes integer not null check (duration_minutes > 0 and duration_minutes <= 1440),
  cards_mined integer not null default 0 check (cards_mined >= 0 and cards_mined <= 50000),
  notes text check (notes is null or char_length(notes) <= 5000),
  logged_date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists immersion_logs_user_date_idx
  on public.immersion_logs (user_id, logged_date desc, created_at desc);

create index if not exists immersion_logs_created_at_idx
  on public.immersion_logs (created_at desc);

-- 4. User Library State table (reader preferences, word status, bookmarks, custom themes)
create table if not exists public.user_library_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state_json jsonb not null default '{}'::jsonb check (pg_column_size(state_json) <= 5242880),
  updated_at timestamptz not null default now()
);

-- 5. Revoke ALL anonymous access & grant strictly to authenticated role
revoke all on table public.profiles, public.immersion_logs, public.user_library_state from public, anon;
grant select, insert, update, delete on table public.profiles, public.immersion_logs, public.user_library_state to authenticated;

alter table public.profiles enable row level security;
alter table public.immersion_logs enable row level security;
alter table public.user_library_state enable row level security;

-- Drop any legacy or overly permissive policies first
drop policy if exists "Public profiles are viewable by everyone" on public.profiles;
drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Users can delete own profile" on public.profiles;

create policy "Users can view own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "Users can insert own profile"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users can delete own profile"
  on public.profiles for delete to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Users can view own logs" on public.immersion_logs;
drop policy if exists "Users can insert own logs" on public.immersion_logs;
drop policy if exists "Users can update own logs" on public.immersion_logs;
drop policy if exists "Users can delete own logs" on public.immersion_logs;

create policy "Users can view own logs"
  on public.immersion_logs for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own logs"
  on public.immersion_logs for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own logs"
  on public.immersion_logs for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own logs"
  on public.immersion_logs for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can view own library state" on public.user_library_state;
drop policy if exists "Users can insert own library state" on public.user_library_state;
drop policy if exists "Users can update own library state" on public.user_library_state;
drop policy if exists "Users can delete own library state" on public.user_library_state;

create policy "Users can view own library state"
  on public.user_library_state for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert own library state"
  on public.user_library_state for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update own library state"
  on public.user_library_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete own library state"
  on public.user_library_state for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 6. Hardened triggers (immutable search_path, minimal privilege)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon;
grant execute on function public.set_updated_at() to authenticated;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists set_user_library_state_updated_at on public.user_library_state;
create trigger set_user_library_state_updated_at
  before update on public.user_library_state
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_avatar text := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'picture'), '')
  );
  v_phone text := pg_catalog.left(
    coalesce(
      nullif(pg_catalog.btrim(new.phone), ''),
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'phone'), '')
    ),
    24
  );
  v_full_name text := pg_catalog.left(
    coalesce(
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(pg_catalog.split_part(new.email, '@', 1), ''),
      case when v_phone is not null then 'Pelajar ' || pg_catalog.right(v_phone, 4) else null end,
      'Pelajar Immersion'
    ),
    100
  );
  v_raw_username text := coalesce(
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(pg_catalog.split_part(new.email, '@', 1), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), '')
  );
  v_username text := pg_catalog.left(
    coalesce(
      nullif(
        pg_catalog.regexp_replace(
          pg_catalog.lower(coalesce(v_raw_username, '')),
          '[^a-z0-9_.-]',
          '',
          'g'
        ),
        ''
      ),
      'user_' || pg_catalog.substr(new.id::text, 1, 8)
    ),
    24
  );
  v_is_disposable boolean := coalesce(new.email, '') ~* '@(mailinator\.com|yopmail\.com|tempmail\.com|temp-mail\.org|10minutemail\.com|guerrillamail\.com|trashmail\.com|getnada\.com|fakeinbox\.com|example\.com|test\.com|fake\.com)$';
  v_is_public boolean := case
    when (new.raw_user_meta_data ->> 'is_public') = 'false' then false
    when v_is_disposable then false
    else true
  end;
begin
  insert into public.profiles (id, full_name, username, phone, avatar_url, is_public)
  values (
    new.id,
    v_full_name,
    v_username,
    v_phone,
    case
      when v_raw_avatar is not null and pg_catalog.left(v_raw_avatar, 8) = 'https://'
        then pg_catalog.left(v_raw_avatar, 2000)
      else null
    end,
    v_is_public
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 6b. Remove known fake/test dummy profiles and backfill valid authenticated users
delete from public.profiles
where pg_catalog.lower(coalesce(username, '')) in ('dsaas', 'ajak', 'test_check_1', 'am', 'sapaya')
   or pg_catalog.lower(coalesce(full_name, '')) in ('sdasdsa', 'yuhu', 'test user', 'akakka', 'apaya');

insert into public.profiles (
  id,
  full_name,
  username,
  phone,
  avatar_url,
  banner_url,
  bio,
  jlpt_level,
  jlpt_target,
  favorite_media,
  banner_theme,
  is_public,
  target_language,
  daily_goal_minutes,
  created_at
)
select
  u.id,
  pg_catalog.left(
    coalesce(
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(pg_catalog.split_part(u.email, '@', 1), ''),
      case
        when nullif(pg_catalog.btrim(u.phone), '') is not null
          then 'Pelajar ' || pg_catalog.right(pg_catalog.btrim(u.phone), 4)
        else null
      end,
      'Pelajar Immersion'
    ),
    100
  ) as full_name,
  pg_catalog.left(
    coalesce(
      nullif(
        pg_catalog.regexp_replace(
          pg_catalog.lower(coalesce(
            nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'username'), ''),
            nullif(pg_catalog.split_part(u.email, '@', 1), ''),
            nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'full_name'), ''),
            nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'name'), '')
          )),
          '[^a-z0-9_.-]',
          '',
          'g'
        ),
        ''
      ),
      'user_' || pg_catalog.substr(u.id::text, 1, 8)
    ),
    24
  ) as username,
  pg_catalog.left(
    coalesce(
      nullif(pg_catalog.btrim(u.phone), ''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'phone'), '')
    ),
    24
  ) as phone,
  case
    when coalesce(
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
      nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'picture'), '')
    ) ~ '^https://'
      then pg_catalog.left(
        coalesce(
          nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'avatar_url'), ''),
          nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'picture'), '')
        ),
        2000
      )
    else null
  end as avatar_url,
  case
    when (u.raw_user_meta_data ->> 'banner_url') ~ '^https://'
      then pg_catalog.left(u.raw_user_meta_data ->> 'banner_url', 2000)
    else null
  end as banner_url,
  pg_catalog.left(nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'bio'), ''), 600) as bio,
  coalesce(nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'jlpt_level'), ''), 'auto') as jlpt_level,
  case
    when (u.raw_user_meta_data ->> 'jlpt_target') in ('N5', 'N4', 'N3', 'N2', 'N1')
      then u.raw_user_meta_data ->> 'jlpt_target'
    else 'N2'
  end as jlpt_target,
  pg_catalog.left(nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'favorite_media'), ''), 180) as favorite_media,
  coalesce(nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'banner_theme'), ''), 'sakura-crimson') as banner_theme,
  case
    when (u.raw_user_meta_data ->> 'is_public') = 'false' then false
    else true
  end as is_public,
  coalesce(nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'target_language'), ''), 'Japanese') as target_language,
  case
    when (u.raw_user_meta_data ->> 'daily_goal_minutes') ~ '^[0-9]+$'
      then greatest(5, least(1440, (u.raw_user_meta_data ->> 'daily_goal_minutes')::integer))
    else 90
  end as daily_goal_minutes,
  coalesce(u.created_at, pg_catalog.now())
from auth.users u
where coalesce(pg_catalog.lower(pg_catalog.split_part(u.email, '@', 1)), '') not in ('dsaas', 'ajak', 'test_check_1', 'am', 'sapaya', 'sdasdsa', 'yuhu', 'akakka', 'apaya')
  and pg_catalog.lower(coalesce(u.raw_user_meta_data ->> 'full_name', '')) not in ('sdasdsa', 'yuhu', 'test user', 'akakka', 'apaya')
  and coalesce(u.email, '') !~* '@(mailinator\.com|yopmail\.com|tempmail\.com|temp-mail\.org|10minutemail\.com|guerrillamail\.com|trashmail\.com|getnada\.com|fakeinbox\.com|example\.com|test\.com|fake\.com)$'
on conflict (id) do update
set
  full_name = coalesce(nullif(pg_catalog.btrim(public.profiles.full_name), ''), excluded.full_name),
  username = coalesce(nullif(pg_catalog.btrim(public.profiles.username), ''), excluded.username),
  phone = coalesce(nullif(pg_catalog.btrim(public.profiles.phone), ''), excluded.phone),
  avatar_url = coalesce(nullif(pg_catalog.btrim(public.profiles.avatar_url), ''), excluded.avatar_url),
  banner_url = coalesce(nullif(pg_catalog.btrim(public.profiles.banner_url), ''), excluded.banner_url),
  bio = coalesce(nullif(pg_catalog.btrim(public.profiles.bio), ''), excluded.bio),
  favorite_media = coalesce(nullif(pg_catalog.btrim(public.profiles.favorite_media), ''), excluded.favorite_media),
  is_public = case
    when (select raw_user_meta_data ->> 'is_public' from auth.users where id = public.profiles.id) = 'false' then false
    else true
  end;

-- 7. Least-privilege RPCs for real opted-in public profiles, leaderboard, and activity feed (no raw notes or email exposure)
drop function if exists public.get_public_profile_showcase(text);
drop function if exists public.get_community_leaderboard(integer);
drop function if exists public.get_community_activity_feed(integer);

create or replace function public.get_public_profile_showcase(p_handle text)
returns table (
  id uuid,
  full_name text,
  username text,
  avatar_url text,
  banner_url text,
  bio text,
  jlpt_level text,
  jlpt_target text,
  favorite_media text,
  banner_theme text,
  target_language text,
  daily_goal_minutes integer,
  created_at timestamptz,
  total_minutes bigint,
  total_cards bigint,
  total_sessions bigint,
  listening_minutes bigint,
  reading_minutes bigint,
  study_minutes bigint,
  active_dates text[],
  top_media jsonb,
  recent_logs jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_handle text := pg_catalog.btrim(coalesce(p_handle, ''));
begin
  if pg_catalog.char_length(v_handle) = 0 or pg_catalog.char_length(v_handle) > 64 then
    return;
  end if;

  return query
  select
    p.id,
    p.full_name,
    p.username,
    p.avatar_url,
    p.banner_url,
    p.bio,
    p.jlpt_level,
    p.jlpt_target,
    p.favorite_media,
    p.banner_theme,
    p.target_language,
    p.daily_goal_minutes,
    p.created_at,
    coalesce(agg.total_minutes, 0)::bigint as total_minutes,
    coalesce(agg.total_cards, 0)::bigint as total_cards,
    coalesce(agg.total_sessions, 0)::bigint as total_sessions,
    coalesce(agg.listening_minutes, 0)::bigint as listening_minutes,
    coalesce(agg.reading_minutes, 0)::bigint as reading_minutes,
    coalesce(agg.study_minutes, 0)::bigint as study_minutes,
    coalesce(agg.active_dates, '{}'::text[]) as active_dates,
    coalesce(agg.top_media, '[]'::jsonb) as top_media,
    coalesce(agg.recent_logs, '[]'::jsonb) as recent_logs
  from public.profiles p
  left join lateral (
    with grouped as (
      select
        l.title,
        l.category,
        sum(l.duration_minutes)::bigint as total_minutes,
        count(*)::bigint as sessions,
        sum(l.cards_mined)::bigint as total_cards
      from public.immersion_logs l
      where l.user_id = p.id
      group by l.title, l.category
      order by sum(l.duration_minutes) desc
      limit 6
    ),
    recent as (
      select
        l4.id,
        l4.title,
        l4.category,
        l4.duration_minutes,
        l4.cards_mined,
        l4.logged_date::text as logged_date
      from public.immersion_logs l4
      where l4.user_id = p.id
      order by l4.logged_date desc, l4.created_at desc
      limit 8
    )
    select
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_minutes,
      (select coalesce(sum(l2.cards_mined), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_cards,
      (select count(*)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_sessions,
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('anime','video','movie','audio','watching','listening')) as listening_minutes,
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('manga','visual_novel','light_novel','book','reading')) as reading_minutes,
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('study','lainnya')) as study_minutes,
      array(
        select distinct l3.logged_date::text
        from public.immersion_logs l3
        where l3.user_id = p.id
        order by l3.logged_date::text desc
        limit 400
      ) as active_dates,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'title', g.title,
              'category', g.category,
              'totalMinutes', g.total_minutes,
              'sessions', g.sessions,
              'totalCards', g.total_cards
            )
          )
          from grouped g
        ),
        '[]'::jsonb
      ) as top_media,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', r.id,
              'title', r.title,
              'category', r.category,
              'duration_minutes', r.duration_minutes,
              'cards_mined', r.cards_mined,
              'logged_date', r.logged_date,
              'notes', null
            )
          )
          from recent r
        ),
        '[]'::jsonb
      ) as recent_logs
  ) agg on true
  where p.is_public = true
    and (
      p.id::text = v_handle
      or (p.username is not null and pg_catalog.lower(p.username) = pg_catalog.lower(v_handle))
      or (p.full_name is not null and pg_catalog.lower(p.full_name) = pg_catalog.lower(v_handle))
    )
  limit 1;
end;
$$;

create or replace function public.get_community_leaderboard(p_limit integer default 50)
returns table (
  id uuid,
  full_name text,
  username text,
  avatar_url text,
  banner_url text,
  bio text,
  jlpt_level text,
  jlpt_target text,
  favorite_media text,
  banner_theme text,
  target_language text,
  daily_goal_minutes integer,
  created_at timestamptz,
  total_minutes bigint,
  total_cards bigint,
  total_sessions bigint,
  listening_minutes bigint,
  reading_minutes bigint,
  study_minutes bigint,
  active_dates text[],
  top_media jsonb,
  recent_logs jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 50)));
begin
  return query
  select
    p.id,
    p.full_name,
    p.username,
    p.avatar_url,
    p.banner_url,
    p.bio,
    p.jlpt_level,
    p.jlpt_target,
    p.favorite_media,
    p.banner_theme,
    p.target_language,
    p.daily_goal_minutes,
    p.created_at,
    coalesce(agg.total_minutes, 0)::bigint as total_minutes,
    coalesce(agg.total_cards, 0)::bigint as total_cards,
    coalesce(agg.total_sessions, 0)::bigint as total_sessions,
    coalesce(agg.listening_minutes, 0)::bigint as listening_minutes,
    coalesce(agg.reading_minutes, 0)::bigint as reading_minutes,
    coalesce(agg.study_minutes, 0)::bigint as study_minutes,
    coalesce(agg.active_dates, '{}'::text[]) as active_dates,
    coalesce(agg.top_media, '[]'::jsonb) as top_media,
    coalesce(agg.recent_logs, '[]'::jsonb) as recent_logs
  from public.profiles p
  left join lateral (
    with grouped as (
      select
        l.title,
        l.category,
        sum(l.duration_minutes)::bigint as total_minutes,
        count(*)::bigint as sessions,
        sum(l.cards_mined)::bigint as total_cards
      from public.immersion_logs l
      where l.user_id = p.id
      group by l.title, l.category
      order by sum(l.duration_minutes) desc
      limit 6
    ),
    recent as (
      select
        l4.id,
        l4.title,
        l4.category,
        l4.duration_minutes,
        l4.cards_mined,
        l4.logged_date::text as logged_date
      from public.immersion_logs l4
      where l4.user_id = p.id
      order by l4.logged_date desc, l4.created_at desc
      limit 8
    )
    select
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_minutes,
      (select coalesce(sum(l2.cards_mined), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_cards,
      (select count(*)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_sessions,
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('anime','video','movie','audio','watching','listening')) as listening_minutes,
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('manga','visual_novel','light_novel','book','reading')) as reading_minutes,
      (select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('study','lainnya')) as study_minutes,
      array(
        select distinct l3.logged_date::text
        from public.immersion_logs l3
        where l3.user_id = p.id
        order by l3.logged_date::text desc
        limit 400
      ) as active_dates,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'title', g.title,
              'category', g.category,
              'totalMinutes', g.total_minutes,
              'sessions', g.sessions,
              'totalCards', g.total_cards
            )
          )
          from grouped g
        ),
        '[]'::jsonb
      ) as top_media,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', r.id,
              'title', r.title,
              'category', r.category,
              'duration_minutes', r.duration_minutes,
              'cards_mined', r.cards_mined,
              'logged_date', r.logged_date,
              'notes', null
            )
          )
          from recent r
        ),
        '[]'::jsonb
      ) as recent_logs
  ) agg on true
  where coalesce(p.is_public, true) = true
  order by coalesce(agg.total_minutes, 0) desc, coalesce(agg.total_sessions, 0) desc, p.created_at asc
  limit v_limit;
end;
$$;

drop function if exists public.get_community_activity_feed(integer);

create or replace function public.get_community_activity_feed(p_limit integer default 12)
returns table (
  id uuid,
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  title text,
  category text,
  duration_minutes integer,
  cards_mined integer,
  logged_date text,
  created_at timestamptz,
  source_url text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 12)));
begin
  return query
  select
    l.id,
    l.user_id,
    p.full_name,
    p.username,
    p.avatar_url,
    l.title,
    l.category,
    l.duration_minutes,
    l.cards_mined,
    l.logged_date::text as logged_date,
    l.created_at,
    coalesce(
      substring(l.notes from '(\[thumb:https?://[^\]]+\])'),
      substring(l.notes from '(https?://(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com)/[^\s\])"'']+)'),
      substring(l.notes from '(\[site:[a-z0-9._-]+\])')
    ) as source_url
  from public.immersion_logs l
  join public.profiles p on p.id = l.user_id
  where coalesce(p.is_public, true) = true
  order by l.created_at desc
  limit v_limit;
end;
$$;

revoke all on function public.get_public_profile_showcase(text) from public;
grant execute on function public.get_public_profile_showcase(text) to anon, authenticated;

revoke all on function public.get_community_leaderboard(integer) from public;
grant execute on function public.get_community_leaderboard(integer) to anon, authenticated;

revoke all on function public.get_community_activity_feed(integer) from public;
grant execute on function public.get_community_activity_feed(integer) to anon, authenticated;
