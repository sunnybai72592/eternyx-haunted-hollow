-- Disposable DB only. All data rolled back.
BEGIN;
INSERT INTO auth.users(id) VALUES ('00000000-0000-4000-8000-0000000000a1'),('00000000-0000-4000-8000-0000000000a2'),('00000000-0000-4000-8000-0000000000a3');
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
SELECT set_config('lms.analytics.course',public.education_lms_create('Analytics test','','[{"title":"One","body":"Read","minutes":10},{"title":"Two","body":"Practice","minutes":20}]'::jsonb)::text,true);
SELECT public.education_lms_request_revision(current_setting('lms.analytics.course')::uuid,1);
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_instructor_analytics(current_setting('lms.analytics.course')::uuid)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_review(current_setting('lms.analytics.course')::uuid,true);
SELECT public.education_lms_enroll(current_setting('lms.analytics.course')::uuid,'00000000-0000-4000-8000-000000000004',true);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
SELECT public.education_lms_complete(current_setting('lms.analytics.course')::uuid,1);
SELECT public.education_lms_complete(current_setting('lms.analytics.course')::uuid,1);
DO $$ DECLARE a jsonb:=public.education_lms_learner_analytics(); BEGIN
 IF a->>'active_courses'<>'1' OR a->>'total_lessons'<>'2' OR a->>'completed_lessons'<>'1' OR a->>'completed_courses'<>'0' OR jsonb_array_length(a->'daily')<>30 OR (a->'daily'->29->>'completed')<>'1' THEN RAISE EXCEPTION 'Learner analytics incorrect'; END IF;
END $$;
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_instructor_analytics(current_setting('lms.analytics.course')::uuid)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000005';
DO $$ BEGIN IF public.education_lms_learner_analytics()->>'completed_lessons'<>'0' THEN RAISE EXCEPTION 'Foreign completion leaked'; END IF; END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000003';
SELECT public.education_ci_expect_denied($q$SELECT public.education_lms_instructor_analytics(current_setting('lms.analytics.course')::uuid)$q$);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
DO $$ DECLARE a jsonb:=public.education_lms_instructor_analytics(current_setting('lms.analytics.course')::uuid); BEGIN
 IF a->>'active_learners'<>'1' OR a->'completed_lessons' IS DISTINCT FROM 'null'::jsonb OR a->'completed_learners' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Small cohort exposed'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_enroll(current_setting('lms.analytics.course')::uuid,x,true) FROM unnest(ARRAY['00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-0000000000a1','00000000-0000-4000-8000-0000000000a2','00000000-0000-4000-8000-0000000000a3']::uuid[]) x;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
SELECT public.education_lms_complete(current_setting('lms.analytics.course')::uuid,2);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
DO $$ DECLARE a jsonb:=public.education_lms_instructor_analytics(current_setting('lms.analytics.course')::uuid); BEGIN
 IF a->>'active_learners'<>'5' OR a->>'completed_lessons'<>'2' OR a->>'completed_learners'<>'1' THEN RAISE EXCEPTION 'Cohort totals incorrect'; END IF;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
SELECT public.education_lms_enroll(current_setting('lms.analytics.course')::uuid,'00000000-0000-4000-8000-000000000004',false);
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000004';
DO $$ BEGIN IF public.education_lms_learner_analytics()->>'completed_lessons'<>'0' THEN RAISE EXCEPTION 'Revoked progress visible'; END IF; END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
DO $$ BEGIN IF public.education_lms_instructor_analytics(current_setting('lms.analytics.course')::uuid)->'completed_lessons' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Revoked cohort not suppressed'; END IF; END $$;
RESET ROLE;
DO $$ BEGIN IF has_function_privilege('anon','public.education_lms_learner_analytics()','EXECUTE') OR has_function_privilege('anon','public.education_lms_instructor_analytics(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous analytics grant'; END IF; END $$;
ROLLBACK;
\echo PASS: LMS learner analytics, owner-only cohorts, suppression, idempotence and revocation
