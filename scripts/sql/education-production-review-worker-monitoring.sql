-- REVIEW ONLY: apply after protected worker, retry and requeue candidates.
-- Aggregate-only health report. No worker call, grade writes or scheduling.
BEGIN;
CREATE FUNCTION public.education_admin_worker_health()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE report jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 WITH eligible AS (
 SELECT a.id,a.status,a.start_time,a.end_time,t.duration_minutes,t.id AS test_id,t.teacher_id
 FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests p ON p.test_id=t.id AND p.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE t.is_active IS TRUE AND t.is_published IS TRUE
 AND a.score IS NULL AND a.max_score IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 ), submitted AS (
 SELECT a.id,coalesce(r.quarantined,false) AS quarantined,r.retry_after,
 EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=a.test_id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=a.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points)) AS pending
 FROM eligible a LEFT JOIN public.education_worker_grade_retry r ON r.attempt_id=a.id
 WHERE a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 ), totals AS (
 SELECT count(*) FILTER(WHERE NOT quarantined AND NOT pending AND (retry_after IS NULL OR retry_after<=statement_timestamp())) AS ready,
 count(*) FILTER(WHERE NOT quarantined AND pending) AS pending_review,
 count(*) FILTER(WHERE NOT quarantined AND NOT pending AND retry_after>statement_timestamp()) AS cooling,
 count(*) FILTER(WHERE quarantined) AS quarantined
 FROM submitted
 )
 SELECT jsonb_build_object(
 'schema',1,
 'expired_due',(SELECT count(*) FROM eligible WHERE status='in_progress' AND start_time IS NOT NULL AND end_time IS NULL AND duration_minutes BETWEEN 1 AND 1440 AND start_time+duration_minutes*interval '1 minute'<=statement_timestamp()),
 'ready',ready,'pending_review',pending_review,'cooling',cooling,'quarantined',quarantined,
 'quarantined_total',(SELECT count(*) FROM public.education_worker_grade_retry WHERE quarantined),
 'requeue_receipts',(SELECT count(*) FROM public.education_worker_requeue_receipts),
 'empty_execution_gate',ready=0 AND NOT EXISTS(SELECT 1 FROM eligible WHERE status='in_progress' AND start_time IS NOT NULL AND end_time IS NULL AND duration_minutes BETWEEN 1 AND 1440 AND start_time+duration_minutes*interval '1 minute'<=statement_timestamp())
 ) INTO report FROM totals;
 RETURN report;
END $fn$;
REVOKE ALL ON FUNCTION public.education_admin_worker_health() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_admin_worker_health() TO authenticated;
COMMIT;
