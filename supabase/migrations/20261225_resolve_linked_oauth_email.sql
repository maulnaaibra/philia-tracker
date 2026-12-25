-- Resolves the primary account email for an already-linked OAuth identity
-- (e.g., Discord/Google linked to an account whose primary email differs).
-- Strictly restricted to service_role only.

CREATE OR REPLACE FUNCTION public.resolve_oauth_user_email(
  p_provider text,
  p_provider_id text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.resolve_oauth_user_email(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_oauth_user_email(text, text) TO service_role;
