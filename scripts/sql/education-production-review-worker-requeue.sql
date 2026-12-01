-- REVIEW ONLY. Requires the reviewed retry table and protected finalizer.
-- No automatic deployment, scheduler activation, record repair or grade edits.
BEGIN;
CREATE TABLE public.education_worker_requeue_receipts (
 attempt_id uuid PRIMARY KEY REFERENCES public.user_attempts(id) ON DELETE CASCADE,
 operator_id uuid NOT NULL,
 quarantined_at timestamptz NOT NULL,
 reason text NOT NULL CHECK(reason IN ('source_reconciled','transient_failure_reviewed')),
 requeued_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.education_worker_requeue_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.education_worker_requeue_receipts FROM PUBLIC,anon,authenticated,service_role;
-- Current database-admin membership, not a caller-supplied role or user_metadata.
-- No student identity, answers, scores, or raw error text in this bounded queue.
CREATE FUNCTION public.education_admin_worker_quarantine(p_limit integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid queue limit' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('attempt_id',x.attempt_id,'quarantined_at',x.updated_at,'requeue_available',x.available) ORDER BY x.available DESC,x.updated_at,x.attempt_id),'[]'::jsonb) INTO result
 FROM (SELECT r.attempt_id,r.updated_at,NOT EXISTS(SELECT 1 FROM public.education_worker_requeue_receipts h WHERE h.attempt_id=r.attempt_id) AS available
 FROM public.education_worker_grade_retry r
 WHERE r.quarantined ORDER BY available DESC,r.updated_at,r.attempt_id LIMIT p_limit) x;
 RETURN result;
END $fn$;
-- One supervised retry per attempt lifetime. Exact observed quarantine version
-- and explicit review reason required. Never silently reset a failure budget.
CREATE FUNCTION public.education_admin_worker_requeue(p_attempt uuid,p_quarantined_at timestamptz,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE actor uuid:=auth.uid(); a public.user_attempts%ROWTYPE; r public.education_worker_grade_retry%ROWTYPE;
BEGIN
 IF actor IS NULL OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_attempt IS NULL OR p_quarantined_at IS NULL OR p_reason IS NULL OR p_reason NOT IN ('source_reconciled','transient_failure_reviewed') THEN RAISE EXCEPTION 'Exact quarantine review required' USING ERRCODE='22023'; END IF;
 -- Match the finalizer/worker lock order, and fail fast during active processing.
 SELECT * INTO a FROM public.user_attempts WHERE id=p_attempt FOR UPDATE NOWAIT;
 IF NOT FOUND OR a.status NOT IN ('submitted','auto_submitted') OR a.end_time IS NULL OR a.score IS NOT NULL OR a.max_score IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=p_attempt)
 OR NOT EXISTS(SELECT 1 FROM public.tests t JOIN public.education_publication_requests p ON p.test_id=t.id AND p.status='approved' JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id WHERE t.id=a.test_id AND t.is_active IS TRUE AND t.is_published IS TRUE)
 THEN RAISE EXCEPTION 'Attempt not eligible for recovery' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM public.education_worker_grade_retry WHERE attempt_id=p_attempt FOR UPDATE;
 IF NOT FOUND OR r.quarantined IS DISTINCT FROM true OR r.failure_count<>5 OR r.updated_at IS DISTINCT FROM p_quarantined_at
 OR EXISTS(SELECT 1 FROM public.education_worker_requeue_receipts h WHERE h.attempt_id=p_attempt)
 THEN RAISE EXCEPTION 'Quarantine changed or recovery already used' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.education_worker_requeue_receipts(attempt_id,operator_id,quarantined_at,reason) VALUES(p_attempt,actor,p_quarantined_at,p_reason);
 UPDATE public.education_worker_grade_retry SET failure_count=4,quarantined=false,retry_after=clock_timestamp(),updated_at=clock_timestamp() WHERE attempt_id=p_attempt;
 RETURN jsonb_build_object('status','requeued','attempt_id',p_attempt,'remaining_failure_budget',1);
END $fn$;
REVOKE ALL ON FUNCTION public.education_admin_worker_quarantine(integer),public.education_admin_worker_requeue(uuid,timestamptz,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_admin_worker_quarantine(integer),public.education_admin_worker_requeue(uuid,timestamptz,text) TO authenticated;
COMMIT;
