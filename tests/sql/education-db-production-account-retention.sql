-- Disposable production-shaped database only, after integrated CBT and LMS tests.
BEGIN;
INSERT INTO auth.users(id) VALUES ('00000000-0000-4000-8000-000000000079');
-- Reproduce the academic cascade blocker without removing any fixture.
DO $$ BEGIN
 BEGIN
  DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000000030';
  RAISE EXCEPTION 'Finalized academic identity unexpectedly deleted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id='00000000-0000-4000-8000-000000000030') THEN RAISE EXCEPTION 'Finalized account vanished'; END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$ DECLARE id uuid; BEGIN
 FOREACH id IN ARRAY ARRAY['00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000006']::uuid[] LOOP
  IF public.education_account_deletion_preflight(id) IS DISTINCT FROM 'review_required' THEN RAISE EXCEPTION 'Academic dependency missed'; END IF;
 END LOOP;
 IF public.education_account_deletion_preflight('00000000-0000-4000-8000-000000000079') IS DISTINCT FROM 'clear' THEN RAISE EXCEPTION 'Unrelated account blocked'; END IF;
 BEGIN
  PERFORM public.education_account_deletion_preflight(NULL);
  RAISE EXCEPTION 'Missing identity accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT public.education_ci_expect_denied($q$SELECT public.education_account_deletion_preflight('00000000-0000-4000-8000-000000000030')$q$);
RESET ROLE;
DO $$ BEGIN
 IF has_function_privilege('anon','public.education_account_deletion_preflight(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous access granted'; END IF;
END $$;
ROLLBACK;
\echo PASS: finalized cascade blocked, academic dependency review, unrelated account clear, browser denied
