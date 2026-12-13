-- Run only against a new disposable database. All setup and fixtures roll back.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
$$ SELECT (string_to_array($1, '/'))[1:array_length(string_to_array($1, '/'),1)-1] $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, allowed_mime_types text[]);
CREATE TABLE storage.objects (bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA storage, auth TO anon, authenticated;
GRANT SELECT ON storage.objects TO anon, authenticated;

\ir ../../supabase/migrations_archive/20261114040000_ai_durable_generation_jobs.sql
\ir ../../supabase/migrations_archive/20261115090000_private_ai_generation_outputs.sql
\ir ../../supabase/rehearsals/ai-video/job-status-read.sql

INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
INSERT INTO public.ai_generation_jobs (id,user_id,feature_key,idempotency_key,status,completed_at,output_object_key)
SELECT '00000000-0000-4000-8000-000000000003', id, 'ai.video.image_to_video','fixture','succeeded',now(),
       id::text || '/00000000-0000-4000-8000-000000000003/output.mp4'
FROM auth.users WHERE id='00000000-0000-4000-8000-000000000001';
INSERT INTO storage.objects SELECT 'ai-generation-outputs',output_object_key FROM public.ai_generation_jobs;

SET LOCAL ROLE service_role;
DO $$
BEGIN
  PERFORM id, feature_key, status, attempt_count, max_attempts, available_at, created_at,
          updated_at, started_at, completed_at, failure_code FROM public.ai_generation_jobs
    WHERE id='00000000-0000-4000-8000-000000000003' AND user_id='00000000-0000-4000-8000-000000000001';
  IF NOT FOUND THEN RAISE EXCEPTION 'Owner status missing'; END IF;
  PERFORM id FROM public.ai_generation_jobs WHERE id='00000000-0000-4000-8000-000000000003'
    AND user_id='00000000-0000-4000-8000-000000000002';
  IF FOUND THEN RAISE EXCEPTION 'Foreign status exposed'; END IF;
  BEGIN
    PERFORM input_payload FROM public.ai_generation_jobs;
    RAISE EXCEPTION 'Private payload readable';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
DO $$ BEGIN
  IF (SELECT count(*) FROM storage.objects) <> 1 THEN RAISE EXCEPTION 'Owner object unavailable'; END IF;
  BEGIN
    PERFORM id FROM public.ai_generation_jobs;
    RAISE EXCEPTION 'Direct job access unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000002';
DO $$ BEGIN IF EXISTS (SELECT FROM storage.objects) THEN RAISE EXCEPTION 'Foreign object visible'; END IF; END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN IF EXISTS (SELECT FROM storage.objects) THEN RAISE EXCEPTION 'Anonymous object visible'; END IF; END $$;
RESET ROLE;
ROLLBACK;
