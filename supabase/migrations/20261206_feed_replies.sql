-- ============================================================
-- Balasan (replies) untuk jejak feed + hitungan balasan
-- ============================================================

create table if not exists public.feed_post_replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.feed_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists feed_post_replies_post_idx
  on public.feed_post_replies (post_id, created_at);

alter table public.feed_post_replies enable row level security;

revoke all on table public.feed_post_replies from public, anon;
grant select, insert, delete on table public.feed_post_replies to authenticated;

drop policy if exists "Feed replies viewable by signed in" on public.feed_post_replies;
drop policy if exists "Users insert own feed replies" on public.feed_post_replies;
drop policy if exists "Users delete own feed replies" on public.feed_post_replies;

create policy "Feed replies viewable by signed in"
  on public.feed_post_replies for select to authenticated using (true);

create policy "Users insert own feed replies"
  on public.feed_post_replies for insert to authenticated
  with check (auth.uid() = user_id);

-- Pemilik balasan atau pemilik jejak boleh menghapus.
create policy "Users delete own feed replies"
  on public.feed_post_replies for delete to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.feed_posts p
      where p.id = post_id and p.user_id = auth.uid()
    )
  );

-- RPC: daftar balasan satu jejak
create or replace function public.get_feed_post_replies(
  p_post_id uuid,
  p_limit integer default 200
)
returns table (
  id uuid,
  post_id uuid,
  user_id uuid,
  body text,
  created_at timestamptz,
  full_name text,
  username text,
  avatar_url text,
  avatar_frame text
)
language sql
security definer
set search_path = public
as $$
  select
    r.id,
    r.post_id,
    r.user_id,
    r.body,
    r.created_at,
    pr.full_name,
    pr.username,
    pr.avatar_url,
    pr.avatar_frame
  from public.feed_post_replies r
  left join public.profiles pr on pr.id = r.user_id
  where r.post_id = p_post_id
  order by r.created_at asc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

grant execute on function public.get_feed_post_replies(uuid, integer) to authenticated;

-- Perbarui RPC feed agar ikut mengirim jumlah balasan.
-- Kolom return berubah, jadi function lama harus di-drop dulu.
drop function if exists public.get_feed_posts(integer, timestamptz);
drop function if exists public.get_user_feed_posts(uuid, integer);

create function public.get_feed_posts(
  p_limit integer default 30,
  p_before timestamptz default null
)
returns table (
  id uuid,
  user_id uuid,
  body text,
  media_url text,
  media_type text,
  context_title text,
  context_category text,
  context_minutes integer,
  created_at timestamptz,
  full_name text,
  username text,
  avatar_url text,
  avatar_frame text,
  like_count integer,
  liked_by_me boolean,
  reply_count integer
)
language sql
security definer
set search_path = public
as $$
  select
    p.id,
    p.user_id,
    p.body,
    p.media_url,
    p.media_type,
    p.context_title,
    p.context_category,
    p.context_minutes,
    p.created_at,
    pr.full_name,
    pr.username,
    pr.avatar_url,
    pr.avatar_frame,
    (select count(*)::int from public.feed_post_likes l where l.post_id = p.id),
    exists (
      select 1 from public.feed_post_likes l2
      where l2.post_id = p.id and l2.user_id = auth.uid()
    ),
    (select count(*)::int from public.feed_post_replies r where r.post_id = p.id)
  from public.feed_posts p
  left join public.profiles pr on pr.id = p.user_id
  where p_before is null or p.created_at < p_before
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;

create function public.get_user_feed_posts(
  p_user_id uuid,
  p_limit integer default 30
)
returns table (
  id uuid,
  user_id uuid,
  body text,
  media_url text,
  media_type text,
  context_title text,
  context_category text,
  context_minutes integer,
  created_at timestamptz,
  full_name text,
  username text,
  avatar_url text,
  avatar_frame text,
  like_count integer,
  liked_by_me boolean,
  reply_count integer
)
language sql
security definer
set search_path = public
as $$
  select
    p.id,
    p.user_id,
    p.body,
    p.media_url,
    p.media_type,
    p.context_title,
    p.context_category,
    p.context_minutes,
    p.created_at,
    pr.full_name,
    pr.username,
    pr.avatar_url,
    pr.avatar_frame,
    (select count(*)::int from public.feed_post_likes l where l.post_id = p.id),
    exists (
      select 1 from public.feed_post_likes l2
      where l2.post_id = p.id and l2.user_id = auth.uid()
    ),
    (select count(*)::int from public.feed_post_replies r where r.post_id = p.id)
  from public.feed_posts p
  left join public.profiles pr on pr.id = p.user_id
  where p.user_id = p_user_id
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;

grant execute on function public.get_feed_posts(integer, timestamptz) to authenticated, anon;
grant execute on function public.get_user_feed_posts(uuid, integer) to authenticated, anon;
