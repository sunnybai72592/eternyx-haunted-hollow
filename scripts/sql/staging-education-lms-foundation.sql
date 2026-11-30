-- Review-only LMS foundation. Apply only to an explicitly approved isolated staging DB.
-- Requires verified instructor grants and protected is_admin(). No exam changes.
BEGIN;
CREATE TABLE public.education_lms_courses (
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 teacher_id uuid NOT NULL REFERENCES public.teachers(id),
 title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 160),
 description text NOT NULL CHECK (char_length(description)<=1500),
 lessons jsonb NOT NULL CHECK (jsonb_typeof(lessons)='array' AND jsonb_array_length(lessons) BETWEEN 1 AND 50),
 state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','pending','published','rejected')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reviewed_by uuid REFERENCES auth.users(id),
 reviewed_at timestamptz
);
CREATE TABLE public.education_lms_enrollments (
 course_id uuid NOT NULL REFERENCES public.education_lms_courses(id),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true,
 PRIMARY KEY(course_id,user_id)
);
CREATE INDEX education_lms_enrollments_user ON public.education_lms_enrollments(user_id,course_id) WHERE active;
CREATE TABLE public.education_lms_progress (
 course_id uuid NOT NULL,
 user_id uuid NOT NULL,
 lesson_number integer NOT NULL CHECK (lesson_number BETWEEN 1 AND 50),
 completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(course_id,user_id,lesson_number),
 FOREIGN KEY(course_id,user_id) REFERENCES public.education_lms_enrollments(course_id,user_id) ON DELETE CASCADE
);
ALTER TABLE public.education_lms_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_lms_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_lms_progress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.education_lms_courses,public.education_lms_enrollments,public.education_lms_progress FROM PUBLIC,anon,authenticated,service_role;

-- Private owner resolution; no caller-supplied owner.
CREATE FUNCTION public.education_lms_teacher() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$ SELECT g.teacher_id FROM public.education_instructor_grants g JOIN public.teachers t ON t.id=g.teacher_id AND t.user_id=g.user_id WHERE g.user_id=(SELECT auth.uid()) $$;
REVOKE ALL ON FUNCTION public.education_lms_teacher() FROM PUBLIC,anon,authenticated,service_role;

-- Atomic bounded plain-text lesson authoring; immutable once created.
CREATE FUNCTION public.education_lms_create(p_title text,p_description text,p_lessons jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); lesson jsonb; new_id uuid;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 3 AND 160 OR p_description IS NULL OR char_length(p_description)>1500
 OR p_lessons IS NULL OR jsonb_typeof(p_lessons)<>'array' OR octet_length(p_lessons::text)>200000 THEN
 RAISE EXCEPTION 'Invalid course' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_lessons) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid lesson count' USING ERRCODE='22023'; END IF;
 FOR lesson IN SELECT value FROM jsonb_array_elements(p_lessons) LOOP
  IF jsonb_typeof(lesson)<>'object' THEN RAISE EXCEPTION 'Invalid lesson' USING ERRCODE='22023'; END IF;
  IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(lesson) k) IS DISTINCT FROM ARRAY['body','minutes','title']::text[]
   OR jsonb_typeof(lesson->'title') IS DISTINCT FROM 'string' OR char_length(btrim(lesson->>'title')) NOT BETWEEN 1 AND 160
   OR jsonb_typeof(lesson->'body') IS DISTINCT FROM 'string' OR char_length(btrim(lesson->>'body')) NOT BETWEEN 1 AND 10000
   OR jsonb_typeof(lesson->'minutes') IS DISTINCT FROM 'number' OR COALESCE(lesson->>'minutes','') !~ '^[0-9]{1,3}$' THEN
    RAISE EXCEPTION 'Invalid lesson fields' USING ERRCODE='22023';
  END IF;
  IF (lesson->>'minutes')::int NOT BETWEEN 1 AND 180 THEN RAISE EXCEPTION 'Invalid duration' USING ERRCODE='22023'; END IF;
 END LOOP;
 -- Serialize per-instructor creation to bound draft/course accumulation.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(teacher::text,73193));
 IF (SELECT count(*) FROM public.education_lms_courses WHERE teacher_id=teacher)>=100 THEN RAISE EXCEPTION 'Course limit' USING ERRCODE='22023'; END IF;
 INSERT INTO public.education_lms_courses(teacher_id,title,description,lessons) VALUES(teacher,btrim(p_title),p_description,p_lessons) RETURNING id INTO new_id;
 RETURN new_id;
