-- Synthetic production-shaped identity divergence; disposable database only.
CREATE TABLE public.users(id uuid PRIMARY KEY,email varchar NOT NULL UNIQUE,username varchar NOT NULL UNIQUE,password_hash varchar NOT NULL);
CREATE TABLE public.students(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),teacher_id uuid NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE);
ALTER TABLE public.user_attempts ADD COLUMN student_id uuid REFERENCES public.students(id) ON DELETE CASCADE;
ALTER TABLE public.user_attempts DROP CONSTRAINT user_attempts_user_id_fkey;
ALTER TABLE public.user_attempts ADD CONSTRAINT user_attempts_user_id_fkey FOREIGN KEY(user_id) REFERENCES public.users(id) ON DELETE CASCADE;
INSERT INTO public.users VALUES ('00000000-0000-4000-8000-000000000004','synthetic@example.invalid','synthetic-only','not-a-real-password');
INSERT INTO public.tests(id,title,duration_minutes) VALUES ('10000000-0000-4000-8000-000000000001','Synthetic historical test',60);
INSERT INTO public.user_attempts(id,user_id,test_id,status) VALUES ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','submitted');
CREATE TABLE public.education_ci_identity_baseline AS SELECT to_jsonb(a) AS original FROM public.user_attempts a;
DO $$ BEGIN
 BEGIN
  INSERT INTO public.user_attempts(user_id,test_id) VALUES ('00000000-0000-4000-8000-000000000005','10000000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'Legacy FK did not reproduce failure';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
-- A legacy-only owner must block the candidate rather than be silently reassigned.
INSERT INTO public.users VALUES ('00000000-0000-4000-8000-000000000099','legacy@example.invalid','legacy-only','not-a-real-password');
INSERT INTO public.user_attempts(id,user_id,test_id,status) VALUES ('20000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000099','10000000-0000-4000-8000-000000000001','submitted');
