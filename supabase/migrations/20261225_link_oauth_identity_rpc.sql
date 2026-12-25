-- Links a verified Google or Discord OAuth identity to an existing Supabase user
-- without calling the legacy supabase.co redirect flow.
-- Strictly restricted to service_role only.

CREATE OR REPLACE FUNCTION public.link_oauth_identity(
  p_user_id uuid,
  p_provider text,
  p_provider_id text,
  p_identity_data jsonb
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.link_oauth_identity(uuid, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_oauth_identity(uuid, text, text, jsonb) TO service_role;
