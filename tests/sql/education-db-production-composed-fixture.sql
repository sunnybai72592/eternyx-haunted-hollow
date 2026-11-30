-- Disposable PostgreSQL only. Model audited historical production drift, never copy real data.
ALTER TABLE public.tests ALTER COLUMN title TYPE varchar, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE public.teachers ALTER COLUMN name TYPE varchar, ADD COLUMN email varchar, ADD COLUMN institution varchar, ADD COLUMN updated_at timestamptz DEFAULT now();
ALTER TABLE public.questions ALTER COLUMN question_type TYPE varchar, ALTER COLUMN test_id DROP NOT NULL, ADD COLUMN created_at timestamptz DEFAULT now(), ADD UNIQUE(test_id,order_index);
ALTER TABLE public.options ALTER COLUMN question_id DROP NOT NULL, ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE public.user_attempts ALTER COLUMN status TYPE varchar, ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE public.user_answers ALTER COLUMN attempt_id DROP NOT NULL, ALTER COLUMN question_id DROP NOT NULL, ADD COLUMN created_at timestamptz DEFAULT now();
ALTER TABLE public.tests DROP CONSTRAINT tests_teacher_id_fkey;
ALTER TABLE public.tests ADD CONSTRAINT tests_teacher_id_fkey FOREIGN KEY(teacher_id) REFERENCES public.teachers(id) ON DELETE CASCADE;
ALTER TABLE public.user_attempts DROP CONSTRAINT user_attempts_test_id_fkey;
ALTER TABLE public.user_attempts ADD CONSTRAINT user_attempts_test_id_fkey FOREIGN KEY(test_id) REFERENCES public.tests(id) ON DELETE CASCADE;
ALTER TABLE public.user_answers DROP CONSTRAINT user_answers_selected_option_id_fkey;
ALTER TABLE public.user_answers ADD CONSTRAINT user_answers_selected_option_id_fkey FOREIGN KEY(selected_option_id) REFERENCES public.options(id) ON DELETE SET NULL;
ALTER TABLE public.students ADD COLUMN student_id_code varchar NOT NULL UNIQUE, ADD COLUMN full_name varchar NOT NULL;
CREATE FUNCTION public.update_updated_at_column() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=now(); RETURN NEW; END $$;
CREATE TRIGGER update_teachers_updated_at BEFORE UPDATE ON public.teachers FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_tests_updated_at BEFORE UPDATE ON public.tests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Teachers can read their own record" ON public.teachers FOR SELECT USING(auth.uid()=user_id);
CREATE POLICY "Teachers can update their own record" ON public.teachers FOR UPDATE USING(auth.uid()=user_id) WITH CHECK(auth.uid()=user_id);
CREATE POLICY "Teachers can create tests" ON public.tests FOR INSERT WITH CHECK(teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid()));
CREATE POLICY "Teachers can delete their own tests" ON public.tests FOR DELETE USING(teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid()));
CREATE POLICY "Teachers can read their own tests" ON public.tests FOR SELECT USING(teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid()) OR is_published=true);
CREATE POLICY "Teachers can update their own tests" ON public.tests FOR UPDATE USING(teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid()));
CREATE POLICY "Teachers can create questions for their tests" ON public.questions FOR INSERT WITH CHECK(test_id IN(SELECT id FROM public.tests WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())));
CREATE POLICY "Teachers can delete questions for their tests" ON public.questions FOR DELETE USING(test_id IN(SELECT id FROM public.tests WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())));
CREATE POLICY "Teachers can read questions for their tests" ON public.questions FOR SELECT USING(test_id IN(SELECT id FROM public.tests WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())));
CREATE POLICY "Teachers can update questions for their tests" ON public.questions FOR UPDATE USING(test_id IN(SELECT id FROM public.tests WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid()))) WITH CHECK(test_id IN(SELECT id FROM public.tests WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())));
CREATE POLICY "Students can create attempts" ON public.user_attempts FOR INSERT WITH CHECK(student_id IN(SELECT id FROM public.students WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())));
CREATE POLICY "Students can read their own attempts" ON public.user_attempts FOR SELECT USING(student_id IN(SELECT id FROM public.students WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())) OR user_id=auth.uid());
CREATE POLICY "Students can update their own attempts" ON public.user_attempts FOR UPDATE USING(student_id IN(SELECT id FROM public.students WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())) OR user_id=auth.uid()) WITH CHECK(student_id IN(SELECT id FROM public.students WHERE teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid())) OR user_id=auth.uid());
GRANT ALL ON public.teachers,public.tests,public.questions,public.options,public.user_attempts,public.user_answers TO anon,authenticated;
GRANT SELECT ON public.students TO authenticated;
CREATE POLICY "CI synthetic legacy student read" ON public.students FOR SELECT TO authenticated USING(teacher_id IN(SELECT id FROM public.teachers WHERE user_id=auth.uid()));
-- A synthetic column-level grant on a production-specific column tests residual grant cleanup.
GRANT UPDATE(student_id) ON public.user_attempts TO authenticated;
GRANT SELECT(access_password_hash) ON public.tests TO anon,authenticated;
INSERT INTO public.students(id,teacher_id,student_id_code,full_name)
SELECT '30000000-0000-4000-8000-000000000001',id,'CI-HISTORICAL','Synthetic learner' FROM public.teachers WHERE user_id='00000000-0000-4000-8000-000000000006';
UPDATE public.tests SET is_active=true,is_published=true,teacher_id=(SELECT id FROM public.teachers WHERE user_id='00000000-0000-4000-8000-000000000006'),access_password_hash='synthetic-not-a-real-hash' WHERE id='10000000-0000-4000-8000-000000000001';
UPDATE public.user_attempts SET student_id='30000000-0000-4000-8000-000000000001',score=1,max_score=1 WHERE id='20000000-0000-4000-8000-000000000001';
INSERT INTO public.questions(id,test_id,question_text,question_type,points,order_index) VALUES('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Synthetic historical question','multiple_choice',1,1);
INSERT INTO public.options(id,question_id,option_text,is_correct) VALUES('50000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','Synthetic correct option',true);
INSERT INTO public.user_answers(id,attempt_id,question_id,selected_option_id,is_correct,points_awarded) VALUES('60000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',true,1);
CREATE TABLE public.education_ci_upgrade_baseline AS SELECT jsonb_build_object(
 'test',(SELECT to_jsonb(t) FROM public.tests t WHERE id='10000000-0000-4000-8000-000000000001'),
 'attempt',(SELECT to_jsonb(a) FROM public.user_attempts a WHERE id='20000000-0000-4000-8000-000000000001'),
 'question',(SELECT to_jsonb(q) FROM public.questions q WHERE id='40000000-0000-4000-8000-000000000001'),
 'option',(SELECT to_jsonb(o) FROM public.options o WHERE id='50000000-0000-4000-8000-000000000001'),
 'answer',(SELECT to_jsonb(a) FROM public.user_answers a WHERE id='60000000-0000-4000-8000-000000000001'),
 'student',(SELECT to_jsonb(s) FROM public.students s WHERE id='30000000-0000-4000-8000-000000000001')
) AS receipt;
