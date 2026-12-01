-- REVIEW ONLY; separate from the 17-source atomic candidate.
BEGIN;
-- Database clock, bounded batch, row locking shared with the learner save/submit RPCs.
CREATE FUNCTION public.education_worker_expire(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE n integer;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 WITH due AS (
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE a.status='in_progress' AND a.start_time IS NOT NULL AND a.end_time IS NULL
 AND a.score IS NULL AND a.max_score IS NULL
 AND t.is_active IS TRUE AND t.is_published IS TRUE AND t.duration_minutes BETWEEN 1 AND 1440
 AND a.start_time+t.duration_minutes*interval '1 minute'<=statement_timestamp()
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 ORDER BY a.start_time+t.duration_minutes*interval '1 minute',a.id
 LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.user_attempts a SET status='auto_submitted',end_time=clock_timestamp()
 FROM due WHERE a.id=due.id AND a.status='in_progress';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $fn$;
-- Pending written reviews must not occupy every slot in the retry queue.
-- The finalizer rechecks authorization and all grade invariants under its own lock.
CREATE FUNCTION public.education_worker_grade_candidates(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(x.id ORDER BY x.end_time,x.id),'[]'::jsonb) INTO result FROM (
 SELECT a.id,a.end_time FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 AND a.score IS NULL AND a.max_score IS NULL AND t.is_active IS TRUE AND t.is_published IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=t.id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=t.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points))
 ORDER BY a.end_time,a.id LIMIT p_limit
 ) x;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.education_worker_expire(integer),public.education_worker_grade_candidates(integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_worker_expire(integer),public.education_worker_grade_candidates(integer) TO service_role;
COMMIT;