END $$;
CREATE FUNCTION public.education_lms_owned()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher();
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'state',c.state,'lesson_count',jsonb_array_length(c.lessons)) ORDER BY c.created_at DESC,c.id) FROM public.education_lms_courses c WHERE c.teacher_id=teacher),'[]'::jsonb);
END $$;
CREATE FUNCTION public.education_lms_request(p_course uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher();
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 UPDATE public.education_lms_courses SET state='pending',reviewed_by=NULL,reviewed_at=NULL WHERE id=p_course AND teacher_id=teacher AND state='draft';
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned draft required' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;
CREATE FUNCTION public.education_lms_review_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons)) ORDER BY c.created_at,c.id) FROM (SELECT * FROM public.education_lms_courses WHERE state='pending' ORDER BY created_at,id LIMIT 100) c),'[]'::jsonb);
END $$;
-- Review content is separately scoped to a pending course and admin.
CREATE FUNCTION public.education_lms_review_content(p_course uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',id,'title',title,'description',description,'lessons',lessons) INTO result FROM public.education_lms_courses WHERE id=p_course AND state='pending';
 IF result IS NULL THEN RAISE EXCEPTION 'Pending course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION public.education_lms_review(p_course uuid,p_approve boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL THEN RAISE EXCEPTION 'Decision required' USING ERRCODE='22023'; END IF;
 UPDATE public.education_lms_courses c SET state=CASE WHEN p_approve THEN 'published' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=clock_timestamp()
 WHERE c.id=p_course AND c.state='pending' AND EXISTS(SELECT 1 FROM public.education_instructor_grants g WHERE g.teacher_id=c.teacher_id AND g.user_id<>auth.uid());
 IF NOT FOUND THEN RAISE EXCEPTION 'Independent pending review required' USING ERRCODE='42501'; END IF;
 RETURN true;
END $$;
CREATE FUNCTION public.education_lms_enroll(p_course uuid,p_student uuid,p_active boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF p_active IS NULL OR p_student IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_student)
 OR NOT EXISTS(SELECT 1 FROM public.education_lms_courses WHERE id=p_course AND state='published') THEN RAISE EXCEPTION 'Published course and learner required' USING ERRCODE='22023'; END IF;
 IF p_active THEN
  INSERT INTO public.education_lms_enrollments(course_id,user_id,active) VALUES(p_course,p_student,true) ON CONFLICT(course_id,user_id) DO UPDATE SET active=true;
 ELSE
  UPDATE public.education_lms_enrollments SET active=false WHERE course_id=p_course AND user_id=p_student;
  IF NOT FOUND THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION public.education_lms_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons),'completed_count',(SELECT count(*) FROM public.education_lms_progress p WHERE p.course_id=c.id AND p.user_id=auth.uid())) ORDER BY c.created_at DESC,c.id) FROM (SELECT c.* FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id WHERE e.user_id=auth.uid() AND e.active AND c.state='published' ORDER BY c.created_at DESC,c.id LIMIT 100) c),'[]'::jsonb);
END $$;
CREATE FUNCTION public.education_lms_open(p_course uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lessons',c.lessons,'completed',COALESCE((SELECT jsonb_agg(p.lesson_number ORDER BY p.lesson_number) FROM public.education_lms_progress p WHERE p.course_id=c.id AND p.user_id=auth.uid()),'[]'::jsonb)) INTO result
 FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id WHERE c.id=p_course AND c.state='published' AND e.user_id=auth.uid() AND e.active;
 IF result IS NULL THEN RAISE EXCEPTION 'Enrolled course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION public.education_lms_complete(p_course uuid,p_lesson integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n integer; learner uuid:=auth.uid();
BEGIN
 IF learner IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 -- Row lock serializes completion with revocation; progress survives reenrollment.
 PERFORM 1 FROM public.education_lms_enrollments WHERE course_id=p_course AND user_id=learner AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active enrollment required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_array_length(lessons) INTO n FROM public.education_lms_courses WHERE id=p_course AND state='published';
 IF n IS NULL OR p_lesson IS NULL OR p_lesson NOT BETWEEN 1 AND n THEN RAISE EXCEPTION 'Invalid lesson' USING ERRCODE='22023'; END IF;
 INSERT INTO public.education_lms_progress(course_id,user_id,lesson_number) VALUES(p_course,learner,p_lesson) ON CONFLICT DO NOTHING;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.education_lms_create(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_create(text,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_owned() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_owned() TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_request(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_request(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_review_queue() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_review_queue() TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_review_content(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_review_content(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_review(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_review(uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_enroll(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_enroll(uuid,uuid,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_catalog() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_catalog() TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_open(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_open(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_complete(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_complete(uuid,integer) TO authenticated;
COMMIT;
