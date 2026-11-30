-- REVIEW CANDIDATE ONLY. Never an automatic migration.
-- Rehearsal in isolated PostgreSQL; production requires separate explicit approval.
-- Replace only the historical user_attempts.user_id FK, not legacy users/students.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
LOCK TABLE public.user_attempts IN ACCESS EXCLUSIVE MODE;
DO $guard$
DECLARE col smallint;
BEGIN
 SELECT attnum INTO col FROM pg_attribute WHERE attrelid='public.user_attempts'::regclass AND attname='user_id' AND NOT attisdropped AND atttypid='uuid'::regtype;
 IF col IS NULL OR (SELECT count(*) FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND contype='f' AND conkey=ARRAY[col])<>1
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND conname='user_attempts_user_id_fkey' AND contype='f' AND conkey=ARRAY[col] AND confrelid='public.users'::regclass AND convalidated AND confdeltype='c')
 OR EXISTS(SELECT 1 FROM public.user_attempts a WHERE a.user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=a.user_id))
 THEN RAISE EXCEPTION 'Historical identity compatibility guard failed'; END IF;
END $guard$;
ALTER TABLE public.user_attempts DROP CONSTRAINT user_attempts_user_id_fkey;
ALTER TABLE public.user_attempts ADD CONSTRAINT user_attempts_user_id_fkey FOREIGN KEY(user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
DO $verify$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.user_attempts'::regclass AND conname='user_attempts_user_id_fkey' AND confrelid='auth.users'::regclass AND convalidated AND confdeltype='c') THEN RAISE EXCEPTION 'Canonical identity constraint missing'; END IF;
END $verify$;
COMMIT;
