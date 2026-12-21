-- Synthetic Supabase-compatible bootstrap for a brand-new, disposable,
-- network-isolated PostgreSQL 17 instance.
--
-- This is NOT a migration and NOT a Supabase emulator. It recreates only the
-- schemas, roles, extensions and auth.* helper functions that the schema-only
-- production baseline (supabase/migrations/20261213130000_baseline_current_prod_schema.sql)
-- references, so that baseline can be replayed and the two unapplied migrations
-- can be rehearsed with real DDL and RLS behaviour.
--
-- No production credentials, no client data, no network endpoints.
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF; END $do$;
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF; END $do$;
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF; END $do$;
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='supabase_admin') THEN CREATE ROLE supabase_admin NOLOGIN NOINHERIT; END IF; END $do$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE SCHEMA IF NOT EXISTS storage;

-- Supabase migration history. Every real project ships this schema and table,
-- and the applied migrations record their version into it. Mirror the structure
-- the Supabase CLI creates so the history INSERT behaves identically to the live
-- project: version is the primary key, name is the migration name, statements is
-- the captured SQL (nullable), created_at is the apply timestamp.
CREATE SCHEMA IF NOT EXISTS supabase_migrations;
CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version text PRIMARY KEY,
  name text,
  statements text[],
  created_at timestamp with time zone DEFAULT now()
);

-- Extensions the baseline expects a fresh Supabase project to ship.
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

-- Minimal auth.users for FK targets and policy subqueries.
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text
);

-- Minimal auth.sessions for session-lifecycle predicates.
CREATE TABLE IF NOT EXISTS auth.sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE
);

-- Minimal storage.objects for buckets referenced by function bodies.
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL,
  metadata jsonb
);

-- auth.uid(): the JWT subject of the current request.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
  LANGUAGE sql STABLE SET search_path = ''
  AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid; $$;

-- auth.jwt(): the full JWT claims as jsonb.
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb
  LANGUAGE sql STABLE SET search_path = ''
  AS $$ SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb); $$;

-- auth.email(): the JWT email claim.
CREATE OR REPLACE FUNCTION auth.email() RETURNS text
  LANGUAGE sql STABLE SET search_path = ''
  AS $$ SELECT (auth.jwt() ->> 'email'); $$;

-- auth.role(): the JWT role claim (anon / authenticated / service_role).
CREATE OR REPLACE FUNCTION auth.role() RETURNS text
  LANGUAGE sql STABLE SET search_path = ''
  AS $$ SELECT COALESCE((auth.jwt() ->> 'role'), current_setting('role', true)); $$;

GRANT USAGE ON SCHEMA public, auth, extensions, storage TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid(), auth.jwt(), auth.email(), auth.role() TO anon, authenticated, service_role;

-- The database and roles are deliberately synthetic. No real users exist.
