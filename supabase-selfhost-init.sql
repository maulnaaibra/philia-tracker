-- =============================================================================
-- Philia Tracker — Complete Idempotent Self-Hosted Supabase Initialization SQL
-- Generated from production schema metadata for Self-Hosted Postgres 17
-- Safe to run multiple times (0 errors on re-run).
-- =============================================================================

-- 0. Required extensions & schema privileges
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA extensions TO anon, authenticated, service_role;

-- 1. Base tables (public schema)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid NOT NULL,
  full_name text,
  avatar_url text,
  target_language text DEFAULT 'Japanese'::text NOT NULL,
  daily_goal_minutes integer DEFAULT 90 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  username text,
  bio text,
  jlpt_level text DEFAULT 'auto'::text NOT NULL,
  jlpt_target text DEFAULT 'N2'::text NOT NULL,
  favorite_media text,
  banner_theme text DEFAULT 'sakura-crimson'::text NOT NULL,
  banner_url text,
  is_public boolean DEFAULT true NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  phone text,
  avatar_frame text,
  CONSTRAINT profiles_pkey PRIMARY KEY (id)
);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS id uuid;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS target_language text DEFAULT 'Japanese'::text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS daily_goal_minutes integer DEFAULT 90;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS jlpt_level text DEFAULT 'auto'::text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS jlpt_target text DEFAULT 'N2'::text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS favorite_media text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS banner_theme text DEFAULT 'sakura-crimson'::text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS banner_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_public boolean DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_frame text;

CREATE TABLE IF NOT EXISTS public.immersion_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  duration_minutes integer NOT NULL,
  cards_mined integer DEFAULT 0 NOT NULL,
  notes text,
  logged_date date DEFAULT CURRENT_DATE NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  characters_read integer DEFAULT 0,
  tags text[] DEFAULT '{}'::text[] NOT NULL,
  CONSTRAINT immersion_logs_pkey PRIMARY KEY (id)
);
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS duration_minutes integer;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS cards_mined integer DEFAULT 0;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS logged_date date DEFAULT CURRENT_DATE;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS characters_read integer DEFAULT 0;
ALTER TABLE public.immersion_logs ADD COLUMN IF NOT EXISTS tags text[] DEFAULT '{}'::text[];

CREATE TABLE IF NOT EXISTS public.user_library_state (
  user_id uuid NOT NULL,
  state_json jsonb DEFAULT '{}'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  watchlist jsonb DEFAULT '[]'::jsonb,
  watched_episodes jsonb DEFAULT '{}'::jsonb,
  yatsu_links jsonb DEFAULT '{}'::jsonb,
  novel_progress jsonb DEFAULT '{}'::jsonb,
  reader_prefs jsonb DEFAULT '{}'::jsonb,
  CONSTRAINT user_library_state_pkey PRIMARY KEY (user_id)
);
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS state_json jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS watchlist jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS watched_episodes jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS yatsu_links jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS novel_progress jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.user_library_state ADD COLUMN IF NOT EXISTS reader_prefs jsonb DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.feed_posts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  title text,
  body text DEFAULT ''::text NOT NULL,
  media_url text DEFAULT ''::text,
  media_type text DEFAULT 'none'::text,
  media_path text,
  log_id uuid,
  context_title text,
  context_category text,
  context_minutes integer,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT feed_posts_pkey PRIMARY KEY (id)
);
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS body text DEFAULT ''::text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS media_url text DEFAULT ''::text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS media_type text DEFAULT 'none'::text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS log_id uuid;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS context_title text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS context_category text;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS context_minutes integer;
ALTER TABLE public.feed_posts ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.feed_posts ALTER COLUMN media_url DROP NOT NULL;
ALTER TABLE public.feed_posts ALTER COLUMN media_url SET DEFAULT '';
ALTER TABLE public.feed_posts ALTER COLUMN media_type DROP NOT NULL;
ALTER TABLE public.feed_posts ALTER COLUMN media_type SET DEFAULT 'none';

CREATE TABLE IF NOT EXISTS public.feed_post_likes (
  post_id uuid NOT NULL,
  user_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT feed_post_likes_pkey PRIMARY KEY (post_id, user_id)
);
ALTER TABLE public.feed_post_likes ADD COLUMN IF NOT EXISTS post_id uuid;
ALTER TABLE public.feed_post_likes ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.feed_post_likes ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.feed_post_reactions (
  post_id uuid NOT NULL,
  user_id uuid NOT NULL,
  emoji text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT feed_post_reactions_pkey PRIMARY KEY (post_id, user_id, emoji)
);
ALTER TABLE public.feed_post_reactions ADD COLUMN IF NOT EXISTS post_id uuid;
ALTER TABLE public.feed_post_reactions ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.feed_post_reactions ADD COLUMN IF NOT EXISTS emoji text;
ALTER TABLE public.feed_post_reactions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.feed_post_replies (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  post_id uuid NOT NULL,
  user_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  media_url text,
  media_path text,
  media_type text,
  reply_to_id uuid,
  CONSTRAINT feed_post_replies_pkey PRIMARY KEY (id)
);
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS post_id uuid;
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS media_url text;
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS media_path text;
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS media_type text;
ALTER TABLE public.feed_post_replies ADD COLUMN IF NOT EXISTS reply_to_id uuid;

CREATE TABLE IF NOT EXISTS public.log_comments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  log_id uuid NOT NULL,
  user_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT log_comments_pkey PRIMARY KEY (id)
);
ALTER TABLE public.log_comments ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.log_comments ADD COLUMN IF NOT EXISTS log_id uuid;
ALTER TABLE public.log_comments ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.log_comments ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.log_comments ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.log_exp_claims (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  log_id uuid NOT NULL,
  xp integer DEFAULT 0 NOT NULL,
  claimed_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT log_exp_claims_pkey PRIMARY KEY (id)
);
ALTER TABLE public.log_exp_claims ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.log_exp_claims ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.log_exp_claims ADD COLUMN IF NOT EXISTS log_id uuid;
ALTER TABLE public.log_exp_claims ADD COLUMN IF NOT EXISTS xp integer DEFAULT 0;
ALTER TABLE public.log_exp_claims ADD COLUMN IF NOT EXISTS claimed_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.log_reactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  log_id uuid NOT NULL,
  user_id uuid NOT NULL,
  emoji text DEFAULT '🔥'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT log_reactions_pkey PRIMARY KEY (id)
);
ALTER TABLE public.log_reactions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.log_reactions ADD COLUMN IF NOT EXISTS log_id uuid;
ALTER TABLE public.log_reactions ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.log_reactions ADD COLUMN IF NOT EXISTS emoji text DEFAULT '🔥'::text;
ALTER TABLE public.log_reactions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sender_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  read_at timestamp with time zone,
  attachment_url text,
  attachment_type text,
  reply_to_id uuid,
  CONSTRAINT messages_pkey PRIMARY KEY (id)
);
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS sender_id uuid;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS recipient_id uuid;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS read_at timestamp with time zone;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS attachment_url text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS attachment_type text;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reply_to_id uuid;

CREATE TABLE IF NOT EXISTS public.private_api_keys (
  name text NOT NULL,
  sha256_hash text NOT NULL,
  rotated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT private_api_keys_pkey PRIMARY KEY (name)
);
ALTER TABLE public.private_api_keys ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.private_api_keys ADD COLUMN IF NOT EXISTS sha256_hash text;
ALTER TABLE public.private_api_keys ADD COLUMN IF NOT EXISTS rotated_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.reader_ai_usage (
  user_id uuid NOT NULL,
  day date NOT NULL,
  used_tokens bigint DEFAULT 0 NOT NULL,
  requests integer DEFAULT 0 NOT NULL,
  last_request_at timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT reader_ai_usage_pkey PRIMARY KEY (user_id, day)
);
ALTER TABLE public.reader_ai_usage ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.reader_ai_usage ADD COLUMN IF NOT EXISTS day date;
ALTER TABLE public.reader_ai_usage ADD COLUMN IF NOT EXISTS used_tokens bigint DEFAULT 0;
ALTER TABLE public.reader_ai_usage ADD COLUMN IF NOT EXISTS requests integer DEFAULT 0;
ALTER TABLE public.reader_ai_usage ADD COLUMN IF NOT EXISTS last_request_at timestamp with time zone;
ALTER TABLE public.reader_ai_usage ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.tracker_devices (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  name text DEFAULT 'PC'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  last_seen_at timestamp with time zone,
  token_hash text NOT NULL,
  CONSTRAINT tracker_devices_pkey PRIMARY KEY (id)
);
ALTER TABLE public.tracker_devices ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.tracker_devices ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.tracker_devices ADD COLUMN IF NOT EXISTS name text DEFAULT 'PC'::text;
ALTER TABLE public.tracker_devices ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.tracker_devices ADD COLUMN IF NOT EXISTS last_seen_at timestamp with time zone;
ALTER TABLE public.tracker_devices ADD COLUMN IF NOT EXISTS token_hash text;

