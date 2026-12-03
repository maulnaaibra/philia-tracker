-- ============================================================
-- Izinkan pemilik mengedit teks balasan (dan jejak).
-- Additive & aman dijalankan berulang.
-- ============================================================

-- feed_posts sudah punya grant update + policy "Users update own feed posts".
-- Di migration ini kita lengkapi untuk balasan.

grant update (body) on table public.feed_post_replies to authenticated;

drop policy if exists "Users update own feed replies" on public.feed_post_replies;

create policy "Users update own feed replies"
  on public.feed_post_replies for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
