-- Security Step 2: Harden RPC grants, search_chat_profiles wildcard escaping,
-- RLS role scoping (TO authenticated + WITH CHECK on UPDATE), and Storage bucket limits.

-- 1. Restrict strictly authenticated-only SECURITY DEFINER RPCs from PUBLIC/anon.
--    Intentionally kept callable by anon:
--      - get_community_leaderboard(integer)      (LandingPage public showcase)
--      - get_community_activity_feed(integer)    (LandingPage public showcase)
--      - get_public_profile_showcase(text)       (PublicProfilePage /u/:handle)
--      - get_avatar_frames(uuid[])               (PublicProfilePage /u/:handle)
--      - get_public_leaderboard(text,int,text)   (external widget/bot via p_key)
--      - tracker_ingest(text,jsonb)              (desktop companion token auth)
REVOKE EXECUTE ON FUNCTION public.tracker_pair(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tracker_pair(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.is_blocked(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blocked(uuid, uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_anki_leaderboard(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_anki_leaderboard(integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_reading_leaderboard(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_reading_leaderboard(integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_feed_posts(integer, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_feed_posts(integer, timestamp with time zone) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_user_feed_posts(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_feed_posts(uuid, integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_feed_post_replies(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_feed_post_replies(uuid, integer) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_feed_reply_counts(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_feed_reply_counts(uuid[]) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_log_comments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_log_comments(uuid) TO authenticated;

-- 2. Harden search_chat_profiles: min 2 non-space chars and escape ILIKE wildcards.
CREATE OR REPLACE FUNCTION public.search_chat_profiles(p_query text)
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with q as (
    select
      btrim(coalesce(p_query, '')) as raw,
      replace(
        replace(
          replace(btrim(coalesce(p_query, '')), '\', '\\'),
          '%', '\%'
        ),
        '_', '\_'
      ) as escaped
  )
  select p.id, p.full_name, p.username, p.avatar_url
  from public.profiles p
  cross join q
  where char_length(q.raw) >= 2
    and (
      p.username ilike '%' || q.escaped || '%' escape '\'
      or p.full_name ilike '%' || q.escaped || '%' escape '\'
    )
  order by p.username
  limit 10;
$function$;

REVOKE EXECUTE ON FUNCTION public.search_chat_profiles(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_chat_profiles(text) TO authenticated;

-- 3. Scope RLS policies explicitly to TO authenticated (replacing {public})
--    and add WITH CHECK on UPDATE policies.

-- log_exp_claims
DROP POLICY IF EXISTS "read own exp claims" ON public.log_exp_claims;
CREATE POLICY "read own exp claims" ON public.log_exp_claims
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "insert own exp claims" ON public.log_exp_claims;
CREATE POLICY "insert own exp claims" ON public.log_exp_claims
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "delete own exp claims" ON public.log_exp_claims;
CREATE POLICY "delete own exp claims" ON public.log_exp_claims
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- messages
DROP POLICY IF EXISTS "read own messages" ON public.messages;
CREATE POLICY "read own messages" ON public.messages
  FOR SELECT TO authenticated
  USING (((select auth.uid()) = sender_id) OR ((select auth.uid()) = recipient_id));

DROP POLICY IF EXISTS "send own messages" ON public.messages;
CREATE POLICY "send own messages" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (((select auth.uid()) = sender_id) AND (NOT public.is_blocked(sender_id, recipient_id)));

DROP POLICY IF EXISTS "mark read" ON public.messages;
CREATE POLICY "mark read" ON public.messages
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = recipient_id)
  WITH CHECK ((select auth.uid()) = recipient_id);

DROP POLICY IF EXISTS "delete own messages" ON public.messages;
CREATE POLICY "delete own messages" ON public.messages
  FOR DELETE TO authenticated
  USING (((select auth.uid()) = sender_id) OR ((select auth.uid()) = recipient_id));

-- tracker_devices
DROP POLICY IF EXISTS "tracker_devices_select_own" ON public.tracker_devices;
CREATE POLICY "tracker_devices_select_own" ON public.tracker_devices
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "tracker_devices_delete_own" ON public.tracker_devices;
CREATE POLICY "tracker_devices_delete_own" ON public.tracker_devices
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- tracker_sessions
DROP POLICY IF EXISTS "tracker_sessions_select_own" ON public.tracker_sessions;
CREATE POLICY "tracker_sessions_select_own" ON public.tracker_sessions
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "tracker_sessions_update_own" ON public.tracker_sessions;
CREATE POLICY "tracker_sessions_update_own" ON public.tracker_sessions
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- user_blocks
DROP POLICY IF EXISTS "own blocks select" ON public.user_blocks;
CREATE POLICY "own blocks select" ON public.user_blocks
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = blocker_id);

DROP POLICY IF EXISTS "own blocks insert" ON public.user_blocks;
CREATE POLICY "own blocks insert" ON public.user_blocks
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = blocker_id);

DROP POLICY IF EXISTS "own blocks delete" ON public.user_blocks;
CREATE POLICY "own blocks delete" ON public.user_blocks
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = blocker_id);

-- user_tags
DROP POLICY IF EXISTS "user_tags_select_own" ON public.user_tags;
CREATE POLICY "user_tags_select_own" ON public.user_tags
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_tags_insert_own" ON public.user_tags;
CREATE POLICY "user_tags_insert_own" ON public.user_tags
  FOR INSERT TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_tags_update_own" ON public.user_tags;
CREATE POLICY "user_tags_update_own" ON public.user_tags
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "user_tags_delete_own" ON public.user_tags;
CREATE POLICY "user_tags_delete_own" ON public.user_tags
  FOR DELETE TO authenticated
  USING ((select auth.uid()) = user_id);

-- storage.objects: add WITH CHECK on Novel library update own
DROP POLICY IF EXISTS "Novel library update own" ON storage.objects;
CREATE POLICY "Novel library update own" ON storage.objects
  FOR UPDATE TO authenticated
  USING ((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = ((select auth.uid()))::text))
  WITH CHECK ((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = ((select auth.uid()))::text));

-- 4. Enforce file_size_limit and allowed_mime_types on all 4 storage buckets
--    (matched against live storage.objects and frontend file accept= attributes).
UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm']
WHERE id = 'avatars';

UPDATE storage.buckets
SET file_size_limit = 20971520,
    allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm']
WHERE id = 'chat-media';

UPDATE storage.buckets
SET file_size_limit = 26214400,
    allowed_mime_types = ARRAY['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm','audio/mpeg','audio/ogg','audio/wav','audio/mp4','audio/webm']
WHERE id = 'feed-media';

UPDATE storage.buckets
SET file_size_limit = 52428800,
    allowed_mime_types = ARRAY['application/json','application/epub+zip','application/zip','text/plain','application/octet-stream']
WHERE id = 'novel-library';