CREATE TABLE IF NOT EXISTS public.tracker_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  device_id uuid,
  source_key text NOT NULL,
  title text NOT NULL,
  category text NOT NULL,
  episode integer,
  chapter integer,
  unit text,
  duration_minutes integer DEFAULT 0 NOT NULL,
  cards_mined integer DEFAULT 0 NOT NULL,
  notes text,
  logged_date date NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  log_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT tracker_sessions_pkey PRIMARY KEY (id)
);
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS device_id uuid;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS source_key text;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS title text;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS category text;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS episode integer;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS chapter integer;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS unit text;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS duration_minutes integer DEFAULT 0;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS cards_mined integer DEFAULT 0;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS logged_date date;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS status text DEFAULT 'pending'::text;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS log_id uuid;
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.tracker_sessions ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.translation_cache (
  lang text NOT NULL,
  source text NOT NULL,
  translated text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT translation_cache_pkey PRIMARY KEY (lang, source)
);
ALTER TABLE public.translation_cache ADD COLUMN IF NOT EXISTS lang text;
ALTER TABLE public.translation_cache ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.translation_cache ADD COLUMN IF NOT EXISTS translated text;
ALTER TABLE public.translation_cache ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_id uuid NOT NULL,
  blocked_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT user_blocks_pkey PRIMARY KEY (blocker_id, blocked_id)
);
ALTER TABLE public.user_blocks ADD COLUMN IF NOT EXISTS blocker_id uuid;
ALTER TABLE public.user_blocks ADD COLUMN IF NOT EXISTS blocked_id uuid;
ALTER TABLE public.user_blocks ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.user_tags (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  name text NOT NULL,
  color text DEFAULT '#8b5cf6'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT user_tags_pkey PRIMARY KEY (id)
);
ALTER TABLE public.user_tags ADD COLUMN IF NOT EXISTS id uuid DEFAULT gen_random_uuid();
ALTER TABLE public.user_tags ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.user_tags ADD COLUMN IF NOT EXISTS name text;
ALTER TABLE public.user_tags ADD COLUMN IF NOT EXISTS color text DEFAULT '#8b5cf6'::text;
ALTER TABLE public.user_tags ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();

CREATE TABLE IF NOT EXISTS public.youtube_transcript_cache (
  video_id text NOT NULL,
  language_code text NOT NULL,
  title text DEFAULT ''::text NOT NULL,
  author text DEFAULT ''::text NOT NULL,
  duration_sec integer DEFAULT 0 NOT NULL,
  is_auto boolean DEFAULT false NOT NULL,
  cues jsonb DEFAULT '[]'::jsonb NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT youtube_transcript_cache_pkey PRIMARY KEY (video_id, language_code)
);
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS video_id text;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS language_code text;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS title text DEFAULT ''::text;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS author text DEFAULT ''::text;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS duration_sec integer DEFAULT 0;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS is_auto boolean DEFAULT false;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS cues jsonb DEFAULT '[]'::jsonb;
ALTER TABLE public.youtube_transcript_cache ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();

-- Ensure profiles.is_public defaults to TRUE and backfill NULLs
ALTER TABLE public.profiles ALTER COLUMN is_public SET DEFAULT TRUE;
UPDATE public.profiles SET is_public = TRUE WHERE is_public IS NULL;

