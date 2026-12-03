-- ============================================================
-- Ambil bingkai avatar (avatar frame) untuk banyak user sekaligus.
-- Dipakai supaya border avatar tampil konsisten di seluruh web.
-- Additive & aman dijalankan berulang.
-- ============================================================

create or replace function public.get_avatar_frames(p_ids uuid[])
returns table (id uuid, avatar_frame text)
language sql
security definer
set search_path = public
as $$
  select p.id, p.avatar_frame
  from public.profiles p
  where p.id = any(coalesce(p_ids, '{}'::uuid[]));
$$;

grant execute on function public.get_avatar_frames(uuid[]) to authenticated, anon;
