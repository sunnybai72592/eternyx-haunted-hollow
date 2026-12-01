-- Committed synthetic fixtures only in the disposable production-shaped CI database.
-- The oldest candidate contains an intentionally inconsistent cross-test answer.
BEGIN;
INSERT INTO auth.users(id) VALUES
 ('00000000-0000-4000-8000-000000000034'),
 ('00000000-0000-4000-8000-000000000035'),
 ('00000000-0000-4000-8000-000000000036');
INSERT INTO public.education_test_enrollments(test_id,user_id,enrolled_by)
 SELECT t.id,u.id,'00000000-0000-4000-8000-000000000001'
 FROM public.tests t CROSS JOIN auth.users u
 WHERE t.title='ETERNYX CI End-to-End Corrosion Exam' AND u.id IN
 ('00000000-0000-4000-8000-000000000034','00000000-0000-4000-8000-000000000035','00000000-0000-4000-8000-000000000036');
INSERT INTO public.user_attempts(id,user_id,test_id,status,start_time,end_time)
 SELECT v.attempt_id::uuid,v.user_id::uuid,t.id,'submitted',clock_timestamp()-interval '2 hours',clock_timestamp()-v.age*interval '1 minute'
 FROM public.tests t CROSS JOIN (VALUES
 ('70000000-0000-4000-8000-000000000034','00000000-0000-4000-8000-000000000034',30),
 ('70000000-0000-4000-8000-000000000035','00000000-0000-4000-8000-000000000035',20),
 ('70000000-0000-4000-8000-000000000036','00000000-0000-4000-8000-000000000036',10)
 ) v(attempt_id,user_id,age) WHERE t.title='ETERNYX CI End-to-End Corrosion Exam';
INSERT INTO public.user_answers(attempt_id,question_id,selected_option_id)
 VALUES('70000000-0000-4000-8000-000000000034','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001');
COMMIT;
