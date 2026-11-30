-- Review-only patch after five deployed LMS scripts. No data modifications.
BEGIN;
CREATE OR REPLACE FUNCTION public.education_lms_save_draft(p_course uuid,p_revision integer,p_title text,p_description text,p_lessons jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); current_revision integer; next_revision integer;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT revision INTO current_revision FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned editable draft required' USING ERRCODE='42501'; END IF;
 IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE='PT409'; END IF;
 PERFORM public.education_lms_validate_content(p_title,p_description,p_lessons);
 UPDATE public.education_lms_courses SET title=btrim(p_title),description=p_description,lessons=p_lessons,revision=revision+1 WHERE id=p_course RETURNING revision INTO next_revision;
 RETURN next_revision;
END $$;
CREATE OR REPLACE FUNCTION public.education_lms_request_revision(p_course uuid,p_revision integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE teacher uuid:=public.education_lms_teacher(); current_revision integer;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT revision INTO current_revision FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned editable draft required' USING ERRCODE='42501'; END IF;
 IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE='PT409'; END IF;
 UPDATE public.education_lms_courses SET state='pending',reviewed_by=NULL,reviewed_at=NULL WHERE id=p_course;
 RETURN true;
END $$;
COMMIT;
