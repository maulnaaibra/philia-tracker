-- Reaksi emoji untuk jejak (feed posts)

create table if not exists public.feed_post_reactions (
  post_id uuid not null references public.feed_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);

create index if not exists feed_post_reactions_post_idx
  on public.feed_post_reactions (post_id);

alter table public.feed_post_reactions enable row level security;

revoke all on table public.feed_post_reactions from public, anon;
grant select, insert, delete on table public.feed_post_reactions to authenticated;

drop policy if exists "Feed reactions viewable by signed in" on public.feed_post_reactions;
drop policy if exists "Users insert own feed reactions" on public.feed_post_reactions;
drop policy if exists "Users delete own feed reactions" on public.feed_post_reactions;

create policy "Feed reactions viewable by signed in"
  on public.feed_post_reactions for select to authenticated using (true);

create policy "Users insert own feed reactions"
  on public.feed_post_reactions for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users delete own feed reactions"
  on public.feed_post_reactions for delete to authenticated
  using (auth.uid() = user_id);
