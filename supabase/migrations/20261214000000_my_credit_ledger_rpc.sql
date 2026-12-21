-- Read-only credit ledger for the signed-in user.
--
-- The credit_ledger table is append-only, RLS-enabled with no policies (direct
-- access is denied). This SECURITY DEFINER function is the single sanctioned
-- read path: it fences every row to auth.uid() and never accepts a caller
-- supplied user id. Mirrors get_credit_snapshot's security posture.

CREATE OR REPLACE FUNCTION public.list_my_credit_ledger(
  p_limit integer DEFAULT 50,
  p_before timestamp with time zone DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_limit integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'transaction_id', t.transaction_id,
        'transaction_type', t.transaction_type,
        'credits', t.credits,
        'balance_after', t.balance_after,
        'feature_key', t.feature_key,
        'source_key', t.source_key,
        'original_transaction_id', t.original_transaction_id,
        'created_at', t.created_at
      )
      ORDER BY t.created_at DESC, t.transaction_id DESC
    )
    FROM (
      SELECT transaction_id, transaction_type, credits, balance_after,
             feature_key, source_key, original_transaction_id, created_at
      FROM public.credit_ledger
      WHERE user_id = v_uid
        AND (p_before IS NULL OR created_at < p_before)
      ORDER BY created_at DESC, transaction_id DESC
      LIMIT v_limit
    ) t
  ), '[]'::jsonb);
END;
$$;

ALTER FUNCTION public.list_my_credit_ledger(integer, timestamp with time zone) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.list_my_credit_ledger(integer, timestamp with time zone) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_my_credit_ledger(integer, timestamp with time zone) FROM anon;
GRANT EXECUTE ON FUNCTION public.list_my_credit_ledger(integer, timestamp with time zone) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_credit_ledger(integer, timestamp with time zone) TO service_role;
