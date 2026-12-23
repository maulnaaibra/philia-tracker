-- Shared cache for YouTube transcripts (including per-word timestamps & Sub Indo).
-- Accessed strictly via the `youtube-proxy` Edge Function (service role).
create table if not exists public.youtube_transcript_cache (
  video_id text not null,
  language_code text not null,
  title text not null default '',
  author text not null default '',
  duration_sec integer not null default 0,
  is_auto boolean not null default false,
  cues jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (video_id, language_code)
);

alter table public.youtube_transcript_cache enable row level security;
revoke all on table public.youtube_transcript_cache from anon, authenticated;
grant select, insert, update, delete on table public.youtube_transcript_cache to service_role;
