-- REVIEW ONLY. Separate from the 17-source approved-shape candidate.
-- Service-only, read-only advisory preflight before irreversible storage cleanup.
-- Deliberately blocks academic participation pending explicit retention/erasure review.
BEGIN;
CREATE FUNCTION public.education_account_deletion_preflight(p_user uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF p_user IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user) THEN
  RAISE EXCEPTION 'Account review unavailable' USING ERRCODE='22023';
 END IF;
 IF EXISTS(SELECT 1 FROM public.user_attempts a WHERE a.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.teachers t WHERE t.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.education_instructor_grants g WHERE g.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.education_test_enrollments e WHERE e.user_id=p_user OR e.enrolled_by=p_user)
 OR EXISTS(SELECT 1 FROM public.education_publication_requests r WHERE r.reviewed_by=p_user)
 OR EXISTS(SELECT 1 FROM public.education_written_reviews r WHERE r.reviewer_user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.education_lms_courses c WHERE c.reviewed_by=p_user)
 OR EXISTS(SELECT 1 FROM public.education_lms_enrollments e WHERE e.user_id=p_user)
 OR EXISTS(SELECT 1 FROM public.education_lms_progress p WHERE p.user_id=p_user)
 THEN RETURN 'review_required'; END IF;
 RETURN 'clear';
END $fn$;
REVOKE ALL ON FUNCTION public.education_account_deletion_preflight(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.education_account_deletion_preflight(uuid) TO service_role;
COMMIT;
