-- ============================================================
-- Jejak (media feed) - post foto/video proses immersion
-- ============================================================

create table if not exists public.feed_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 2000),
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  media_path text,
  -- konteks sesi (opsional)
  log_id uuid references public.immersion_logs (id) on delete set null,
  context_title text check (context_title is null or char_length(context_title) <= 300),
  context_category text check (context_category is null or char_length(context_category) <= 64),
  context_minutes integer check (context_minutes is null or context_minutes between 0 and 1440),
  created_at timestamptz not null default now()
);

create index if not exists feed_posts_created_idx
  on public.feed_posts (created_at desc);

create index if not exists feed_posts_user_idx
  on public.feed_posts (user_id, created_at desc);

create table if not exists public.feed_post_likes (
  post_id uuid not null references public.feed_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.feed_posts enable row level security;
alter table public.feed_post_likes enable row level security;

revoke all on table public.feed_posts, public.feed_post_likes from public, anon;
grant select, insert, update, delete on table public.feed_posts, public.feed_post_likes to authenticated;

drop policy if exists "Feed posts viewable by signed in" on public.feed_posts;
drop policy if exists "Users insert own feed posts" on public.feed_posts;
drop policy if exists "Users delete own feed posts" on public.feed_posts;
drop policy if exists "Users update own feed posts" on public.feed_posts;

create policy "Feed posts viewable by signed in"
  on public.feed_posts for select to authenticated using (true);

create policy "Users insert own feed posts"
  on public.feed_posts for insert to authenticated with check (auth.uid() = user_id);

create policy "Users update own feed posts"
  on public.feed_posts for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users delete own feed posts"
  on public.feed_posts for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Feed likes viewable by signed in" on public.feed_post_likes;
drop policy if exists "Users insert own feed likes" on public.feed_post_likes;
drop policy if exists "Users delete own feed likes" on public.feed_post_likes;

create policy "Feed likes viewable by signed in"
  on public.feed_post_likes for select to authenticated using (true);

create policy "Users insert own feed likes"
  on public.feed_post_likes for insert to authenticated with check (auth.uid() = user_id);

create policy "Users delete own feed likes"
  on public.feed_post_likes for delete to authenticated using (auth.uid() = user_id);

-- RPC: feed global (dipakai tab Feed)
create or replace function public.get_feed_posts(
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
  liked_by_me boolean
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
    )
  from public.feed_posts p
  left join public.profiles pr on pr.id = p.user_id
  where p_before is null or p.created_at < p_before
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;

-- RPC: jejak milik satu user (dipakai profil / profil publik)
create or replace function public.get_user_feed_posts(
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
  liked_by_me boolean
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
    )
  from public.feed_posts p
  left join public.profiles pr on pr.id = p.user_id
  where p.user_id = p_user_id
  order by p.created_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60);
$$;

grant execute on function public.get_feed_posts(integer, timestamptz) to authenticated, anon;
grant execute on function public.get_user_feed_posts(uuid, integer) to authenticated, anon;

-- Storage bucket untuk media jejak
insert into storage.buckets (id, name, public)
values ('feed-media', 'feed-media', true)
on conflict (id) do update set public = true;

drop policy if exists "Feed media public read" on storage.objects;
create policy "Feed media public read"
  on storage.objects for select using (bucket_id = 'feed-media');

drop policy if exists "Feed media upload own folder" on storage.objects;
create policy "Feed media upload own folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'feed-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Feed media delete own folder" on storage.objects;
create policy "Feed media delete own folder"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'feed-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
