-- Review-only LMS administrator read surface. Apply after LMS foundation to approved staging only.
BEGIN;
-- Stable bounded cursor, no instructor/user identifiers or lesson bodies in lists.
CREATE FUNCTION public.education_lms_admin_published(p_after uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons)) ORDER BY c.id)
 FROM (SELECT id,title,description,lessons FROM public.education_lms_courses WHERE state='published' AND (p_after IS NULL OR id>p_after) ORDER BY id LIMIT 50) c),'[]'::jsonb);
END $$;
-- Exact known account lookup only. No email lookup, directory enumeration or private response content.
CREATE FUNCTION public.education_lms_admin_enrollment(p_course uuid,p_student uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF p_student IS NULL OR NOT EXISTS(SELECT 1 FROM public.education_lms_courses WHERE id=p_course AND state='published') THEN RAISE EXCEPTION 'Published course and learner ID required' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('course_id',p_course,'student_id',p_student,'state',CASE WHEN e.active THEN 'active' ELSE 'revoked' END,'completed_count',(SELECT count(*) FROM public.education_lms_progress p WHERE p.course_id=p_course AND p.user_id=p_student))
 INTO result FROM public.education_lms_enrollments e WHERE e.course_id=p_course AND e.user_id=p_student;
 RETURN COALESCE(result,jsonb_build_object('course_id',p_course,'student_id',p_student,'state','not_enrolled','completed_count',0));
END $$;
REVOKE ALL ON FUNCTION public.education_lms_admin_published(uuid),public.education_lms_admin_enrollment(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_admin_published(uuid),public.education_lms_admin_enrollment(uuid,uuid) TO authenticated;
COMMIT;
