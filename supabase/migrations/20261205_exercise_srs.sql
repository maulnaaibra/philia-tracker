-- SRS state untuk tab Latihan (Exercise), gaya Anki.

create table if not exists public.exercise_reviews (
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id text not null,
  deck text not null default 'mojigoi',
  due timestamptz not null default now(),
  interval_days real not null default 0,
  ease real not null default 2.5,
  reps integer not null default 0,
  lapses integer not null default 0,
  last_rating integer,
  updated_at timestamptz not null default now(),
  primary key (user_id, card_id)
);

create index if not exists exercise_reviews_due_idx
  on public.exercise_reviews (user_id, due);

alter table public.exercise_reviews enable row level security;

revoke all on table public.exercise_reviews from public, anon;
grant select, insert, update, delete on table public.exercise_reviews to authenticated;

drop policy if exists "Users view own exercise reviews" on public.exercise_reviews;
drop policy if exists "Users insert own exercise reviews" on public.exercise_reviews;
drop policy if exists "Users update own exercise reviews" on public.exercise_reviews;
drop policy if exists "Users delete own exercise reviews" on public.exercise_reviews;

create policy "Users view own exercise reviews"
  on public.exercise_reviews for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own exercise reviews"
  on public.exercise_reviews for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own exercise reviews"
  on public.exercise_reviews for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "Users delete own exercise reviews"
  on public.exercise_reviews for delete to authenticated
  using (auth.uid() = user_id);
