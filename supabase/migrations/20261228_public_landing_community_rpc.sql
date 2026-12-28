-- Public Landing Page Community RPCs (least-privilege SECURITY DEFINER for anon & authenticated)
-- Base tables (public.profiles, public.immersion_logs) remain locked from anon so email, phone,
-- and raw private notes are never directly exposed.

GRANT USAGE ON SCHEMA public TO anon, authenticated;

REVOKE ALL ON TABLE public.profiles, public.immersion_logs FROM PUBLIC, anon;

ALTER TABLE public.profiles
  ALTER COLUMN is_public SET DEFAULT TRUE;

UPDATE public.profiles
SET is_public = TRUE
WHERE is_public IS NULL;

CREATE OR REPLACE FUNCTION public.get_community_leaderboard(p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid,
  full_name text,
  username text,
  avatar_url text,
  banner_url text,
  bio text,
  jlpt_level text,
  jlpt_target text,
  favorite_media text,
  banner_theme text,
  target_language text,
  daily_goal_minutes integer,
  created_at timestamptz,
  total_minutes bigint,
  total_cards bigint,
  total_sessions bigint,
  listening_minutes bigint,
  reading_minutes bigint,
  study_minutes bigint,
  active_dates text[],
  top_media jsonb,
  recent_logs jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 50)));
BEGIN
  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    p.username,
    p.avatar_url,
    p.banner_url,
    p.bio,
    p.jlpt_level,
    p.jlpt_target,
    p.favorite_media,
    p.banner_theme,
    p.target_language,
    p.daily_goal_minutes,
    p.created_at,
    coalesce(agg.total_minutes, 0)::bigint AS total_minutes,
    coalesce(agg.total_cards, 0)::bigint AS total_cards,
    coalesce(agg.total_sessions, 0)::bigint AS total_sessions,
    coalesce(agg.listening_minutes, 0)::bigint AS listening_minutes,
    coalesce(agg.reading_minutes, 0)::bigint AS reading_minutes,
    coalesce(agg.study_minutes, 0)::bigint AS study_minutes,
    coalesce(agg.active_dates, '{}'::text[]) AS active_dates,
    coalesce(agg.top_media, '[]'::jsonb) AS top_media,
    coalesce(agg.recent_logs, '[]'::jsonb) AS recent_logs
  FROM public.profiles p
  LEFT JOIN LATERAL (
    WITH grouped AS (
      SELECT
        l.title,
        l.category,
        sum(l.duration_minutes)::bigint AS total_minutes,
        count(*)::bigint AS sessions,
        sum(l.cards_mined)::bigint AS total_cards
      FROM public.immersion_logs l
      WHERE l.user_id = p.id
      GROUP BY l.title, l.category
      ORDER BY sum(l.duration_minutes) DESC
      LIMIT 6
    ),
    recent AS (
      SELECT
        l4.id,
        l4.title,
        l4.category,
        l4.duration_minutes,
        l4.cards_mined,
        l4.logged_date::text AS logged_date
      FROM public.immersion_logs l4
      WHERE l4.user_id = p.id
      ORDER BY l4.logged_date DESC, l4.created_at DESC
      LIMIT 8
    )
    SELECT
      (SELECT coalesce(sum(l2.duration_minutes), 0)::bigint FROM public.immersion_logs l2 WHERE l2.user_id = p.id) AS total_minutes,
      (SELECT coalesce(sum(l2.cards_mined), 0)::bigint FROM public.immersion_logs l2 WHERE l2.user_id = p.id) AS total_cards,
      (SELECT count(*)::bigint FROM public.immersion_logs l2 WHERE l2.user_id = p.id) AS total_sessions,
      (SELECT coalesce(sum(l2.duration_minutes), 0)::bigint FROM public.immersion_logs l2 WHERE l2.user_id = p.id AND l2.category IN ('anime','video','movie','audio','watching','listening')) AS listening_minutes,
      (SELECT coalesce(sum(l2.duration_minutes), 0)::bigint FROM public.immersion_logs l2 WHERE l2.user_id = p.id AND l2.category IN ('manga','visual_novel','light_novel','book','reading')) AS reading_minutes,
      (SELECT coalesce(sum(l2.duration_minutes), 0)::bigint FROM public.immersion_logs l2 WHERE l2.user_id = p.id AND l2.category IN ('study','lainnya')) AS study_minutes,
      ARRAY(
        SELECT DISTINCT l3.logged_date::text
        FROM public.immersion_logs l3
        WHERE l3.user_id = p.id
        ORDER BY l3.logged_date::text DESC
        LIMIT 400
      ) AS active_dates,
      coalesce(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'title', g.title,
              'category', g.category,
              'totalMinutes', g.total_minutes,
              'sessions', g.sessions,
              'totalCards', g.total_cards
            )
          )
          FROM grouped g
        ),
        '[]'::jsonb
      ) AS top_media,
      coalesce(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', r.id,
              'title', r.title,
              'category', r.category,
              'duration_minutes', r.duration_minutes,
              'cards_mined', r.cards_mined,
              'logged_date', r.logged_date,
              'notes', NULL
            )
          )
          FROM recent r
        ),
        '[]'::jsonb
      ) AS recent_logs
  ) agg ON TRUE
  WHERE coalesce(p.is_public, TRUE) = TRUE
  ORDER BY coalesce(agg.total_minutes, 0) DESC, coalesce(agg.total_sessions, 0) DESC, p.created_at ASC
  LIMIT v_limit;
END;
$$;

DROP FUNCTION IF EXISTS public.get_community_activity_feed(integer);

CREATE OR REPLACE FUNCTION public.get_community_activity_feed(p_limit integer DEFAULT 12)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  title text,
  category text,
  duration_minutes integer,
  cards_mined integer,
  logged_date text,
  created_at timestamptz,
  source_url text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 12)));
BEGIN
  RETURN QUERY
  SELECT
    l.id,
    l.user_id,
    p.full_name,
    p.username,
    p.avatar_url,
    l.title,
    l.category,
    l.duration_minutes,
    l.cards_mined,
    l.logged_date::text AS logged_date,
    l.created_at,
    coalesce(
      substring(l.notes FROM '(\[thumb:https?://[^\]]+\])'),
      substring(l.notes FROM '(https?://(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com)/[^\s\])"'']+)'),
      substring(l.notes FROM '(\[site:[a-z0-9._-]+\])')
    ) AS source_url
  FROM public.immersion_logs l
  JOIN public.profiles p ON p.id = l.user_id
  WHERE coalesce(p.is_public, TRUE) = TRUE
  ORDER BY l.created_at DESC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.get_community_leaderboard(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_community_leaderboard(integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_community_activity_feed(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_community_activity_feed(integer) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.get_public_profile_showcase(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile_showcase(text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
