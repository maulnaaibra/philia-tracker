-- ============================================================
-- Kutip balasan (reply-to) di thread feed. Additive.
-- ============================================================

alter table public.feed_post_replies
  add column if not exists reply_to_id uuid
  references public.feed_post_replies (id) on delete set null;

create index if not exists feed_post_replies_reply_to_idx
  on public.feed_post_replies (reply_to_id);

-- RPC balasan: sertakan reply_to_id.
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
  media_path text,
  reply_to_id uuid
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
    r.media_path,
    r.reply_to_id
  from public.feed_post_replies r
  left join public.profiles pr on pr.id = r.user_id
  where r.post_id = p_post_id
  order by r.created_at asc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

grant execute on function public.get_feed_post_replies(uuid, integer) to authenticated;
