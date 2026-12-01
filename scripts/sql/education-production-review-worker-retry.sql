-- REVIEW ONLY. Requires #999's worker and the immutable finalizer.
-- Do not apply automatically. No policy grants, schedule or provider activation.
BEGIN;
CREATE TABLE public.education_worker_grade_retry (
 attempt_id uuid PRIMARY KEY REFERENCES public.user_attempts(id) ON DELETE CASCADE,
 failure_count integer NOT NULL CHECK(failure_count BETWEEN 0 AND 5),
 retry_after timestamptz,
 quarantined boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((quarantined AND failure_count=5 AND retry_after IS NULL) OR (NOT quarantined AND failure_count<5 AND retry_after IS NOT NULL))
);
ALTER TABLE public.education_worker_grade_retry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.education_worker_grade_retry FROM PUBLIC,anon,authenticated,service_role;
-- A bounded batch holds attempt locks until grade and retry state commit together.
-- No external lease, raw error, answer content, or identity in the response.
CREATE FUNCTION public.education_worker_grade_batch(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE candidate record; state public.education_worker_grade_retry%ROWTYPE;
 receipt jsonb; failures integer; processed integer:=0; graded integer:=0;
 pending integer:=0; failed integer:=0; quarantined_count integer:=0;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 FOR candidate IN
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 LEFT JOIN public.education_worker_grade_retry retry ON retry.attempt_id=a.id
 WHERE coalesce(retry.quarantined,false)=false AND (retry.retry_after IS NULL OR retry.retry_after<=statement_timestamp())
 AND a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 AND a.score IS NULL AND a.max_score IS NULL AND t.is_active IS TRUE AND t.is_published IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=t.id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=t.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points))

 ORDER BY a.end_time,a.id LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 LOOP
  -- Read current retry state again after acquiring the parent lock.
  SELECT * INTO state FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
  IF FOUND AND (state.quarantined OR state.retry_after>clock_timestamp()) THEN CONTINUE; END IF;
  failures:=coalesce(state.failure_count,0);
  processed:=processed+1;
  BEGIN
   receipt:=public.education_finalize_cbt_grade(candidate.id);
   IF receipt->>'attempt_id' IS DISTINCT FROM candidate.id::text THEN RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
   IF receipt->>'status' IN ('finalized','already_finalized') AND (receipt->>'pending_manual_review')::integer=0
     AND (receipt->>'score')::integer BETWEEN 0 AND (receipt->>'max_score')::integer
     AND (receipt->>'max_score')::integer BETWEEN 0 AND 100000 THEN
    DELETE FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
    graded:=graded+1;
   ELSIF receipt->>'status'='pending_review' AND receipt->'score'='null'::jsonb AND receipt->'max_score'='null'::jsonb
     AND (receipt->>'pending_manual_review')::integer>0 THEN
    INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
    VALUES(candidate.id,failures,clock_timestamp()+interval '1 minute',false)
    ON CONFLICT(attempt_id) DO UPDATE SET retry_after=excluded.retry_after,updated_at=clock_timestamp();
    pending:=pending+1;
   ELSE RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
  EXCEPTION WHEN OTHERS THEN
   -- The per-attempt subtransaction undoes any partial grade before recording
   -- a retry. Five failures quarantine for separately approved reconciliation.
   failures:=least(failures+1,5);
   INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
   VALUES(candidate.id,failures,CASE WHEN failures=5 THEN NULL ELSE clock_timestamp()+interval '1 minute'*(1 << (failures-1)) END,failures=5)
   ON CONFLICT(attempt_id) DO UPDATE SET failure_count=excluded.failure_count,retry_after=excluded.retry_after,quarantined=excluded.quarantined,updated_at=clock_timestamp();
   failed:=failed+1;
   IF failures=5 THEN quarantined_count:=quarantined_count+1; END IF;
  END;
 END LOOP;
 RETURN jsonb_build_object('processed',processed,'graded',graded,'pending',pending,'failed',failed,'quarantined',quarantined_count);
END $fn$;
REVOKE ALL ON FUNCTION public.education_worker_grade_batch(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_worker_grade_batch(integer) TO service_role;
COMMIT;
