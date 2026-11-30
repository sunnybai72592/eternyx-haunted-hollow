DO $$ BEGIN
 IF (SELECT to_jsonb(a) FROM public.user_attempts a WHERE id='20000000-0000-4000-8000-000000000001') IS DISTINCT FROM (SELECT original FROM public.education_ci_identity_baseline)
 OR (SELECT count(*) FROM public.users)<>2 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND conname='user_attempts_student_id_fkey' AND confrelid='public.students'::regclass)
 THEN RAISE EXCEPTION 'Historical row or unrelated identity objects changed'; END IF;
END $$;
INSERT INTO public.user_attempts(user_id,test_id) VALUES ('00000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001');
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.users WHERE id='00000000-0000-4000-8000-000000000005') THEN RAISE EXCEPTION 'Fake legacy account created'; END IF;
 BEGIN INSERT INTO public.user_attempts(user_id,test_id) VALUES ('00000000-0000-4000-8000-000000000098','10000000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'Non-authenticated owner accepted'; EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN INSERT INTO public.user_attempts(user_id,test_id) VALUES ('00000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'Duplicate attempt accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;
\echo PASS: Auth-only student, guarded orphan refusal, existing row preservation, unrelated FK and no-retake uniqueness
