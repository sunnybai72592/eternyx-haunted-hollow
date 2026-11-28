-- Rehearsal only. Do not apply to staging or production.
CREATE OR REPLACE FUNCTION public.ctf_hosted_reserve_quote(
  p_owner_id text,
  p_fence_id uuid,
  p_session_id uuid,
  p_quote_nonce text,
  p_quote_sha256 text,
  p_reserved_micro_usd bigint,
  p_quote_expires_at timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_policy public.ctf_hosted_spend_policy%ROWTYPE;
  v_count bigint;
  v_total bigint;
BEGIN
  -- The trusted host verifies the pinned Ed25519 quote signature BEFORE
  -- calling this SQL function. The database validates the bound receipt and
  -- serialized reservation. A service-role leak remains a serious risk.
  IF p_owner_id IS NULL OR p_owner_id !~ '^[a-z][a-z0-9-]{2,39}$'
     OR p_fence_id IS NULL OR p_session_id IS NULL
     OR p_quote_nonce IS NULL
     OR p_quote_nonce !~ '^[0-9a-f]{32}$'
     OR p_quote_sha256 IS NULL
     OR p_quote_sha256 !~ '^[0-9a-f]{64}$'
     OR p_reserved_micro_usd IS NULL
     OR p_reserved_micro_usd NOT BETWEEN 1 AND 100000000
     OR p_quote_expires_at IS NULL
     OR p_quote_expires_at <= v_now
     OR p_quote_expires_at > v_now + interval '5 minutes'
  THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','invalid_quote'); END IF;

  -- Use the same transaction-level coordinator fence as the existing worker
  -- claim/report path, and a row lock on the singleton spend policy.
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);
  v_now := pg_catalog.clock_timestamp();
  IF p_quote_expires_at <= v_now THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','invalid_quote'); END IF;

  PERFORM 1 FROM public.ctf_range_worker_lease
    WHERE singleton_id=1 AND owner_id=p_owner_id
      AND fence_id=p_fence_id AND expires_at>v_now FOR SHARE;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','lease_lost'); END IF;

  SELECT * INTO v_policy FROM public.ctf_hosted_spend_policy
    WHERE singleton_id=1 FOR UPDATE;
  IF NOT FOUND OR v_policy.enabled IS DISTINCT FROM true
      OR v_policy.max_single_session_micro_usd=0
      OR v_policy.max_24h_micro_usd=0
      OR v_policy.max_reservations_per_24h=0
  THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','hosted_budget_disabled'); END IF;

  -- Never "reapprove" the same quote/session. A retry cannot be used to
  -- launch multiple paid VMs using one reservation.
  IF EXISTS(SELECT 1 FROM public.ctf_hosted_spend_reservations
            WHERE session_id=p_session_id) THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','duplicate_session');
  END IF;
  IF EXISTS(SELECT 1 FROM public.ctf_hosted_spend_reservations
            WHERE quote_nonce=p_quote_nonce) THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','quote_replayed');
  END IF;

  -- A browser-supplied session UUID is NOT enough; the elected worker must
  -- own a live provisional claim. Lock the session during the reservation.
  PERFORM 1 FROM public.ctf_range_sessions
  WHERE id=p_session_id AND status='provisioning'
    AND worker_fence_id=p_fence_id
    AND expires_at>v_now
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','session_not_claimed');
  END IF;

  -- Recheck wall time after all potentially blocking row locks.
  v_now := pg_catalog.clock_timestamp();
  IF p_quote_expires_at <= v_now THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','invalid_quote'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_worker_lease
    WHERE singleton_id=1 AND owner_id=p_owner_id
      AND fence_id=p_fence_id AND expires_at>v_now
  ) THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','lease_lost'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_sessions
    WHERE id=p_session_id AND status='provisioning'
      AND worker_fence_id=p_fence_id AND expires_at>v_now
  ) THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','session_not_claimed'); END IF;
  SELECT count(*),coalesce(sum(reserved_micro_usd),0)
    INTO v_count,v_total
  FROM public.ctf_hosted_spend_reservations
  WHERE reserved_at > v_now - interval '24 hours';

  IF p_reserved_micro_usd>v_policy.max_single_session_micro_usd
     OR v_count >= v_policy.max_reservations_per_24h
     OR v_total+p_reserved_micro_usd>v_policy.max_24h_micro_usd
  THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','hosted_budget_exhausted'); END IF;

  INSERT INTO public.ctf_hosted_spend_reservations (
    session_id,quote_nonce,quote_sha256,reserved_micro_usd,
    quote_expires_at,reserved_at,owner_id,worker_fence_id
  ) VALUES (
    p_session_id,p_quote_nonce,p_quote_sha256,p_reserved_micro_usd,
    p_quote_expires_at,v_now,p_owner_id,p_fence_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok',true,'reserved_micro_usd',p_reserved_micro_usd,
    'reservationRecorded',true,
    'providerHardLimitVerified',false,
    'cloudProvisioningAllowed',false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ctf_hosted_reserve_quote(
  text,uuid,uuid,text,text,bigint,timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ctf_hosted_reserve_quote(
  text,uuid,uuid,text,text,bigint,timestamptz
) TO service_role;

