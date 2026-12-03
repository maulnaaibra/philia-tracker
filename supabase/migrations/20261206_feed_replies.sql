-- ============================================================
-- Balasan (replies) untuk jejak feed.
-- Sifat: ADDITIVE saja (tidak mengubah function lama), jadi aman
-- dijalankan berulang kali di project yang sudah berisi data.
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

-- RPC: daftar balasan satu jejak.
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

-- RPC: hitung jumlah balasan untuk banyak jejak sekaligus.
create or replace function public.get_feed_reply_counts(p_post_ids uuid[])
returns table (post_id uuid, reply_count integer)
language sql
security definer
set search_path = public
as $$
  select r.post_id, count(*)::int as reply_count
  from public.feed_post_replies r
  where r.post_id = any(coalesce(p_post_ids, '{}'::uuid[]))
  group by r.post_id;
$$;

grant execute on function public.get_feed_reply_counts(uuid[]) to authenticated, anon;
