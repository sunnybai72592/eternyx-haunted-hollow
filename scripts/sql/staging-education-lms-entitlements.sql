-- REVIEW ONLY. Requires all four LMS scripts and both existing billing projections.
-- No plan grants, checkout, credit consumption or billing changes.
BEGIN;
DO $$ BEGIN
 IF to_regclass('public.billing_subscriptions') IS NULL OR to_regclass('public.polar_billing_subscriptions') IS NULL OR to_regclass('public.plan_entitlements') IS NULL THEN RAISE EXCEPTION 'Existing billing projections and entitlement policy required'; END IF;
END $$;
CREATE FUNCTION public.education_lms_entitlement()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE caller uuid:=auth.uid(); active_count bigint; provider text; plan text; expiry timestamptz; grant_enabled boolean; cost integer;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 SELECT count(*),min(s.provider),min(s.plan_id),min(s.current_period_end)
 INTO active_count,provider,plan,expiry
 FROM (
  SELECT 'stripe'::text AS provider,plan_id,current_period_end FROM public.billing_subscriptions WHERE user_id=caller AND status IN ('active','trialing')
  UNION ALL
  SELECT 'polar'::text AS provider,plan_id,current_period_end FROM public.polar_billing_subscriptions WHERE user_id=caller AND status IN ('active','trialing')
 ) s;
 IF active_count>1 THEN RETURN 'unavailable'; END IF;
 IF active_count=0 THEN plan:='free';
 ELSIF provider='polar' THEN RETURN 'sandbox_only';
 ELSIF plan IS NULL OR plan NOT IN ('premium','elite') OR expiry IS NULL OR expiry<=statement_timestamp() THEN RETURN 'unavailable';
 END IF;
 SELECT enabled,credits_per_use INTO grant_enabled,cost FROM public.plan_entitlements WHERE plan_id=plan AND feature_key='education.lms';
 IF NOT FOUND OR grant_enabled IS DISTINCT FROM true THEN RETURN 'not_entitled'; END IF;
 IF cost IS DISTINCT FROM 0 THEN RETURN 'unavailable'; END IF;
 RETURN 'allowed';
EXCEPTION WHEN undefined_table OR undefined_column OR insufficient_privilege THEN RETURN 'unavailable';
END $$;
CREATE FUNCTION public.education_lms_require_entitlement()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.education_lms_entitlement() IS DISTINCT FROM 'allowed' THEN RAISE EXCEPTION 'Current learning entitlement required' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.education_lms_entitlement(),public.education_lms_require_entitlement() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_entitlement() TO authenticated;
CREATE OR REPLACE FUNCTION public.education_lms_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons),'completed_count',(SELECT count(*) FROM public.education_lms_progress p WHERE p.course_id=c.id AND p.user_id=auth.uid())) ORDER BY c.created_at DESC,c.id) FROM (SELECT c.* FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id WHERE e.user_id=auth.uid() AND e.active AND c.state='published' ORDER BY c.created_at DESC,c.id LIMIT 100) c),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.education_lms_open(p_course uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lessons',c.lessons,'completed',COALESCE((SELECT jsonb_agg(p.lesson_number ORDER BY p.lesson_number) FROM public.education_lms_progress p WHERE p.course_id=c.id AND p.user_id=auth.uid()),'[]'::jsonb)) INTO result
 FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id WHERE c.id=p_course AND c.state='published' AND e.user_id=auth.uid() AND e.active;
 IF result IS NULL THEN RAISE EXCEPTION 'Enrolled course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.education_lms_complete(p_course uuid,p_lesson integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; learner uuid:=auth.uid();
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF learner IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 -- Row lock serializes completion with revocation; progress survives reenrollment.
 PERFORM 1 FROM public.education_lms_enrollments WHERE course_id=p_course AND user_id=learner AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active enrollment required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_array_length(lessons) INTO n FROM public.education_lms_courses WHERE id=p_course AND state='published';
 IF n IS NULL OR p_lesson IS NULL OR p_lesson NOT BETWEEN 1 AND n THEN RAISE EXCEPTION 'Invalid lesson' USING ERRCODE='22023'; END IF;
 INSERT INTO public.education_lms_progress(course_id,user_id,lesson_number) VALUES(p_course,learner,p_lesson) ON CONFLICT DO NOTHING;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.education_lms_learner_analytics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE learner uuid:=auth.uid(); today date:=(statement_timestamp() AT TIME ZONE 'UTC')::date; result jsonb;
BEGIN
 PERFORM public.education_lms_require_entitlement();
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
COMMIT;
