-- REVIEW ONLY; never auto-apply. Requires the exact staged protected RPC upgrade.
-- Reconcile known historical production policies and table/column privileges.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $guard$ BEGIN
 IF to_regprocedure('public.education_student_can_read_questions(uuid)') IS NULL
 OR to_regprocedure('public.education_student_verified_result(uuid)') IS NULL
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND conname='user_attempts_user_id_fkey' AND confrelid='auth.users'::regclass AND convalidated)
 THEN RAISE EXCEPTION 'Protected Education prerequisites missing'; END IF;
END $guard$;
-- Drop the audited legacy teacher and student policies that can bypass the new role gates.
DROP POLICY IF EXISTS "Teachers can create tests" ON public.tests;
DROP POLICY IF EXISTS "Teachers can delete their own tests" ON public.tests;
DROP POLICY IF EXISTS "Teachers can read their own tests" ON public.tests;
DROP POLICY IF EXISTS "Teachers can update their own tests" ON public.tests;
DROP POLICY IF EXISTS "Teachers can create questions for their tests" ON public.questions;
DROP POLICY IF EXISTS "Teachers can delete questions for their tests" ON public.questions;
DROP POLICY IF EXISTS "Teachers can read questions for their tests" ON public.questions;
DROP POLICY IF EXISTS "Teachers can update questions for their tests" ON public.questions;
DROP POLICY IF EXISTS "Students can create attempts" ON public.user_attempts;
DROP POLICY IF EXISTS "Students can read their own attempts" ON public.user_attempts;
DROP POLICY IF EXISTS "Students can update their own attempts" ON public.user_attempts;
-- Revoke all table privileges including TRUNCATE, and EVERY existing column grant,
-- including legacy production-only columns, before granting the minimal staged read contract.
DO $acl$ DECLARE t text; cols text; BEGIN
 FOREACH t IN ARRAY ARRAY['teachers','tests','questions','options','user_attempts','user_answers'] LOOP
  SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) INTO cols FROM pg_attribute WHERE attrelid=to_regclass('public.'||t) AND attnum>0 AND NOT attisdropped;
  IF cols IS NULL THEN RAISE EXCEPTION 'Education table missing'; END IF;
  EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM PUBLIC,anon,authenticated',cols,t);
 END LOOP;
END $acl$;
GRANT SELECT(id,title,description,duration_minutes,teacher_id,is_active,is_published,created_at) ON public.tests TO authenticated;
GRANT SELECT(id,test_id,question_text,question_type,points,order_index) ON public.questions TO authenticated;
GRANT SELECT(id,question_id,option_text) ON public.options TO authenticated;
GRANT SELECT(id,user_id,test_id,start_time,end_time,status,score,max_score,is_mobile_locked) ON public.user_attempts TO authenticated;
GRANT SELECT(id,attempt_id,question_id,selected_option_id,short_answer_text,is_correct,points_awarded) ON public.user_answers TO authenticated;
-- Instructor management goes through verified RPCs; no direct teacher-table access.
COMMIT;
