-- Verify the failed guarded migration preserved its legacy FK and rows.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND conname='user_attempts_user_id_fkey' AND confrelid='public.users'::regclass) OR (SELECT count(*) FROM public.user_attempts)<>2 THEN RAISE EXCEPTION 'Failed candidate changed historical state'; END IF;
END $$;
-- Remove ONLY our disposable adversarial fixture to allow a second rehearsal.
DELETE FROM public.user_attempts WHERE id='20000000-0000-4000-8000-000000000099';
