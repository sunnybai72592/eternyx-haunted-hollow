-- Review-only. Apply after revisioned LMS foundation to separately approved staging.
BEGIN;
CREATE FUNCTION public.education_lms_learner_analytics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE learner uuid:=auth.uid(); today date:=(statement_timestamp() AT TIME ZONE 'UTC')::date; result jsonb;
BEGIN
 IF learner IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 WITH active AS (
  SELECT c.id,jsonb_array_length(c.lessons) AS total
  FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id
  WHERE e.user_id=learner AND e.active AND c.state='published'
 ), completions AS (
  SELECT p.course_id,p.completed_at FROM public.education_lms_progress p JOIN active a ON a.id=p.course_id WHERE p.user_id=learner
 ), per_course AS (
  SELECT a.id,a.total,count(p.course_id) AS done FROM active a LEFT JOIN completions p ON p.course_id=a.id GROUP BY a.id,a.total
 ), recent AS (
  SELECT (completed_at AT TIME ZONE 'UTC')::date AS day,count(*) AS done FROM completions
  WHERE completed_at >= ((today-29)::timestamp AT TIME ZONE 'UTC')
    AND completed_at < ((today+1)::timestamp AT TIME ZONE 'UTC') GROUP BY 1
 )
 SELECT jsonb_build_object(
  'active_courses',(SELECT count(*) FROM per_course),
  'completed_courses',(SELECT count(*) FROM per_course WHERE done=total),
  'total_lessons',(SELECT COALESCE(sum(total),0) FROM per_course),
  'completed_lessons',(SELECT COALESCE(sum(done),0) FROM per_course),
  'through_utc',today,
  'daily',(SELECT jsonb_agg(jsonb_build_object('day',today-i,'completed',COALESCE(r.done,0)) ORDER BY i DESC)
    FROM generate_series(0,29) i LEFT JOIN recent r ON r.day=today-i)
 ) INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.education_lms_instructor_analytics(p_course uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); total integer; cohort bigint; finished bigint; done bigint;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_array_length(c.lessons) INTO total FROM public.education_lms_courses c
 WHERE c.id=p_course AND c.teacher_id=teacher AND c.state='published';
 IF total IS NULL THEN RAISE EXCEPTION 'Owned published course required' USING ERRCODE='42501'; END IF;
 WITH per_learner AS (
  SELECT e.user_id,count(p.lesson_number) AS completed FROM public.education_lms_enrollments e
  LEFT JOIN public.education_lms_progress p ON p.course_id=e.course_id AND p.user_id=e.user_id
  WHERE e.course_id=p_course AND e.active GROUP BY e.user_id
 )
 SELECT count(*),count(*) FILTER (WHERE completed=total),COALESCE(sum(completed),0)
 INTO cohort,finished,done FROM per_learner;
 -- Fixed cohort only, no filters or per-person breakdown; small groups withhold progress.
 RETURN jsonb_build_object('course_id',p_course,'lesson_count',total,'active_learners',cohort,
 'completed_learners',CASE WHEN cohort>=5 THEN finished ELSE NULL END,
 'completed_lessons',CASE WHEN cohort>=5 THEN done ELSE NULL END);
END $$;
REVOKE ALL ON FUNCTION public.education_lms_learner_analytics(),public.education_lms_instructor_analytics(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_learner_analytics(),public.education_lms_instructor_analytics(uuid) TO authenticated;
COMMIT;
