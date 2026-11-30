-- Review-only. Apply after LMS foundation and admin SQL to approved staging only.
BEGIN;
ALTER TABLE public.education_lms_courses ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision BETWEEN 1 AND 1000000);
-- Share exact validation between creation and editing, not two diverging contracts.
CREATE FUNCTION public.education_lms_validate_content(p_title text,p_description text,p_lessons jsonb)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE lesson jsonb;
BEGIN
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

END $$;
REVOKE ALL ON FUNCTION public.education_lms_validate_content(text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.education_lms_create(p_title text,p_description text,p_lessons jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); new_id uuid;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 PERFORM public.education_lms_validate_content(p_title,p_description,p_lessons);
 -- Serialize per-instructor creation to bound draft/course accumulation.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(teacher::text,73193));
 IF (SELECT count(*) FROM public.education_lms_courses WHERE teacher_id=teacher)>=100 THEN RAISE EXCEPTION 'Course limit' USING ERRCODE='22023'; END IF;
 INSERT INTO public.education_lms_courses(teacher_id,title,description,lessons) VALUES(teacher,btrim(p_title),p_description,p_lessons) RETURNING id INTO new_id;
 RETURN new_id;
END $$;

-- Only owned draft or rejected content may be recovered. Rejected records
-- are read-only; a corrected submission is a distinct new course.
CREATE FUNCTION public.education_lms_load_draft(p_course uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); result jsonb;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',id,'title',title,'description',description,'lessons',lessons,'revision',revision,'state',state)
 INTO result FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state IN ('draft','rejected');
 IF result IS NULL THEN RAISE EXCEPTION 'Owned private course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $$;
CREATE FUNCTION public.education_lms_save_draft(p_course uuid,p_revision integer,p_title text,p_description text,p_lessons jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); current_revision integer; next_revision integer;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT revision INTO current_revision FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned editable draft required' USING ERRCODE='42501'; END IF;
 IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE='40001'; END IF;
 PERFORM public.education_lms_validate_content(p_title,p_description,p_lessons);
 UPDATE public.education_lms_courses SET title=btrim(p_title),description=p_description,lessons=p_lessons,revision=revision+1 WHERE id=p_course RETURNING revision INTO next_revision;
 RETURN next_revision;
END $$;
CREATE FUNCTION public.education_lms_request_revision(p_course uuid,p_revision integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); current_revision integer;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT revision INTO current_revision FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned editable draft required' USING ERRCODE='42501'; END IF;
 IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE='40001'; END IF;
 UPDATE public.education_lms_courses SET state='pending',reviewed_by=NULL,reviewed_at=NULL WHERE id=p_course;
 RETURN true;
END $$;
-- Retire the unversioned request at the API boundary; old callers fail closed.
REVOKE EXECUTE ON FUNCTION public.education_lms_request(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.education_lms_load_draft(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_load_draft(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_save_draft(uuid,integer,text,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_save_draft(uuid,integer,text,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.education_lms_request_revision(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_lms_request_revision(uuid,integer) TO authenticated;
COMMIT;
