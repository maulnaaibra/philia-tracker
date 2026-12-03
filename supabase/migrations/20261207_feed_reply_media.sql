-- ============================================================
-- Media pada balasan (gambar/GIF/video/audio).
-- Additive: tidak menghapus data balasan yang sudah ada.
-- ============================================================

alter table public.feed_post_replies
  add column if not exists media_url text,
  add column if not exists media_path text,
  add column if not exists media_type text;

-- Pastikan hanya tipe yang dikenal (aman dijalankan berulang).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'feed_post_replies_media_type_check'
  ) then
    alter table public.feed_post_replies
      add constraint feed_post_replies_media_type_check
      check (media_type is null or media_type in ('image', 'video', 'audio'));
  end if;
end $$;

-- Body boleh kosong kalau ada lampiran media.
alter table public.feed_post_replies
  drop constraint if exists feed_post_replies_body_check;

alter table public.feed_post_replies
  add constraint feed_post_replies_body_check
  check (
    (char_length(body) between 1 and 1000)
    or (char_length(coalesce(body, '')) = 0 and media_url is not null)
  );

-- RPC balasan: sertakan media. Function ini hanya dipakai client kita.
drop function if exists public.get_feed_post_replies(uuid, integer);

create function public.get_feed_post_replies(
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
  avatar_frame text,
  media_url text,
  media_type text,
  media_path text
)
language sql
security definer
set search_path = public
as $$
  select
    r.id,
    r.post_id,
    r.user_id,
    coalesce(r.body, ''),
    r.created_at,
    pr.full_name,
    pr.username,
    pr.avatar_url,
    pr.avatar_frame,
    r.media_url,
    r.media_type,
    r.media_path
  from public.feed_post_replies r
  left join public.profiles pr on pr.id = r.user_id
  where r.post_id = p_post_id
  order by r.created_at asc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

grant execute on function public.get_feed_post_replies(uuid, integer) to authenticated;