-- 2. Unique, Check, and Foreign Key constraints (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_daily_goal_minutes_check' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_daily_goal_minutes_check CHECK (((daily_goal_minutes >= 5) AND (daily_goal_minutes <= 1440)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_phone_check' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_phone_check CHECK (((phone IS NULL) OR (char_length(phone) <= 24)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_id_fkey' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'immersion_logs_cards_mined_check' AND conrelid = 'public.immersion_logs'::regclass) THEN
    ALTER TABLE public.immersion_logs ADD CONSTRAINT immersion_logs_cards_mined_check CHECK ((cards_mined >= 0));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'immersion_logs_duration_minutes_check' AND conrelid = 'public.immersion_logs'::regclass) THEN
    ALTER TABLE public.immersion_logs ADD CONSTRAINT immersion_logs_duration_minutes_check CHECK (((duration_minutes > 0) AND (duration_minutes <= 1440)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'immersion_logs_user_id_fkey' AND conrelid = 'public.immersion_logs'::regclass) THEN
    ALTER TABLE public.immersion_logs ADD CONSTRAINT immersion_logs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_library_state_state_json_check' AND conrelid = 'public.user_library_state'::regclass) THEN
    ALTER TABLE public.user_library_state ADD CONSTRAINT user_library_state_state_json_check CHECK ((pg_column_size(state_json) <= 5242880));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_library_state_user_id_fkey' AND conrelid = 'public.user_library_state'::regclass) THEN
    ALTER TABLE public.user_library_state ADD CONSTRAINT user_library_state_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_body_check' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_body_check CHECK ((char_length(body) <= 2000));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_context_category_check' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_context_category_check CHECK (((context_category IS NULL) OR (char_length(context_category) <= 64)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_context_minutes_check' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_context_minutes_check CHECK (((context_minutes IS NULL) OR ((context_minutes >= 0) AND (context_minutes <= 1440))));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_context_title_check' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_context_title_check CHECK (((context_title IS NULL) OR (char_length(context_title) <= 300)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_title_check' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_title_check CHECK (((title IS NULL) OR (char_length(title) <= 160)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_media_type_check' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_media_type_check CHECK (((media_type IS NULL) OR (media_type = ANY (ARRAY['image'::text, 'video'::text, 'none'::text]))));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_log_id_fkey' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.immersion_logs(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_posts_user_id_fkey' AND conrelid = 'public.feed_posts'::regclass) THEN
    ALTER TABLE public.feed_posts ADD CONSTRAINT feed_posts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_likes_post_id_fkey' AND conrelid = 'public.feed_post_likes'::regclass) THEN
    ALTER TABLE public.feed_post_likes ADD CONSTRAINT feed_post_likes_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.feed_posts(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_likes_user_id_fkey' AND conrelid = 'public.feed_post_likes'::regclass) THEN
    ALTER TABLE public.feed_post_likes ADD CONSTRAINT feed_post_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_reactions_emoji_check' AND conrelid = 'public.feed_post_reactions'::regclass) THEN
    ALTER TABLE public.feed_post_reactions ADD CONSTRAINT feed_post_reactions_emoji_check CHECK (((char_length(emoji) >= 1) AND (char_length(emoji) <= 16)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_reactions_post_id_fkey' AND conrelid = 'public.feed_post_reactions'::regclass) THEN
    ALTER TABLE public.feed_post_reactions ADD CONSTRAINT feed_post_reactions_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.feed_posts(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_reactions_user_id_fkey' AND conrelid = 'public.feed_post_reactions'::regclass) THEN
    ALTER TABLE public.feed_post_reactions ADD CONSTRAINT feed_post_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_replies_body_check' AND conrelid = 'public.feed_post_replies'::regclass) THEN
    ALTER TABLE public.feed_post_replies ADD CONSTRAINT feed_post_replies_body_check CHECK ((((char_length(body) >= 1) AND (char_length(body) <= 1000)) OR ((char_length(COALESCE(body, ''::text)) = 0) AND (media_url IS NOT NULL))));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_replies_media_type_check' AND conrelid = 'public.feed_post_replies'::regclass) THEN
    ALTER TABLE public.feed_post_replies ADD CONSTRAINT feed_post_replies_media_type_check CHECK (((media_type IS NULL) OR (media_type = ANY (ARRAY['image'::text, 'video'::text, 'audio'::text]))));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_replies_post_id_fkey' AND conrelid = 'public.feed_post_replies'::regclass) THEN
    ALTER TABLE public.feed_post_replies ADD CONSTRAINT feed_post_replies_post_id_fkey FOREIGN KEY (post_id) REFERENCES public.feed_posts(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_replies_reply_to_id_fkey' AND conrelid = 'public.feed_post_replies'::regclass) THEN
    ALTER TABLE public.feed_post_replies ADD CONSTRAINT feed_post_replies_reply_to_id_fkey FOREIGN KEY (reply_to_id) REFERENCES public.feed_post_replies(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'feed_post_replies_user_id_fkey' AND conrelid = 'public.feed_post_replies'::regclass) THEN
    ALTER TABLE public.feed_post_replies ADD CONSTRAINT feed_post_replies_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_comments_body_check' AND conrelid = 'public.log_comments'::regclass) THEN
    ALTER TABLE public.log_comments ADD CONSTRAINT log_comments_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 500)));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_comments_log_id_fkey' AND conrelid = 'public.log_comments'::regclass) THEN
    ALTER TABLE public.log_comments ADD CONSTRAINT log_comments_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.immersion_logs(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_comments_user_id_fkey' AND conrelid = 'public.log_comments'::regclass) THEN
    ALTER TABLE public.log_comments ADD CONSTRAINT log_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_exp_claims_log_id_fkey' AND conrelid = 'public.log_exp_claims'::regclass) THEN
    ALTER TABLE public.log_exp_claims ADD CONSTRAINT log_exp_claims_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.immersion_logs(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_exp_claims_user_id_fkey' AND conrelid = 'public.log_exp_claims'::regclass) THEN
    ALTER TABLE public.log_exp_claims ADD CONSTRAINT log_exp_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_exp_claims_user_id_log_id_key' AND conrelid = 'public.log_exp_claims'::regclass) THEN
    ALTER TABLE public.log_exp_claims ADD CONSTRAINT log_exp_claims_user_id_log_id_key UNIQUE (user_id, log_id);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_reactions_log_id_fkey' AND conrelid = 'public.log_reactions'::regclass) THEN
    ALTER TABLE public.log_reactions ADD CONSTRAINT log_reactions_log_id_fkey FOREIGN KEY (log_id) REFERENCES public.immersion_logs(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_reactions_user_id_fkey' AND conrelid = 'public.log_reactions'::regclass) THEN
    ALTER TABLE public.log_reactions ADD CONSTRAINT log_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'log_reactions_log_id_user_id_emoji_key' AND conrelid = 'public.log_reactions'::regclass) THEN
    ALTER TABLE public.log_reactions ADD CONSTRAINT log_reactions_log_id_user_id_emoji_key UNIQUE (log_id, user_id, emoji);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_body_check' AND conrelid = 'public.messages'::regclass) THEN
    ALTER TABLE public.messages ADD CONSTRAINT messages_body_check CHECK (((char_length(body) <= 2000) AND ((char_length(body) >= 1) OR (attachment_url IS NOT NULL))));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_recipient_id_fkey' AND conrelid = 'public.messages'::regclass) THEN
    ALTER TABLE public.messages ADD CONSTRAINT messages_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_reply_to_id_fkey' AND conrelid = 'public.messages'::regclass) THEN
    ALTER TABLE public.messages ADD CONSTRAINT messages_reply_to_id_fkey FOREIGN KEY (reply_to_id) REFERENCES public.messages(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'messages_sender_id_fkey' AND conrelid = 'public.messages'::regclass) THEN
    ALTER TABLE public.messages ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'private_api_keys_sha256_hash_check' AND conrelid = 'public.private_api_keys'::regclass) THEN
    ALTER TABLE public.private_api_keys ADD CONSTRAINT private_api_keys_sha256_hash_check CHECK ((char_length(sha256_hash) = 64));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reader_ai_usage_user_id_fkey' AND conrelid = 'public.reader_ai_usage'::regclass) THEN
    ALTER TABLE public.reader_ai_usage ADD CONSTRAINT reader_ai_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tracker_devices_user_id_fkey' AND conrelid = 'public.tracker_devices'::regclass) THEN
    ALTER TABLE public.tracker_devices ADD CONSTRAINT tracker_devices_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tracker_sessions_device_id_fkey' AND conrelid = 'public.tracker_sessions'::regclass) THEN
    ALTER TABLE public.tracker_sessions ADD CONSTRAINT tracker_sessions_device_id_fkey FOREIGN KEY (device_id) REFERENCES public.tracker_devices(id) ON DELETE SET NULL;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tracker_sessions_user_id_fkey' AND conrelid = 'public.tracker_sessions'::regclass) THEN
    ALTER TABLE public.tracker_sessions ADD CONSTRAINT tracker_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tracker_sessions_device_id_source_key_key' AND conrelid = 'public.tracker_sessions'::regclass) THEN
    ALTER TABLE public.tracker_sessions ADD CONSTRAINT tracker_sessions_device_id_source_key_key UNIQUE (device_id, source_key);
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_blocks_blocked_id_fkey' AND conrelid = 'public.user_blocks'::regclass) THEN
    ALTER TABLE public.user_blocks ADD CONSTRAINT user_blocks_blocked_id_fkey FOREIGN KEY (blocked_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_blocks_blocker_id_fkey' AND conrelid = 'public.user_blocks'::regclass) THEN
    ALTER TABLE public.user_blocks ADD CONSTRAINT user_blocks_blocker_id_fkey FOREIGN KEY (blocker_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'user_tags_user_id_fkey' AND conrelid = 'public.user_tags'::regclass) THEN
    ALTER TABLE public.user_tags ADD CONSTRAINT user_tags_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
  END IF;
END $$;

-- 3. Indexes (idempotent)
CREATE INDEX IF NOT EXISTS feed_post_reactions_post_idx ON public.feed_post_reactions USING btree (post_id);
CREATE INDEX IF NOT EXISTS feed_post_replies_post_idx ON public.feed_post_replies USING btree (post_id, created_at);
CREATE INDEX IF NOT EXISTS feed_post_replies_post_created_idx ON public.feed_post_replies USING btree (post_id, created_at DESC);
CREATE INDEX IF NOT EXISTS feed_post_replies_reply_to_idx ON public.feed_post_replies USING btree (reply_to_id);
CREATE INDEX IF NOT EXISTS feed_posts_created_idx ON public.feed_posts USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS feed_posts_user_idx ON public.feed_posts USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS immersion_logs_created_at_idx ON public.immersion_logs USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS immersion_logs_user_date_idx ON public.immersion_logs USING btree (user_id, logged_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS log_comments_log_idx ON public.log_comments USING btree (log_id);
CREATE INDEX IF NOT EXISTS log_reactions_log_idx ON public.log_reactions USING btree (log_id);
CREATE INDEX IF NOT EXISTS messages_pair_idx ON public.messages USING btree (sender_id, recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_reply_to_idx ON public.messages USING btree (reply_to_id);
CREATE INDEX IF NOT EXISTS profiles_is_public_idx ON public.profiles USING btree (is_public) WHERE (is_public = true);
CREATE INDEX IF NOT EXISTS profiles_lower_username_idx ON public.profiles USING btree (lower(username)) WHERE ((username IS NOT NULL) AND (char_length(username) > 0));
CREATE UNIQUE INDEX IF NOT EXISTS idx_tracker_devices_token_hash ON public.tracker_devices USING btree (token_hash);
CREATE INDEX IF NOT EXISTS tracker_sessions_pending_idx ON public.tracker_sessions USING btree (user_id, status, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS user_tags_user_name_idx ON public.user_tags USING btree (user_id, lower(name));

-- 4. Table privileges (least privilege: anon has NO direct table access)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.feed_post_likes TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.feed_post_reactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.feed_post_replies TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.feed_posts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.immersion_logs TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.log_comments TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.log_exp_claims TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.log_reactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT, DELETE ON TABLE public.tracker_devices TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.tracker_sessions TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_blocks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_library_state TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_tags TO authenticated;

-- 5. Enable Row Level Security (RLS) on all public tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.immersion_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_library_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_post_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_exp_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reader_ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracker_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracker_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.translation_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.youtube_transcript_cache ENABLE ROW LEVEL SECURITY;

-- 6. Storage buckets (idempotent)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('avatars', 'avatars', true, 10485760, ARRAY['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm']::text[]) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('chat-media', 'chat-media', true, 20971520, ARRAY['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm']::text[]) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('feed-media', 'feed-media', true, 26214400, ARRAY['image/png','image/jpeg','image/webp','image/gif','video/mp4','video/webm','audio/mpeg','audio/ogg','audio/wav','audio/mp4','audio/webm']::text[]) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('novel-library', 'novel-library', false, 52428800, ARRAY['application/json','application/epub+zip','application/zip','text/plain','application/octet-stream']::text[]) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('rpc-covers', 'rpc-covers', true, 524288, ARRAY['image/jpeg','image/png']::text[]) ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 7. All public functions & RPCs (idempotent)
CREATE OR REPLACE FUNCTION public.get_anki_leaderboard(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, anki_cards bigint, anki_minutes bigint, anki_sessions bigint, anki_days bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id,
         p.full_name,
         p.username,
         p.avatar_url,
         coalesce(sum(l.cards_mined), 0)::bigint as anki_cards,
         coalesce(sum(l.duration_minutes), 0)::bigint as anki_minutes,
         count(*)::bigint as anki_sessions,
         count(distinct l.logged_date)::bigint as anki_days
  from public.immersion_logs l
  join public.profiles p on p.id = l.user_id
  where l.category = 'study'
    and (coalesce(l.cards_mined, 0) > 0 or l.title ilike '%anki%')
    and coalesce(p.is_public, true) = true
  group by p.id, p.full_name, p.username, p.avatar_url
  order by anki_cards desc, anki_minutes desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$function$;

CREATE OR REPLACE FUNCTION public.get_avatar_frames(p_ids uuid[])
 RETURNS TABLE(id uuid, avatar_frame text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, p.avatar_frame
  from public.profiles p
  where p.id = any(coalesce(p_ids, '{}'::uuid[]));
$function$;

CREATE OR REPLACE FUNCTION public.get_chat_profiles(p_ids uuid[])
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id, p.full_name, p.username, p.avatar_url
  from public.profiles p
  where p.id = any(p_ids);
$function$;

DROP FUNCTION IF EXISTS public.get_community_activity_feed(integer);
CREATE OR REPLACE FUNCTION public.get_community_activity_feed(p_limit integer DEFAULT 12)
 RETURNS TABLE(id uuid, user_id uuid, full_name text, username text, avatar_url text, title text, category text, duration_minutes integer, cards_mined integer, logged_date text, created_at timestamp with time zone, source_url text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit integer := greatest(1, least(100, coalesce(p_limit, 12)));
begin
  return query
  select
    l.id,
    l.user_id,
    p.full_name,
    p.username,
    p.avatar_url,
    l.title,
    l.category,
    l.duration_minutes,
    l.cards_mined,
    l.logged_date::text as logged_date,
    l.created_at,
    coalesce(
      substring(l.notes from '(\[thumb:https?://[^\]]+\])'),
      substring(l.notes from '(https?://(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be|open\.spotify\.com)/[^\s\])"'']+)'),
      substring(l.notes from '(\[site:[a-z0-9._-]+\])')
    ) as source_url
  from public.immersion_logs l
  join public.profiles p on p.id = l.user_id
  where coalesce(p.is_public, true) = true
  order by l.created_at desc
  limit v_limit;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_community_leaderboard(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, banner_url text, bio text, jlpt_level text, jlpt_target text, favorite_media text, banner_theme text, target_language text, daily_goal_minutes integer, created_at timestamp with time zone, total_minutes bigint, total_cards bigint, total_sessions bigint, listening_minutes bigint, reading_minutes bigint, study_minutes bigint, active_dates text[], top_media jsonb, recent_logs jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
v_limit integer := greatest(1, least(100, coalesce(p_limit, 50)));
begin
return query
select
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
coalesce(agg.total_minutes, 0)::bigint as total_minutes,
coalesce(agg.total_cards, 0)::bigint as total_cards,
coalesce(agg.total_sessions, 0)::bigint as total_sessions,
coalesce(agg.listening_minutes, 0)::bigint as listening_minutes,
coalesce(agg.reading_minutes, 0)::bigint as reading_minutes,
coalesce(agg.study_minutes, 0)::bigint as study_minutes,
coalesce(agg.active_dates, '{}'::text[]) as active_dates,
coalesce(agg.top_media, '[]'::jsonb) as top_media,
coalesce(agg.recent_logs, '[]'::jsonb) as recent_logs
from public.profiles p
left join lateral (
with grouped as (
select
l.title,
l.category,
sum(l.duration_minutes)::bigint as total_minutes,
count(*)::bigint as sessions,
sum(l.cards_mined)::bigint as total_cards
from public.immersion_logs l
where l.user_id = p.id
group by l.title, l.category
order by sum(l.duration_minutes) desc
limit 6
),
recent as (
select
l4.id,
l4.title,
l4.category,
l4.duration_minutes,
l4.cards_mined,
l4.logged_date::text as logged_date
from public.immersion_logs l4
where l4.user_id = p.id
order by l4.logged_date desc, l4.created_at desc
limit 8
)
select
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_minutes,
(select coalesce(sum(l2.cards_mined), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_cards,
(select count(*)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_sessions,
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('anime','video','movie','audio','watching','listening')) as listening_minutes,
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('manga','visual_novel','light_novel','book','reading')) as reading_minutes,
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('study')) as study_minutes,
array(
select distinct l3.logged_date::text
from public.immersion_logs l3
where l3.user_id = p.id
order by l3.logged_date::text desc
limit 400
) as active_dates,
coalesce(
(
select jsonb_agg(
jsonb_build_object(
'title', g.title,
'category', g.category,
'totalMinutes', g.total_minutes,
'sessions', g.sessions,
'totalCards', g.total_cards
)
)
from grouped g
),
'[]'::jsonb
) as top_media,
coalesce(
(
select jsonb_agg(
jsonb_build_object(
'id', r.id,
'title', r.title,
'category', r.category,
'duration_minutes', r.duration_minutes,
'cards_mined', r.cards_mined,
'logged_date', r.logged_date,
'notes', null
)
)
from recent r
),
'[]'::jsonb
) as recent_logs
) agg on true
where coalesce(p.is_public, true) = true
order by coalesce(agg.total_minutes, 0) desc, coalesce(agg.total_sessions, 0) desc, p.created_at asc
limit v_limit;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_feed_post_replies(p_post_id uuid, p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, post_id uuid, user_id uuid, body text, created_at timestamp with time zone, full_name text, username text, avatar_url text, avatar_frame text, media_url text, media_type text, media_path text, reply_to_id uuid)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

DROP FUNCTION IF EXISTS public.get_feed_posts(integer, timestamp with time zone);
CREATE OR REPLACE FUNCTION public.get_feed_posts(p_limit integer DEFAULT 30, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(id uuid, user_id uuid, title text, body text, media_url text, media_type text, context_title text, context_category text, context_minutes integer, created_at timestamp with time zone, full_name text, username text, avatar_url text, avatar_frame text, like_count integer, liked_by_me boolean, reply_count integer, last_activity_at timestamp with time zone, last_reply_author text, last_reply_body text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    p.id,
    p.user_id,
    p.title,
    coalesce(p.body, ''),
    coalesce(p.media_url, ''),
    coalesce(p.media_type, 'none'),
    p.context_title,
    p.context_category,
    p.context_minutes,
    p.created_at,
    pr.full_name,
    pr.username,
    pr.avatar_url,
    pr.avatar_frame,
    (SELECT count(*)::int FROM public.feed_post_likes l WHERE l.post_id = p.id),
    EXISTS (
      SELECT 1 FROM public.feed_post_likes l2
      WHERE l2.post_id = p.id AND l2.user_id = auth.uid()
    ),
    (SELECT count(*)::int FROM public.feed_post_replies r WHERE r.post_id = p.id),
    greatest(p.created_at, coalesce(lr.created_at, p.created_at)) AS last_activity_at,
    lr.author_name AS last_reply_author,
    lr.snippet AS last_reply_body
  FROM public.feed_posts p
  LEFT JOIN public.profiles pr ON pr.id = p.user_id
  LEFT JOIN LATERAL (
    SELECT
      r.created_at,
      coalesce(nullif(btrim(rp.full_name), ''), nullif(btrim(rp.username), ''), 'Pelajar Immersion') AS author_name,
      CASE
        WHEN nullif(btrim(coalesce(r.body, '')), '') IS NOT NULL THEN left(btrim(r.body), 160)
        WHEN r.media_type = 'video' THEN 'Mengirim video'
        WHEN r.media_type = 'audio' THEN 'Mengirim audio'
        WHEN r.media_type = 'image' THEN 'Mengirim gambar'
        ELSE ''
      END AS snippet
    FROM public.feed_post_replies r
    LEFT JOIN public.profiles rp ON rp.id = r.user_id
    WHERE r.post_id = p.id
    ORDER BY r.created_at DESC
    LIMIT 1
  ) lr ON true
  WHERE p_before IS NULL OR greatest(p.created_at, coalesce(lr.created_at, p.created_at)) < p_before
  ORDER BY greatest(p.created_at, coalesce(lr.created_at, p.created_at)) DESC, p.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 30), 1), 60);
$function$;

CREATE OR REPLACE FUNCTION public.get_feed_reply_counts(p_post_ids uuid[])
 RETURNS TABLE(post_id uuid, reply_count integer)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select r.post_id, count(*)::int as reply_count
  from public.feed_post_replies r
  where r.post_id = any(coalesce(p_post_ids, '{}'::uuid[]))
  group by r.post_id;
$function$;

CREATE OR REPLACE FUNCTION public.get_log_comments(p_log_id uuid)
 RETURNS TABLE(id uuid, user_id uuid, full_name text, username text, avatar_url text, body text, created_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.id, c.user_id, p.full_name, p.username, p.avatar_url, c.body, c.created_at
  from public.log_comments c
  left join public.profiles p on p.id = c.user_id
  where c.log_id = p_log_id
  order by c.created_at asc
  limit 100;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_leaderboard(p_board text DEFAULT 'overall'::text, p_limit integer DEFAULT 50, p_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_expected_hash text;
  v_provided_hash text;
  v_board text := lower(coalesce(nullif(p_board, ''), 'overall'));
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 100));
  v_rows jsonb;
  v_total integer;
begin
  select sha256_hash into v_expected_hash
  from public.private_api_keys
  where name = 'public_leaderboard';

  v_provided_hash := encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if v_expected_hash is null or coalesce(p_key, '') = '' or v_provided_hash is distinct from v_expected_hash then
    return jsonb_build_object('error', 'unauthorized');
  end if;

  if v_board not in ('overall', 'reading', 'week') then
    return jsonb_build_object('error', 'board harus overall, reading, atau week');
  end if;

  with base as (
    select l.user_id,
           sum(l.duration_minutes)::bigint as minutes,
           count(*)::bigint as sessions,
           count(distinct l.logged_date)::bigint as days,
           coalesce(sum(l.characters_read), 0)::bigint as chars
    from public.immersion_logs l
    where (v_board <> 'reading' or l.category in ('light_novel','book','manga','visual_novel','reading'))
      and (v_board <> 'week' or l.logged_date >= date_trunc('week', (now() at time zone 'Asia/Jakarta'))::date)
    group by l.user_id
  ), ranked as (
    select b.*, p.full_name, p.username, p.avatar_url, p.jlpt_level,
           rank() over (order by b.minutes desc, b.chars desc) as rnk
    from base b
    join public.profiles p on p.id = b.user_id
    where coalesce(p.is_public, true) = true
  )
  select
    jsonb_agg(
      jsonb_build_object(
        'rank', rnk,
        'name', coalesce(nullif(full_name, ''), username, 'Pelajar'),
        'username', username,
        'avatar', avatar_url,
        'level', jlpt_level,
        'score', jsonb_build_object(
          'minutes', minutes,
          'hours', round(minutes / 60.0, 1),
          'sessions', sessions,
          'days', days,
          'characters', chars
        ),
        'display', jsonb_build_object(
          'value', round(minutes / 60.0, 1) || ' jam',
          'detail', sessions || ' sesi · ' || days || ' hari'
        ),
        'url', 'https://philiatracker.my.id/u/' || coalesce(username, user_id::text)
      )
      order by rnk
    ),
    (select count(*)::int from base)
  into v_rows, v_total
  from ranked
  where rnk <= v_limit;

  return jsonb_build_object(
    'board', v_board,
    'generated_at', (extract(epoch from now()) * 1000)::bigint,
    'total', coalesce(v_total, 0),
    'rows', coalesce(v_rows, '[]'::jsonb),
    'url', 'https://philiatracker.my.id/dashboard?tab=leaderboard'
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_public_profile_showcase(p_handle text)
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, banner_url text, bio text, jlpt_level text, jlpt_target text, favorite_media text, banner_theme text, target_language text, daily_goal_minutes integer, created_at timestamp with time zone, total_minutes bigint, total_cards bigint, total_sessions bigint, listening_minutes bigint, reading_minutes bigint, study_minutes bigint, active_dates text[], top_media jsonb, recent_logs jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
v_handle text := pg_catalog.btrim(coalesce(p_handle, ''));
begin
if pg_catalog.char_length(v_handle) = 0 or pg_catalog.char_length(v_handle) > 64 then
return;
end if;
return query
select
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
coalesce(agg.total_minutes, 0)::bigint as total_minutes,
coalesce(agg.total_cards, 0)::bigint as total_cards,
coalesce(agg.total_sessions, 0)::bigint as total_sessions,
coalesce(agg.listening_minutes, 0)::bigint as listening_minutes,
coalesce(agg.reading_minutes, 0)::bigint as reading_minutes,
coalesce(agg.study_minutes, 0)::bigint as study_minutes,
coalesce(agg.active_dates, '{}'::text[]) as active_dates,
coalesce(agg.top_media, '[]'::jsonb) as top_media,
coalesce(agg.recent_logs, '[]'::jsonb) as recent_logs
from public.profiles p
left join lateral (
with grouped as (
select
l.title,
l.category,
sum(l.duration_minutes)::bigint as total_minutes,
count(*)::bigint as sessions,
sum(l.cards_mined)::bigint as total_cards
from public.immersion_logs l
where l.user_id = p.id
group by l.title, l.category
order by sum(l.duration_minutes) desc
limit 6
),
recent as (
select
l4.id,
l4.title,
l4.category,
l4.duration_minutes,
l4.cards_mined,
l4.logged_date::text as logged_date
from public.immersion_logs l4
where l4.user_id = p.id
order by l4.logged_date desc, l4.created_at desc
limit 8
)
select
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_minutes,
(select coalesce(sum(l2.cards_mined), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_cards,
(select count(*)::bigint from public.immersion_logs l2 where l2.user_id = p.id) as total_sessions,
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('anime','video','movie','audio','watching','listening')) as listening_minutes,
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('manga','visual_novel','light_novel','book','reading')) as reading_minutes,
(select coalesce(sum(l2.duration_minutes), 0)::bigint from public.immersion_logs l2 where l2.user_id = p.id and l2.category in ('study')) as study_minutes,
array(
select distinct l3.logged_date::text
from public.immersion_logs l3
where l3.user_id = p.id
order by l3.logged_date::text desc
limit 400
) as active_dates,
coalesce(
(
select jsonb_agg(
jsonb_build_object(
'title', g.title,
'category', g.category,
'totalMinutes', g.total_minutes,
'sessions', g.sessions,
'totalCards', g.total_cards
)
)
from grouped g
),
'[]'::jsonb
) as top_media,
coalesce(
(
select jsonb_agg(
jsonb_build_object(
'id', r.id,
'title', r.title,
'category', r.category,
'duration_minutes', r.duration_minutes,
'cards_mined', r.cards_mined,
'logged_date', r.logged_date,
'notes', null
)
)
from recent r
),
'[]'::jsonb
) as recent_logs
) agg on true
where p.is_public = true
and (
p.id::text = v_handle
or (p.username is not null and pg_catalog.lower(p.username) = pg_catalog.lower(v_handle))
or (p.full_name is not null and pg_catalog.lower(p.full_name) = pg_catalog.lower(v_handle))
)
limit 1;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_reading_leaderboard(p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, reading_minutes bigint, reading_chars bigint, reading_sessions bigint, reading_days bigint)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p.id,
         p.full_name,
         p.username,
         p.avatar_url,
         coalesce(sum(l.duration_minutes), 0)::bigint as reading_minutes,
         coalesce(sum(l.characters_read), 0)::bigint as reading_chars,
         count(*)::bigint as reading_sessions,
         count(distinct l.logged_date)::bigint as reading_days
  from public.immersion_logs l
  join public.profiles p on p.id = l.user_id
  where l.category in ('light_novel','book','manga','visual_novel','reading')
    and coalesce(p.is_public, true) = true
  group by p.id, p.full_name, p.username, p.avatar_url
  order by reading_minutes desc, reading_chars desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$function$;

DROP FUNCTION IF EXISTS public.get_user_feed_posts(uuid, integer);
CREATE OR REPLACE FUNCTION public.get_user_feed_posts(p_user_id uuid, p_limit integer DEFAULT 30)
 RETURNS TABLE(id uuid, user_id uuid, title text, body text, media_url text, media_type text, context_title text, context_category text, context_minutes integer, created_at timestamp with time zone, full_name text, username text, avatar_url text, avatar_frame text, like_count integer, liked_by_me boolean, reply_count integer, last_activity_at timestamp with time zone, last_reply_author text, last_reply_body text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    p.id,
    p.user_id,
    p.title,
    coalesce(p.body, ''),
    coalesce(p.media_url, ''),
    coalesce(p.media_type, 'none'),
    p.context_title,
    p.context_category,
    p.context_minutes,
    p.created_at,
    pr.full_name,
    pr.username,
    pr.avatar_url,
    pr.avatar_frame,
    (SELECT count(*)::int FROM public.feed_post_likes l WHERE l.post_id = p.id),
    EXISTS (
      SELECT 1 FROM public.feed_post_likes l2
      WHERE l2.post_id = p.id AND l2.user_id = auth.uid()
    ),
    (SELECT count(*)::int FROM public.feed_post_replies r WHERE r.post_id = p.id),
    greatest(p.created_at, coalesce(lr.created_at, p.created_at)) AS last_activity_at,
    lr.author_name AS last_reply_author,
    lr.snippet AS last_reply_body
  FROM public.feed_posts p
  LEFT JOIN public.profiles pr ON pr.id = p.user_id
  LEFT JOIN LATERAL (
    SELECT
      r.created_at,
      coalesce(nullif(btrim(rp.full_name), ''), nullif(btrim(rp.username), ''), 'Pelajar Immersion') AS author_name,
      CASE
        WHEN nullif(btrim(coalesce(r.body, '')), '') IS NOT NULL THEN left(btrim(r.body), 160)
        WHEN r.media_type = 'video' THEN 'Mengirim video'
        WHEN r.media_type = 'audio' THEN 'Mengirim audio'
        WHEN r.media_type = 'image' THEN 'Mengirim gambar'
        ELSE ''
      END AS snippet
    FROM public.feed_post_replies r
    LEFT JOIN public.profiles rp ON rp.id = r.user_id
    WHERE r.post_id = p.id
    ORDER BY r.created_at DESC
    LIMIT 1
  ) lr ON true
  WHERE p.user_id = p_user_id
  ORDER BY greatest(p.created_at, coalesce(lr.created_at, p.created_at)) DESC, p.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 30), 1), 60);
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
v_raw_avatar text := coalesce(
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'avatar_url'), ''),
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'picture'), '')
);
v_phone text := pg_catalog.left(
coalesce(
nullif(pg_catalog.btrim(new.phone), ''),
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'phone'), '')
),
24
);
v_full_name text := pg_catalog.left(
coalesce(
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), ''),
nullif(pg_catalog.split_part(new.email, '@', 1), ''),
case when v_phone is not null then 'Pelajar ' || pg_catalog.right(v_phone, 4) else null end,
'Pelajar Immersion'
),
100
);
v_raw_username text := coalesce(
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'username'), ''),
nullif(pg_catalog.split_part(new.email, '@', 1), ''),
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'full_name'), ''),
nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'name'), '')
);
v_username text := pg_catalog.left(
coalesce(
nullif(
pg_catalog.regexp_replace(
pg_catalog.lower(coalesce(v_raw_username, '')),
'[^a-z0-9_.-]',
'',
'g'
),
''
),
'user_' || pg_catalog.substr(new.id::text, 1, 8)
),
24
);
v_is_disposable boolean := coalesce(new.email, '') ~* '@(mailinator\.com|yopmail\.com|tempmail\.com|temp-mail\.org|10minutemail\.com|guerrillamail\.com|trashmail\.com|getnada\.com|fakeinbox\.com|example\.com|test\.com|fake\.com)$';
v_is_public boolean := case
when (new.raw_user_meta_data ->> 'is_public') = 'false' then false
when v_is_disposable then false
else true
end;
begin
insert into public.profiles (id, full_name, username, phone, avatar_url, is_public)
values (
new.id,
v_full_name,
v_username,
v_phone,
case
when v_raw_avatar is not null and pg_catalog.left(v_raw_avatar, 8) = 'https://'
then pg_catalog.left(v_raw_avatar, 2000)
else null
end,
v_is_public
)
on conflict (id) do nothing;
return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_blocked(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$function$;

CREATE OR REPLACE FUNCTION public.link_oauth_identity(p_user_id uuid, p_provider text, p_provider_id text, p_identity_data jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_provider_id text := btrim(coalesce(p_provider_id, ''));
  v_existing_user_id uuid;
  v_existing_id uuid;
BEGIN
  IF p_user_id IS NULL OR v_provider NOT IN ('google', 'discord') OR v_provider_id = '' THEN
    RETURN 'invalid_input';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user_id) THEN
    RETURN 'user_not_found';
  END IF;

  SELECT i.id, i.user_id
    INTO v_existing_id, v_existing_user_id
  FROM auth.identities i
  WHERE i.provider = v_provider
    AND (
      i.provider_id = v_provider_id
      OR i.identity_data->>'sub' = v_provider_id
      OR i.identity_data->>'provider_id' = v_provider_id
    )
  LIMIT 1;

  IF v_existing_user_id IS NOT NULL THEN
    IF v_existing_user_id = p_user_id THEN
      UPDATE auth.identities
      SET identity_data = coalesce(p_identity_data, '{}'::jsonb) || jsonb_build_object(
            'sub', v_provider_id,
            'provider_id', v_provider_id
          ),
          updated_at = now()
      WHERE id = v_existing_id;
      RETURN 'already_linked_self';
    END IF;
    RETURN 'already_linked_other';
  END IF;

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    provider,
    identity_data,
    last_sign_in_at,
    created_at,
    updated_at
  )
  VALUES (
    gen_random_uuid(),
    p_user_id,
    v_provider_id,
    v_provider,
    coalesce(p_identity_data, '{}'::jsonb) || jsonb_build_object(
      'sub', v_provider_id,
      'provider_id', v_provider_id
    ),
    now(),
    now(),
    now()
  );

  RETURN 'linked';
END;
$function$;

CREATE OR REPLACE FUNCTION public.reader_ai_finalize(p_user_id uuid, p_day date, p_delta_tokens bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update public.reader_ai_usage
  set used_tokens = greatest(0, used_tokens + coalesce(p_delta_tokens, 0)),
      updated_at = now()
  where user_id = p_user_id and day = p_day;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reader_ai_reserve(p_user_id uuid, p_day date, p_token_limit bigint, p_request_limit integer, p_cooldown_seconds integer, p_reserve_tokens bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rec public.reader_ai_usage%rowtype;
  v_now timestamptz := now();
  v_retry integer := 0;
  v_remaining bigint;
  v_reserved bigint;
begin
  insert into public.reader_ai_usage (user_id, day)
  values (p_user_id, p_day)
  on conflict (user_id, day) do nothing;

  select * into v_rec
  from public.reader_ai_usage
  where user_id = p_user_id and day = p_day
  for update;

  if p_cooldown_seconds > 0 and v_rec.last_request_at is not null then
    v_retry := greatest(
      0,
      ceil(p_cooldown_seconds - extract(epoch from (v_now - v_rec.last_request_at)))
    )::integer;
    if v_retry > 0 then
      return jsonb_build_object(
        'ok', false,
        'reason', 'cooldown',
        'retry_after', v_retry,
        'used_tokens', v_rec.used_tokens,
        'requests', v_rec.requests,
        'token_limit', p_token_limit,
        'request_limit', p_request_limit
      );
    end if;
  end if;

  if p_request_limit > 0 and v_rec.requests >= p_request_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'request_limit',
      'used_tokens', v_rec.used_tokens,
      'requests', v_rec.requests,
      'token_limit', p_token_limit,
      'request_limit', p_request_limit
    );
  end if;

  v_remaining := greatest(0, p_token_limit - v_rec.used_tokens);
  if p_token_limit > 0 and v_remaining < 64 then
    return jsonb_build_object(
      'ok', false,
      'reason', 'token_limit',
      'used_tokens', v_rec.used_tokens,
      'requests', v_rec.requests,
      'token_limit', p_token_limit,
      'request_limit', p_request_limit
    );
  end if;

  if p_token_limit > 0 then
    v_reserved := least(greatest(1, p_reserve_tokens), v_remaining);
  else
    v_reserved := greatest(0, p_reserve_tokens);
  end if;

  update public.reader_ai_usage
  set used_tokens = used_tokens + v_reserved,
      requests = requests + 1,
      last_request_at = v_now,
      updated_at = v_now
  where user_id = p_user_id and day = p_day
  returning * into v_rec;

  return jsonb_build_object(
    'ok', true,
    'reserved_tokens', v_reserved,
    'used_tokens', v_rec.used_tokens,
    'requests', v_rec.requests,
    'token_limit', p_token_limit,
    'request_limit', p_request_limit,
    'remaining_tokens', greatest(0, p_token_limit - v_rec.used_tokens)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_oauth_user_email(p_provider text, p_provider_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_provider text := lower(btrim(coalesce(p_provider, '')));
  v_provider_id text := btrim(coalesce(p_provider_id, ''));
  v_email text;
BEGIN
  IF v_provider NOT IN ('google', 'discord') OR v_provider_id = '' THEN
    RETURN NULL;
  END IF;

  SELECT lower(btrim(u.email))
    INTO v_email
  FROM auth.identities i
  JOIN auth.users u ON u.id = i.user_id
  WHERE i.provider = v_provider
    AND (
      i.provider_id = v_provider_id
      OR i.identity_data->>'sub' = v_provider_id
      OR i.identity_data->>'provider_id' = v_provider_id
    )
    AND u.email IS NOT NULL
    AND btrim(u.email) <> ''
  ORDER BY i.created_at ASC
  LIMIT 1;

  RETURN v_email;
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
                                                                                                                                      begin
                                                                                                                                        new.updated_at := pg_catalog.now();
                                                                                                                                          return new;
                                                                                                                                          end;
                                                                                                                                          $function$;

CREATE OR REPLACE FUNCTION public.tracker_ingest(p_token text, p_sessions jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_dev public.tracker_devices;
  v_hash text;
  v_item jsonb;
  v_count int := 0;
  v_key text;
begin
  if char_length(coalesce(p_token, '')) < 16 then
    return jsonb_build_object('ok', false, 'error', 'invalid token');
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select * into v_dev from public.tracker_devices where token_hash = v_hash;
  if v_dev.id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid token');
  end if;
  update public.tracker_devices set last_seen_at = now() where id = v_dev.id;

  for v_item in select * from jsonb_array_elements(coalesce(p_sessions, '[]'::jsonb)) loop
    v_key := coalesce(nullif(v_item->>'source_key',''), (v_item->>'logged_date') || '|' || (v_item->>'category') || '|' || (v_item->>'title'));
    insert into public.tracker_sessions(
      user_id, device_id, source_key, title, category, episode, chapter, unit,
      duration_minutes, cards_mined, notes, logged_date
    ) values (
      v_dev.user_id, v_dev.id, v_key,
      v_item->>'title', v_item->>'category',
      nullif(v_item->>'episode','')::int,
      nullif(v_item->>'chapter','')::int,
      v_item->>'unit',
      coalesce(nullif(v_item->>'duration_minutes','')::int, 0),
      coalesce(nullif(v_item->>'cards_mined','')::int, 0),
      v_item->>'notes',
      coalesce(nullif(v_item->>'logged_date','')::date, current_date)
    )
    on conflict (device_id, source_key) do update
      set duration_minutes = least(600, tracker_sessions.duration_minutes + excluded.duration_minutes),
          notes = coalesce(excluded.notes, tracker_sessions.notes),
          updated_at = now(),
          status = 'pending';
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok', true, 'received', v_count);
end $function$;

CREATE OR REPLACE FUNCTION public.tracker_pair(p_name text DEFAULT 'PC'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_token text;
  v_hash text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  insert into public.tracker_devices(user_id, name, token_hash)
  values (v_uid, coalesce(nullif(btrim(p_name), ''), 'PC'), v_hash)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'device_id', v_id, 'token', v_token);
end $function$;

CREATE OR REPLACE FUNCTION public.translation_cache_get(p_lang text, p_sources text[])
 RETURNS TABLE(source text, translated text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.source, c.translated
  from public.translation_cache c
  where c.lang = p_lang and c.source = any(p_sources);
$function$;

CREATE OR REPLACE FUNCTION public.translation_cache_put(p_lang text, p_entries jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  insert into public.translation_cache (lang, source, translated)
  select p_lang, (e->>'source'), (e->>'translated')
  from jsonb_array_elements(p_entries) e
  where (e->>'source') is not null and (e->>'translated') is not null
  on conflict (lang, source) do update set translated = excluded.translated;
$function$;

-- 8. Function EXECUTE grants (least privilege)
REVOKE ALL ON FUNCTION public.get_anki_leaderboard(p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_anki_leaderboard(p_limit integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_avatar_frames(p_ids uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_avatar_frames(p_ids uuid[]) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_chat_profiles(p_ids uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_chat_profiles(p_ids uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_community_activity_feed(p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_community_activity_feed(p_limit integer) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_community_leaderboard(p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_community_leaderboard(p_limit integer) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_feed_post_replies(p_post_id uuid, p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_feed_post_replies(p_post_id uuid, p_limit integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_feed_posts(p_limit integer, p_before timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_feed_posts(p_limit integer, p_before timestamp with time zone) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_feed_reply_counts(p_post_ids uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_feed_reply_counts(p_post_ids uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_log_comments(p_log_id uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_log_comments(p_log_id uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_public_leaderboard(p_board text, p_limit integer, p_key text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_leaderboard(p_board text, p_limit integer, p_key text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_public_profile_showcase(p_handle text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_profile_showcase(p_handle text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_reading_leaderboard(p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_reading_leaderboard(p_limit integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_user_feed_posts(p_user_id uuid, p_limit integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_user_feed_posts(p_user_id uuid, p_limit integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
REVOKE ALL ON FUNCTION public.is_blocked(a uuid, b uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_blocked(a uuid, b uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.link_oauth_identity(p_user_id uuid, p_provider text, p_provider_id text, p_identity_data jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_oauth_identity(p_user_id uuid, p_provider text, p_provider_id text, p_identity_data jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.reader_ai_finalize(p_user_id uuid, p_day date, p_delta_tokens bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reader_ai_finalize(p_user_id uuid, p_day date, p_delta_tokens bigint) TO service_role;
REVOKE ALL ON FUNCTION public.reader_ai_reserve(p_user_id uuid, p_day date, p_token_limit bigint, p_request_limit integer, p_cooldown_seconds integer, p_reserve_tokens bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reader_ai_reserve(p_user_id uuid, p_day date, p_token_limit bigint, p_request_limit integer, p_cooldown_seconds integer, p_reserve_tokens bigint) TO service_role;
REVOKE ALL ON FUNCTION public.resolve_oauth_user_email(p_provider text, p_provider_id text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_oauth_user_email(p_provider text, p_provider_id text) TO service_role;
REVOKE ALL ON FUNCTION public.search_chat_profiles(p_query text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_chat_profiles(p_query text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.tracker_ingest(p_token text, p_sessions jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracker_ingest(p_token text, p_sessions jsonb) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tracker_pair(p_name text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tracker_pair(p_name text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.translation_cache_get(p_lang text, p_sources text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_cache_get(p_lang text, p_sources text[]) TO service_role;
REVOKE ALL ON FUNCTION public.translation_cache_put(p_lang text, p_entries jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.translation_cache_put(p_lang text, p_entries jsonb) TO service_role;

-- 9. Triggers (idempotent)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS set_profiles_updated_at ON public.profiles;
CREATE TRIGGER set_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_user_library_state_updated_at ON public.user_library_state;
CREATE TRIGGER set_user_library_state_updated_at BEFORE UPDATE ON public.user_library_state FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 10. RLS Policies (public & storage.objects)
DROP POLICY IF EXISTS "Feed likes viewable by signed in" ON public.feed_post_likes;
CREATE POLICY "Feed likes viewable by signed in" ON public.feed_post_likes AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Users delete own feed likes" ON public.feed_post_likes;
CREATE POLICY "Users delete own feed likes" ON public.feed_post_likes AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Users insert own feed likes" ON public.feed_post_likes;
CREATE POLICY "Users insert own feed likes" ON public.feed_post_likes AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Feed reactions viewable by signed in" ON public.feed_post_reactions;
CREATE POLICY "Feed reactions viewable by signed in" ON public.feed_post_reactions AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Users delete own feed reactions" ON public.feed_post_reactions;
CREATE POLICY "Users delete own feed reactions" ON public.feed_post_reactions AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Users insert own feed reactions" ON public.feed_post_reactions;
CREATE POLICY "Users insert own feed reactions" ON public.feed_post_reactions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Feed replies viewable by signed in" ON public.feed_post_replies;
CREATE POLICY "Feed replies viewable by signed in" ON public.feed_post_replies AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Users delete own feed replies" ON public.feed_post_replies;
CREATE POLICY "Users delete own feed replies" ON public.feed_post_replies AS PERMISSIVE FOR DELETE TO authenticated USING (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM feed_posts p
  WHERE ((p.id = feed_post_replies.post_id) AND (p.user_id = auth.uid()))))));
DROP POLICY IF EXISTS "Users insert own feed replies" ON public.feed_post_replies;
CREATE POLICY "Users insert own feed replies" ON public.feed_post_replies AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Users update own feed replies" ON public.feed_post_replies;
CREATE POLICY "Users update own feed replies" ON public.feed_post_replies AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Feed posts viewable by signed in" ON public.feed_posts;
CREATE POLICY "Feed posts viewable by signed in" ON public.feed_posts AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Users delete own feed posts" ON public.feed_posts;
CREATE POLICY "Users delete own feed posts" ON public.feed_posts AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Users insert own feed posts" ON public.feed_posts;
CREATE POLICY "Users insert own feed posts" ON public.feed_posts AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Users update own feed posts" ON public.feed_posts;
CREATE POLICY "Users update own feed posts" ON public.feed_posts AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "Users can delete own logs" ON public.immersion_logs;
CREATE POLICY "Users can delete own logs" ON public.immersion_logs AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Users can insert own logs" ON public.immersion_logs;
CREATE POLICY "Users can insert own logs" ON public.immersion_logs AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Users can update own logs" ON public.immersion_logs;
CREATE POLICY "Users can update own logs" ON public.immersion_logs AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Users can view own logs" ON public.immersion_logs;
CREATE POLICY "Users can view own logs" ON public.immersion_logs AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "comments delete own" ON public.log_comments;
CREATE POLICY "comments delete own" ON public.log_comments AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
DROP POLICY IF EXISTS "comments insert own" ON public.log_comments;
CREATE POLICY "comments insert own" ON public.log_comments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "comments read" ON public.log_comments;
CREATE POLICY "comments read" ON public.log_comments AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "delete own exp claims" ON public.log_exp_claims;
CREATE POLICY "delete own exp claims" ON public.log_exp_claims AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "insert own exp claims" ON public.log_exp_claims;
CREATE POLICY "insert own exp claims" ON public.log_exp_claims AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "read own exp claims" ON public.log_exp_claims;
CREATE POLICY "read own exp claims" ON public.log_exp_claims AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "reactions delete own" ON public.log_reactions;
CREATE POLICY "reactions delete own" ON public.log_reactions AS PERMISSIVE FOR DELETE TO authenticated USING ((auth.uid() = user_id));
DROP POLICY IF EXISTS "reactions insert own" ON public.log_reactions;
CREATE POLICY "reactions insert own" ON public.log_reactions AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
DROP POLICY IF EXISTS "reactions read" ON public.log_reactions;
CREATE POLICY "reactions read" ON public.log_reactions AS PERMISSIVE FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "delete own messages" ON public.messages;
CREATE POLICY "delete own messages" ON public.messages AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = recipient_id)));
DROP POLICY IF EXISTS "mark read" ON public.messages;
CREATE POLICY "mark read" ON public.messages AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = recipient_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = recipient_id));
DROP POLICY IF EXISTS "read own messages" ON public.messages;
CREATE POLICY "read own messages" ON public.messages AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = sender_id) OR (( SELECT auth.uid() AS uid) = recipient_id)));
DROP POLICY IF EXISTS "send own messages" ON public.messages;
CREATE POLICY "send own messages" ON public.messages AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = sender_id) AND (NOT is_blocked(sender_id, recipient_id))));
DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
CREATE POLICY "Users can delete own profile" ON public.profiles AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = id));
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = id));
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = id)) WITH CHECK ((( SELECT auth.uid() AS uid) = id));
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = id));
DROP POLICY IF EXISTS "tracker_devices_delete_own" ON public.tracker_devices;
CREATE POLICY "tracker_devices_delete_own" ON public.tracker_devices AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "tracker_devices_select_own" ON public.tracker_devices;
CREATE POLICY "tracker_devices_select_own" ON public.tracker_devices AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "tracker_sessions_select_own" ON public.tracker_sessions;
CREATE POLICY "tracker_sessions_select_own" ON public.tracker_sessions AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "tracker_sessions_update_own" ON public.tracker_sessions;
CREATE POLICY "tracker_sessions_update_own" ON public.tracker_sessions AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "own blocks delete" ON public.user_blocks;
CREATE POLICY "own blocks delete" ON public.user_blocks AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = blocker_id));
DROP POLICY IF EXISTS "own blocks insert" ON public.user_blocks;
CREATE POLICY "own blocks insert" ON public.user_blocks AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = blocker_id));
DROP POLICY IF EXISTS "own blocks select" ON public.user_blocks;
CREATE POLICY "own blocks select" ON public.user_blocks AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = blocker_id));
DROP POLICY IF EXISTS "Users can delete own library state" ON public.user_library_state;
CREATE POLICY "Users can delete own library state" ON public.user_library_state AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Users can insert own library state" ON public.user_library_state;
CREATE POLICY "Users can insert own library state" ON public.user_library_state AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Users can update own library state" ON public.user_library_state;
CREATE POLICY "Users can update own library state" ON public.user_library_state AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Users can view own library state" ON public.user_library_state;
CREATE POLICY "Users can view own library state" ON public.user_library_state AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "user_tags_delete_own" ON public.user_tags;
CREATE POLICY "user_tags_delete_own" ON public.user_tags AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "user_tags_insert_own" ON public.user_tags;
CREATE POLICY "user_tags_insert_own" ON public.user_tags AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "user_tags_select_own" ON public.user_tags;
CREATE POLICY "user_tags_select_own" ON public.user_tags AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "user_tags_update_own" ON public.user_tags;
CREATE POLICY "user_tags_update_own" ON public.user_tags AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id)) WITH CHECK ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Feed media delete own folder" ON storage.objects;
CREATE POLICY "Feed media delete own folder" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'feed-media'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "Feed media public read" ON storage.objects;
CREATE POLICY "Feed media public read" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'feed-media'::text));
DROP POLICY IF EXISTS "Feed media upload own folder" ON storage.objects;
CREATE POLICY "Feed media upload own folder" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'feed-media'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "Novel library delete own" ON storage.objects;
CREATE POLICY "Novel library delete own" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "Novel library read own" ON storage.objects;
CREATE POLICY "Novel library read own" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "Novel library update own" ON storage.objects;
CREATE POLICY "Novel library update own" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) WITH CHECK (((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
DROP POLICY IF EXISTS "Novel library write own" ON storage.objects;
CREATE POLICY "Novel library write own" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'novel-library'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "avatar read" ON storage.objects;
CREATE POLICY "avatar read" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'avatars'::text));
DROP POLICY IF EXISTS "avatar upload" ON storage.objects;
CREATE POLICY "avatar upload" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'avatars'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "chat media read" ON storage.objects;
CREATE POLICY "chat media read" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'chat-media'::text));
DROP POLICY IF EXISTS "chat media upload" ON storage.objects;
CREATE POLICY "chat media upload" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'chat-media'::text) AND ((storage.foldername(name))[1] = (auth.uid())::text)));
DROP POLICY IF EXISTS "Rpc covers public read" ON storage.objects;
CREATE POLICY "Rpc covers public read" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'rpc-covers'::text));
DROP POLICY IF EXISTS "Rpc covers insert own folder" ON storage.objects;
CREATE POLICY "Rpc covers insert own folder" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'rpc-covers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
DROP POLICY IF EXISTS "Rpc covers update own folder" ON storage.objects;
CREATE POLICY "Rpc covers update own folder" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'rpc-covers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) WITH CHECK (((bucket_id = 'rpc-covers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
DROP POLICY IF EXISTS "Rpc covers delete own folder" ON storage.objects;
CREATE POLICY "Rpc covers delete own folder" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'rpc-covers'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

CREATE OR REPLACE FUNCTION public.anki_addon_sync(
  p_token text,
  p_days jsonb,
  p_streak integer DEFAULT 0
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_dev public.tracker_devices;
  v_hash text;
  v_item jsonb;
  v_date date;
  v_reviews integer;
  v_cards integer;
  v_duration integer;
  v_deck text;
  v_dedupe_key text;
  v_title text;
  v_notes text;
  v_existing_id uuid;
  v_synced integer := 0;
  v_idx integer := 0;
  v_streak integer := greatest(0, least(36500, coalesce(p_streak, 0)));
  v_user_name text;
begin
  if char_length(coalesce(btrim(p_token), '')) < 16 then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  v_hash := encode(extensions.digest(btrim(p_token), 'sha256'), 'hex');
  select * into v_dev from public.tracker_devices where token_hash = v_hash limit 1;
  if v_dev.id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_token');
  end if;

  update public.tracker_devices set last_seen_at = now() where id = v_dev.id;

  if jsonb_typeof(coalesce(p_days, '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'invalid_days');
  end if;

  for v_item in select value from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    v_idx := v_idx + 1;
    exit when v_idx > 31;

    begin
      v_date := nullif(btrim(coalesce(v_item->>'logged_date', '')), '')::date;
    exception when others then
      continue;
    end;
    if v_date is null or v_date > (current_date + 2) or v_date < (current_date - 366) then
      continue;
    end if;

    v_reviews := greatest(0, least(100000, coalesce(nullif(v_item->>'reviews', '')::integer, 0)));
    v_cards := greatest(0, least(100000, coalesce(nullif(v_item->>'new_cards', '')::integer, 0)));
    v_duration := coalesce(nullif(v_item->>'duration_minutes', '')::integer, 0);

    if v_reviews <= 0 and v_cards <= 0 and v_duration <= 0 then
      continue;
    end if;

    v_duration := greatest(1, least(1440, v_duration));
    v_deck := left(btrim(coalesce(v_item->>'deck_label', '')), 80);
    v_dedupe_key := left(btrim(coalesce(v_item->>'dedupe_key', '')), 96);
    v_title := case
      when v_deck <> '' then 'Anki: ' || v_deck
      else 'Anki Review'
    end;
    v_notes := 'Anki Add-on sync · ' || v_reviews || ' review · ' || v_cards || ' kartu baru · streak ' || v_streak || ' hari [app:anki]'
      || case when v_dedupe_key <> '' then ' [dedupe:' || v_dedupe_key || ']' else '' end;

    select id into v_existing_id
    from public.immersion_logs
    where user_id = v_dev.user_id
      and logged_date = v_date
      and category = 'study'
      and (
        (v_dedupe_key <> '' and coalesce(notes, '') like '%[dedupe:' || v_dedupe_key || ']%')
        or coalesce(notes, '') like 'Anki Add-on sync%'
        or coalesce(notes, '') like 'AnkiConnect sync%'
        or lower(title) like 'anki%'
      )
    order by created_at asc
    limit 1;

    if v_existing_id is not null then
      update public.immersion_logs
      set title = v_title,
          duration_minutes = v_duration,
          cards_mined = v_cards,
          notes = v_notes
      where id = v_existing_id;
    else
      insert into public.immersion_logs (
        user_id, title, category, duration_minutes, cards_mined, notes, logged_date
      ) values (
        v_dev.user_id, v_title, 'study', v_duration, v_cards, v_notes, v_date
      );
    end if;

    v_synced := v_synced + 1;
  end loop;

  select coalesce(nullif(btrim(p.full_name), ''), nullif(btrim(p.username), ''), 'Pelajar Philia')
    into v_user_name
  from public.profiles p
  where p.id = v_dev.user_id
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'synced_days', v_synced,
    'user_name', coalesce(v_user_name, 'Pelajar Philia'),
    'streak', v_streak,
    'synced_at', now()
  );
end;
$function$;

REVOKE ALL ON FUNCTION public.anki_addon_sync(text, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.anki_addon_sync(text, jsonb, integer) TO anon, authenticated, service_role;

-- 11. Enable Supabase Realtime on forum tables (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'feed_posts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.feed_posts;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'feed_post_replies'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.feed_post_replies;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'feed_post_reactions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.feed_post_reactions;
  END IF;
END $$;

-- 12. Self-service account deletion RPC (SECURITY DEFINER, authenticated only)
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.tracker_sessions WHERE user_id = v_uid;
  DELETE FROM public.tracker_devices WHERE user_id = v_uid;
  DELETE FROM public.reader_ai_usage WHERE user_id = v_uid;
  DELETE FROM public.user_tags WHERE user_id = v_uid;
  DELETE FROM public.user_blocks WHERE blocker_id = v_uid OR blocked_id = v_uid;
  DELETE FROM public.messages WHERE sender_id = v_uid OR recipient_id = v_uid;
  DELETE FROM public.log_reactions WHERE user_id = v_uid;
  DELETE FROM public.log_exp_claims WHERE user_id = v_uid;
  DELETE FROM public.log_comments WHERE user_id = v_uid;
  DELETE FROM public.feed_post_replies WHERE user_id = v_uid;
  DELETE FROM public.feed_post_reactions WHERE user_id = v_uid;
  DELETE FROM public.feed_post_likes WHERE user_id = v_uid;
  DELETE FROM public.feed_posts WHERE user_id = v_uid;
  DELETE FROM public.user_library_state WHERE user_id = v_uid;
  DELETE FROM public.immersion_logs WHERE user_id = v_uid;
  DELETE FROM public.profiles WHERE id = v_uid;

  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

-- 13. Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
