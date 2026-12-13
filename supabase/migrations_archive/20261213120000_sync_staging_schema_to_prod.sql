-- Sync staging schema into production (Eternyx Staging -> Eternyx).
-- Generated from a live schema diff on 2026-12-13 and applied to prod in a single
-- transaction. Replay-safe: tables/roles/functions use IF NOT EXISTS or CREATE OR
-- REPLACE, constraints ignore duplicate_object, indexes use IF NOT EXISTS, and
-- triggers/policies are dropped-if-exists before creation.

SET statement_timeout = 0;
SET check_function_bodies = off;

-- ============================================================
-- 1. ROLES
-- ============================================================
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='services_staging_auditor') THEN CREATE ROLE services_staging_auditor NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_observe_owner') THEN CREATE ROLE eternyx_labs_observe_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_grade_owner') THEN CREATE ROLE eternyx_labs_grade_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_observe_call') THEN CREATE ROLE eternyx_labs_observe_call NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_grade_call') THEN CREATE ROLE eternyx_labs_grade_call NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_challenge_call') THEN CREATE ROLE eternyx_labs_challenge_call NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_owner') THEN CREATE ROLE eternyx_labs_ingress_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='eternyx_labs_ingress_call') THEN CREATE ROLE eternyx_labs_ingress_call NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT; END IF; END $$;

-- ============================================================
-- 2. PUBLIC SEQUENCES + TABLES
-- ============================================================
-- SEQUENCES

-- TABLES
CREATE TABLE IF NOT EXISTS public.automation_approval_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  workflow_id uuid,
  trigger_id uuid,
  workflow_revision integer NOT NULL,
  credential_version integer NOT NULL,
  request_key uuid NOT NULL,
  request_fingerprint text NOT NULL,
  input_ciphertext text,
  input_nonce text,
  input_bytes integer NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  run_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '24:00:00'::interval) NOT NULL,
  decided_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.automation_audit_exports (
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  workflow_id uuid,
  channel text,
  snapshot jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_bulk_workflow_receipts (
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  items jsonb NOT NULL,
  target_active boolean NOT NULL,
  affected_ids uuid[] NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_case_audit_handoffs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  package_id uuid NOT NULL,
  review_id uuid NOT NULL,
  request_key uuid NOT NULL,
  incident_revision integer NOT NULL,
  note text NOT NULL,
  acknowledged_owner_review boolean NOT NULL,
  acknowledged_ci_unverified boolean NOT NULL,
  acknowledged_deployment_unverified boolean NOT NULL,
  acknowledged_worker_unverified boolean NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_case_audit_packages (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  evidence_id uuid NOT NULL,
  request_key uuid NOT NULL,
  incident_revision integer NOT NULL,
  snapshot jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_case_audit_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  sequence bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  package_id uuid NOT NULL,
  request_key uuid NOT NULL,
  decision text NOT NULL,
  note text NOT NULL,
  acknowledged_source boolean NOT NULL,
  acknowledged_no_deployment boolean NOT NULL,
  acknowledged_no_crypto_proof boolean NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_github_issue_connections (
  user_id uuid NOT NULL,
  repo_owner text NOT NULL,
  repo_name text NOT NULL,
  github_login text NOT NULL,
  credential_ciphertext text NOT NULL,
  credential_nonce text NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  scope text DEFAULT 'github_issue_create'::text NOT NULL,
  verified_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_github_issue_drafts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  request_fingerprint text NOT NULL,
  repo_owner text NOT NULL,
  repo_name text NOT NULL,
  connection_version integer NOT NULL,
  payload_ciphertext text,
  payload_nonce text,
  status text DEFAULT 'pending'::text NOT NULL,
  issue_number integer,
  issue_url text,
  error_code text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '24:00:00'::interval) NOT NULL,
  decided_at timestamp with time zone,
  previewed_at timestamp with time zone,
  finished_at timestamp with time zone,
  source_workflow_id uuid,
  source_workflow_revision integer,
  source_input_sha256 text,
  last_known_issue_state text,
  last_checked_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.automation_github_issue_status_checks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  draft_id uuid NOT NULL,
  request_key uuid NOT NULL,
  state text DEFAULT 'reserved'::text NOT NULL,
  observed_state text,
  error_code text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  finished_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.automation_incident_closure_decisions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  decision_sequence bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  request_key uuid NOT NULL,
  incident_revision integer NOT NULL,
  plan_revision integer NOT NULL,
  decision text NOT NULL,
  note text NOT NULL,
  evidence_count integer NOT NULL,
  acknowledged_steps integer NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_incident_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  request_key uuid NOT NULL,
  kind text NOT NULL,
  from_status text,
  to_status text NOT NULL,
  note text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_incident_evidence (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  request_key uuid NOT NULL,
  evidence_kind text NOT NULL,
  source_id uuid NOT NULL,
  snapshot jsonb NOT NULL,
  captured_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_incident_reopen_decisions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  decision_sequence bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  evidence_id uuid NOT NULL,
  request_key uuid NOT NULL,
  incident_revision integer NOT NULL,
  plan_revision integer NOT NULL,
  decision text NOT NULL,
  reason text NOT NULL,
  note text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_incidents (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  creation_key uuid NOT NULL,
  source_kind text NOT NULL,
  source_id uuid NOT NULL,
  workflow_id uuid,
  title text NOT NULL,
  severity text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  revision integer DEFAULT 1 NOT NULL,
  source_evidence jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_investigation_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  user_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  request_key uuid NOT NULL,
  expected_revision integer NOT NULL,
  kind text NOT NULL,
  step_kind text,
  note text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_investigation_plans (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  incident_id uuid NOT NULL,
  request_key uuid NOT NULL,
  incident_revision_at_creation integer NOT NULL,
  steps jsonb NOT NULL,
  stage text DEFAULT 'draft'::text NOT NULL,
  revision integer DEFAULT 1 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_provider_calls (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  provider text DEFAULT 'github_public'::text NOT NULL,
  request_key uuid NOT NULL,
  repo_owner text NOT NULL,
  repo_name text NOT NULL,
  state text DEFAULT 'reserved'::text NOT NULL,
  http_status integer,
  result jsonb,
  error_code text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  completed_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.automation_provider_policies (
  user_id uuid NOT NULL,
  provider text DEFAULT 'github_public'::text NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  daily_limit smallint DEFAULT 5 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_recovery_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  quarantine_request_key uuid NOT NULL,
  schedule_id uuid NOT NULL,
  schedule_revision integer NOT NULL,
  decision text NOT NULL,
  note text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_runs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  workflow_id uuid,
  workflow_revision integer NOT NULL,
  request_key uuid NOT NULL,
  request_fingerprint text NOT NULL,
  status text DEFAULT 'completed'::text NOT NULL,
  input_lines integer NOT NULL,
  output_lines integer NOT NULL,
  input_characters integer NOT NULL,
  output_characters integer NOT NULL,
  trace jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  trigger_type text DEFAULT 'manual'::text NOT NULL,
  webhook_trigger_id uuid,
  schedule_id uuid
);
CREATE TABLE IF NOT EXISTS public.automation_schedule_outputs (
  run_id uuid NOT NULL,
  user_id uuid NOT NULL,
  schedule_id uuid,
  output_ciphertext text NOT NULL,
  output_nonce text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_schedule_quarantines (
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  schedule_id uuid NOT NULL,
  expected_revision integer NOT NULL,
  reason text NOT NULL,
  previous_attempts integer NOT NULL,
  previous_status text NOT NULL,
  new_revision integer NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_scheduler_config (
  singleton_id smallint DEFAULT 1 NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  max_claims smallint DEFAULT 2 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_schedules (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  interval_minutes integer NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  input_ciphertext text NOT NULL,
  input_nonce text NOT NULL,
  revision integer DEFAULT 1 NOT NULL,
  next_run_at timestamp with time zone NOT NULL,
  lease_token uuid,
  lease_expires_at timestamp with time zone,
  attempt_count smallint DEFAULT 0 NOT NULL,
  run_request_key uuid DEFAULT gen_random_uuid() NOT NULL,
  last_run_at timestamp with time zone,
  last_status text DEFAULT 'never'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_template_catalog (
  id text NOT NULL,
  version smallint DEFAULT 1 NOT NULL,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  sample_input text NOT NULL,
  steps jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_template_instantiations (
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  template_id text NOT NULL,
  workflow_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_webhook_triggers (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  credential_ciphertext text NOT NULL,
  credential_iv text NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  rotated_at timestamp with time zone DEFAULT now() NOT NULL,
  credential_version integer DEFAULT 1 NOT NULL,
  last_used_at timestamp with time zone,
  approval_required boolean DEFAULT false NOT NULL,
  allowed_scope text DEFAULT 'text_transform'::text NOT NULL,
  daily_execution_limit smallint DEFAULT 30 NOT NULL,
  daily_submission_limit smallint DEFAULT 40 NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_workflow_policies (
  user_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  max_input_characters integer DEFAULT 12000 NOT NULL,
  max_output_characters integer DEFAULT 30000 NOT NULL,
  daily_run_limit integer DEFAULT 30 NOT NULL,
  allow_webhook boolean DEFAULT true NOT NULL,
  allow_schedule boolean DEFAULT true NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_workflow_previews (
  user_id uuid NOT NULL,
  request_key uuid NOT NULL,
  workflow_id uuid,
  workflow_revision integer NOT NULL,
  request_fingerprint text NOT NULL,
  input_bytes integer NOT NULL,
  output_bytes integer NOT NULL,
  output_lines integer NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.automation_workflows (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  name text NOT NULL,
  steps jsonb NOT NULL,
  revision integer DEFAULT 1 NOT NULL,
  active boolean DEFAULT true NOT NULL,
  trigger_kind text DEFAULT 'manual'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  source_template_id text,
  source_template_version smallint
);
CREATE TABLE IF NOT EXISTS public.cloud_capacity_holds (
  owner_id uuid NOT NULL,
  slot smallint NOT NULL,
  plan_instance_id uuid NOT NULL,
  request_id uuid NOT NULL,
  held_at timestamp with time zone NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  released_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.cloud_capacity_recovery (
  owner_id uuid NOT NULL,
  request_id uuid NOT NULL,
  slot smallint NOT NULL,
  plan_instance_id uuid NOT NULL,
  held_at timestamp with time zone NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  released_at timestamp with time zone,
  fence integer DEFAULT 0 NOT NULL,
  lease_until timestamp with time zone,
  result text
);
CREATE TABLE IF NOT EXISTS public.cloud_provider_connection_intents (
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  provider text NOT NULL,
  environment text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.cloud_resource_plans (
  owner_id uuid DEFAULT auth.uid() NOT NULL,
  slot smallint NOT NULL,
  provider text NOT NULL,
  environment text NOT NULL,
  workload text NOT NULL,
  cpu_cores smallint NOT NULL,
  memory_mib integer NOT NULL,
  storage_gib smallint NOT NULL,
  duration_minutes smallint NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  plan_instance_id uuid DEFAULT gen_random_uuid() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.credit_accounts (
  user_id uuid NOT NULL,
  balance integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.credit_ledger (
  transaction_id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  idempotency_key text NOT NULL,
  transaction_type text NOT NULL,
  credits integer NOT NULL,
  balance_after integer NOT NULL,
  feature_key text,
  source_key text,
  original_transaction_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_hosted_spend_policy (
  singleton_id smallint DEFAULT 1 NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  max_single_session_micro_usd bigint DEFAULT 0 NOT NULL,
  max_24h_micro_usd bigint DEFAULT 0 NOT NULL,
  max_reservations_per_24h smallint DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_hosted_spend_reservations (
  session_id uuid NOT NULL,
  quote_nonce text NOT NULL,
  quote_sha256 text NOT NULL,
  reserved_micro_usd bigint NOT NULL,
  quote_expires_at timestamp with time zone NOT NULL,
  reserved_at timestamp with time zone DEFAULT now() NOT NULL,
  owner_id text NOT NULL,
  worker_fence_id uuid NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_http_assessment_observations (
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  bundle_sha text NOT NULL,
  instance_ref text NOT NULL,
  observation_nonce text NOT NULL,
  transcript_sha text NOT NULL,
  observed_at timestamp with time zone NOT NULL,
  facts jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_http_assessment_policy (
  singleton_id smallint NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  reviewed_bundle_sha text
);
CREATE TABLE IF NOT EXISTS public.ctf_http_assessment_results (
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  correct smallint NOT NULL,
  total smallint DEFAULT 6 NOT NULL,
  submitted_at timestamp with time zone NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_range_access_grants (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  token_hash text NOT NULL,
  issued_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  revoked_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.ctf_range_provider (
  singleton_id smallint DEFAULT 1 NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  ingress_approved boolean DEFAULT false NOT NULL,
  max_active_sessions smallint DEFAULT 0 NOT NULL,
  last_heartbeat_at timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  max_starts_per_24h integer DEFAULT 0 NOT NULL,
  max_reserved_minutes_per_24h integer DEFAULT 0 NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_range_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  challenge_pack text DEFAULT 'http-basics-v1'::text NOT NULL,
  status text DEFAULT 'queued'::text NOT NULL,
  provider_instance_ref text,
  requested_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '00:15:00'::interval) NOT NULL,
  started_at timestamp with time zone,
  finished_at timestamp with time zone,
  claimed_at timestamp with time zone,
  worker_fence_id uuid
);
CREATE TABLE IF NOT EXISTS public.ctf_range_worker_lease (
  singleton_id smallint DEFAULT 1 NOT NULL,
  owner_id text,
  fence_id uuid,
  expires_at timestamp with time zone,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_verified_solves (
  user_id uuid NOT NULL,
  mission_id text NOT NULL,
  solved_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.ctf_verify_rate (
  user_id uuid NOT NULL,
  mission_id text NOT NULL,
  window_started_at timestamp with time zone DEFAULT now() NOT NULL,
  attempts integer DEFAULT 1 NOT NULL,
  last_attempt_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_agent_enrollment_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  owner_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  event_kind text NOT NULL,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_agent_registrations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  display_name text NOT NULL,
  public_key text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  nonce_sha256 text,
  challenge_expires_at timestamp with time zone,
  key_verified_at timestamp with time zone,
  revoked_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_agent_report_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  agent_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  received_at timestamp with time zone DEFAULT now() NOT NULL,
  engine_available boolean NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_agent_reports (
  agent_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  last_signed_at timestamp with time zone NOT NULL,
  last_received_at timestamp with time zone DEFAULT now() NOT NULL,
  last_nonce_hash text NOT NULL,
  engine_available boolean NOT NULL,
  engine_version text DEFAULT ''::text NOT NULL,
  container_count integer,
  accepted_count integer DEFAULT 1 NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_command_claims (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  request_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  claimed_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  authorized_at timestamp with time zone,
  state text DEFAULT 'claimed'::text NOT NULL,
  reported_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.docker_command_nonces (
  agent_id uuid NOT NULL,
  nonce_hash text NOT NULL,
  seen_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_control_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  owner_id uuid NOT NULL,
  request_id uuid NOT NULL,
  event_kind text NOT NULL,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_control_policies (
  owner_id uuid NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  daily_limit smallint DEFAULT 5 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  incident_hold boolean DEFAULT false NOT NULL,
  incident_hold_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.docker_control_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  request_key uuid NOT NULL,
  operation text NOT NULL,
  container_id text NOT NULL,
  state text DEFAULT 'pending'::text NOT NULL,
  requested_at timestamp with time zone DEFAULT now() NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  approved_at timestamp with time zone,
  resolved_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.docker_identity_workspaces (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  name text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_lab_incident_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  incident_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  action text NOT NULL,
  note text NOT NULL,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_lab_incidents (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  claim_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  reason text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_release_review_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  review_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  event_kind text NOT NULL,
  note text NOT NULL,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL,
  actor_id uuid NOT NULL,
  previous_sha256 text NOT NULL,
  entry_sha256 text NOT NULL
);
CREATE TABLE IF NOT EXISTS public.docker_release_reviewer_assignments (
  review_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  reviewer_id uuid NOT NULL,
  candidate_sha256 text NOT NULL,
  commit_sha text NOT NULL,
  state text DEFAULT 'invited'::text NOT NULL,
  invited_at timestamp with time zone DEFAULT now() NOT NULL,
  responded_at timestamp with time zone,
  reviewer_note text
);
CREATE TABLE IF NOT EXISTS public.docker_release_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  request_key uuid NOT NULL,
  commit_sha text NOT NULL,
  candidate_sha256 text NOT NULL,
  source_snapshot_sha256 text NOT NULL,
  manifest_sha256 text NOT NULL,
  staging_ref text NOT NULL,
  state text DEFAULT 'submitted'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  reviewed_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.education_final_grades (
  attempt_id uuid NOT NULL,
  score integer NOT NULL,
  max_score integer NOT NULL,
  finalized_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_instructor_grants (
  user_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  approved_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_lms_courses (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  teacher_id uuid NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  lessons jsonb NOT NULL,
  state text DEFAULT 'draft'::text NOT NULL,
  created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  revision integer DEFAULT 1 NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_lms_enrollments (
  course_id uuid NOT NULL,
  user_id uuid NOT NULL,
  active boolean DEFAULT true NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_lms_progress (
  course_id uuid NOT NULL,
  user_id uuid NOT NULL,
  lesson_number integer NOT NULL,
  completed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_publication_requests (
  test_id uuid NOT NULL,
  teacher_id uuid NOT NULL,
  status text NOT NULL,
  requested_at timestamp with time zone DEFAULT now() NOT NULL,
  reviewed_at timestamp with time zone,
  reviewed_by uuid
);
CREATE TABLE IF NOT EXISTS public.education_test_enrollments (
  test_id uuid NOT NULL,
  user_id uuid NOT NULL,
  enrolled_by uuid NOT NULL,
  enrolled_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_worker_grade_retry (
  attempt_id uuid NOT NULL,
  failure_count integer NOT NULL,
  retry_after timestamp with time zone,
  quarantined boolean DEFAULT false NOT NULL,
  updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_worker_requeue_receipts (
  attempt_id uuid NOT NULL,
  operator_id uuid NOT NULL,
  quarantined_at timestamp with time zone NOT NULL,
  reason text NOT NULL,
  requeued_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.education_written_reviews (
  answer_id uuid NOT NULL,
  points_awarded integer NOT NULL,
  reviewer_user_id uuid NOT NULL,
  reviewed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.plan_entitlements (
  plan_id text NOT NULL,
  feature_key text NOT NULL,
  enabled boolean DEFAULT false NOT NULL,
  credits_per_use integer DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_case_assets (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  engagement_id uuid NOT NULL,
  target text NOT NULL,
  steward text DEFAULT ''::text NOT NULL,
  criticality text DEFAULT 'medium'::text NOT NULL,
  notes text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_case_finding_evidence (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  engagement_id uuid NOT NULL,
  finding_id uuid NOT NULL,
  evidence_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_case_finding_history (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  engagement_id uuid NOT NULL,
  finding_id uuid NOT NULL,
  actor_id uuid,
  event_type text NOT NULL,
  previous_status text,
  new_status text,
  changed_fields text[] DEFAULT '{}'::text[] NOT NULL,
  evidence_link_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_case_findings (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  engagement_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  title text NOT NULL,
  severity text DEFAULT 'medium'::text NOT NULL,
  evidence text DEFAULT ''::text NOT NULL,
  recommendation text DEFAULT ''::text NOT NULL,
  remediation_owner text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'open'::text NOT NULL,
  due_date date,
  retest_note text DEFAULT ''::text NOT NULL,
  risk_acceptance_note text DEFAULT ''::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_evidence_gateway_budget (
  owner_id uuid NOT NULL,
  day_utc date NOT NULL,
  minute_utc timestamp with time zone NOT NULL,
  daily_bytes bigint NOT NULL,
  daily_requests integer NOT NULL,
  minute_requests integer NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_evidence_gateway_digests (
  storage_path text NOT NULL,
  owner_id uuid NOT NULL,
  byte_count bigint NOT NULL,
  sha256 text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_evidence_gateway_global_budget (
  singleton boolean DEFAULT true NOT NULL,
  day_utc date NOT NULL,
  minute_utc timestamp with time zone NOT NULL,
  daily_bytes bigint NOT NULL,
  daily_requests integer NOT NULL,
  minute_requests integer NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_evidence_gateway_receipts (
  owner_id uuid NOT NULL,
  request_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.security_scanner_budget (
  budget_key text NOT NULL,
  day_utc date NOT NULL,
  minute_utc timestamp with time zone NOT NULL,
  daily_requests integer NOT NULL,
  minute_requests integer NOT NULL
);
CREATE TABLE IF NOT EXISTS public.service_brief_amendments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  request_id uuid NOT NULL,
  author_id uuid NOT NULL,
  category text NOT NULL,
  summary text NOT NULL,
  details text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
  reviewed_at timestamp with time zone,
  reviewed_by uuid
);
CREATE TABLE IF NOT EXISTS public.tool_request_claims (
  user_id uuid NOT NULL,
  idempotency_key text NOT NULL,
  feature_key text NOT NULL,
  transaction_id uuid,
  credits_charged integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_activity (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  owner_id uuid NOT NULL,
  project_id uuid NOT NULL,
  entity_id uuid NOT NULL,
  event_type text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_import_batches (
  session_id uuid NOT NULL,
  phase text NOT NULL,
  batch_index integer NOT NULL,
  payload_md5 text NOT NULL,
  row_count integer NOT NULL,
  step_count integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_import_files (
  session_id uuid NOT NULL,
  file_index integer NOT NULL,
  title text NOT NULL,
  size_bytes bigint NOT NULL,
  mime_type text NOT NULL,
  sha256 text NOT NULL,
  storage_path text NOT NULL,
  registered boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_import_sessions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  project_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  source_version integer NOT NULL,
  expected_tasks integer NOT NULL,
  expected_steps integer NOT NULL,
  expected_items integer NOT NULL,
  expected_files integer NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  baseline_signature text,
  checkpoint_at timestamp with time zone,
  held_at timestamp with time zone,
  hold_reason text DEFAULT ''::text NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_item_revisions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  item_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  project_id uuid NOT NULL,
  revision integer NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  note_text text,
  target_url text,
  saved_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_items (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  project_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  note_text text,
  target_url text,
  storage_path text,
  file_size bigint,
  mime_type text,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  revision integer DEFAULT 1 NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_projects (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  name text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  pinned boolean DEFAULT false NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_reconciliation_receipts (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  source_session_id uuid NOT NULL,
  source_project_id uuid NOT NULL,
  source_sha256 text NOT NULL,
  snapshot_sha256 text NOT NULL,
  archive_sha256 text NOT NULL,
  payload_sha256 text NOT NULL,
  source_tasks integer NOT NULL,
  current_tasks integer NOT NULL,
  source_items integer NOT NULL,
  current_items integer NOT NULL,
  checklist_steps integer NOT NULL,
  excluded_files integer NOT NULL,
  event_type text DEFAULT 'archive_prepared'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_task_steps (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  task_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  title text NOT NULL,
  done boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_tasks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  project_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  title text NOT NULL,
  status text DEFAULT 'todo'::text NOT NULL,
  due_on date,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  details text DEFAULT ''::text NOT NULL,
  completed_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.workspace_team_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  space_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  entity_id uuid NOT NULL,
  event_type text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_team_invites (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  space_id uuid NOT NULL,
  created_by uuid NOT NULL,
  token_hash text NOT NULL,
  role text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  revoked_at timestamp with time zone,
  consumed_by uuid,
  consumed_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS public.workspace_team_members (
  space_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text NOT NULL,
  joined_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_team_read_cursors (
  space_id uuid NOT NULL,
  user_id uuid NOT NULL,
  last_seen_event_id bigint DEFAULT 0 NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_team_spaces (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  owner_id uuid NOT NULL,
  name text NOT NULL,
  description text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'active'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_team_task_comments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  space_id uuid NOT NULL,
  task_id uuid NOT NULL,
  author_id uuid NOT NULL,
  body text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  redacted_at timestamp with time zone,
  redacted_by uuid
);
CREATE TABLE IF NOT EXISTS public.workspace_team_task_steps (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  space_id uuid NOT NULL,
  task_id uuid NOT NULL,
  created_by uuid NOT NULL,
  title text NOT NULL,
  done boolean DEFAULT false NOT NULL,
  done_by uuid,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.workspace_team_tasks (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  space_id uuid NOT NULL,
  created_by uuid NOT NULL,
  assignee_id uuid,
  title text NOT NULL,
  details text DEFAULT ''::text NOT NULL,
  status text DEFAULT 'todo'::text NOT NULL,
  priority text DEFAULT 'normal'::text NOT NULL,
  due_on date,
  completed_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- SEQUENCE OWNERSHIP

-- ============================================================
-- 3. PRIVATE SCHEMAS + TABLES
-- ============================================================
CREATE SCHEMA IF NOT EXISTS eternyx_admin_private;
GRANT USAGE ON SCHEMA eternyx_admin_private TO postgres;
GRANT CREATE ON SCHEMA eternyx_admin_private TO postgres;
GRANT USAGE ON SCHEMA eternyx_admin_private TO anon;
GRANT USAGE ON SCHEMA eternyx_admin_private TO authenticated;
GRANT USAGE ON SCHEMA eternyx_admin_private TO service_role;
CREATE SCHEMA IF NOT EXISTS cybersecurity_session_private;
GRANT USAGE ON SCHEMA cybersecurity_session_private TO postgres;
GRANT CREATE ON SCHEMA cybersecurity_session_private TO postgres;
GRANT USAGE ON SCHEMA cybersecurity_session_private TO authenticated;
GRANT USAGE ON SCHEMA cybersecurity_session_private TO service_role;
CREATE SCHEMA IF NOT EXISTS eternyx_labs_assessment_private;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO postgres;
GRANT CREATE ON SCHEMA eternyx_labs_assessment_private TO postgres;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_observe_call;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_grade_call;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_observe_owner;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_grade_owner;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_challenge_call;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_ingress_owner;
GRANT USAGE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_ingress_call;
CREATE TABLE IF NOT EXISTS eternyx_labs_assessment_private.observation_challenges (
  session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  bundle_sha text NOT NULL,
  worker_owner text NOT NULL,
  worker_fence uuid NOT NULL,
  nonce text NOT NULL,
  issued_at timestamp with time zone NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  consumed_at timestamp with time zone
);
CREATE TABLE IF NOT EXISTS eternyx_labs_assessment_private.runtime_access_binding (
  session_id uuid NOT NULL,
  worker_owner text NOT NULL,
  worker_fence uuid NOT NULL,
  instance_ref text NOT NULL,
  bound_at timestamp with time zone NOT NULL
);
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_bundle_sha_check CHECK ((bundle_sha ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_check CHECK (((expires_at > issued_at) AND (expires_at <= (issued_at + '00:01:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_check1 CHECK (((consumed_at >= issued_at) AND (consumed_at < expires_at)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_nonce_check CHECK ((nonce ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_nonce_key UNIQUE (nonce);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_pkey PRIMARY KEY (session_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_worker_owner_check CHECK ((worker_owner ~ '^[a-z][a-z0-9-]{2,39}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.runtime_access_binding ADD CONSTRAINT runtime_access_binding_pkey PRIMARY KEY (session_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.runtime_access_binding ADD CONSTRAINT runtime_access_binding_worker_owner_check CHECK ((worker_owner ~ '^[a-z][a-z0-9-]{2,39}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
GRANT INSERT, SELECT ON eternyx_labs_assessment_private.observation_challenges TO eternyx_labs_observe_owner;
GRANT INSERT, SELECT ON eternyx_labs_assessment_private.runtime_access_binding TO eternyx_labs_ingress_owner;

-- ============================================================
-- 4. FUNCTIONS (public + private)
-- ============================================================
-- temporary role membership + CREATE so ownership can be transferred
DO $sync$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_ingress_owner'] LOOP
    EXECUTE format('GRANT %I TO postgres', r);
    EXECUTE format('GRANT CREATE ON SCHEMA eternyx_labs_assessment_private TO %I', r);
  END LOOP;
END $sync$;

CREATE OR REPLACE FUNCTION eternyx_admin_private.is_current_user_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (
   SELECT 1 FROM public.admin_users AS au
   WHERE au.user_id = (SELECT auth.uid())
 );
$function$;
GRANT EXECUTE ON FUNCTION eternyx_admin_private.is_current_user_admin() TO postgres;
GRANT EXECUTE ON FUNCTION eternyx_admin_private.is_current_user_admin() TO anon;
GRANT EXECUTE ON FUNCTION eternyx_admin_private.is_current_user_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION eternyx_admin_private.is_current_user_admin() TO service_role;

CREATE OR REPLACE FUNCTION cybersecurity_session_private.has_live_session()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (
   SELECT 1 FROM auth.sessions s
   WHERE s.user_id = (SELECT auth.uid())
     AND s.id::text = (SELECT auth.jwt()->>'session_id')
     AND (s.not_after IS NULL OR s.not_after > statement_timestamp())
 )
 AND COALESCE((SELECT auth.jwt()->>'is_anonymous'),'false') = 'false'
$function$;
GRANT EXECUTE ON FUNCTION cybersecurity_session_private.has_live_session() TO postgres;
GRANT EXECUTE ON FUNCTION cybersecurity_session_private.has_live_session() TO authenticated;

CREATE OR REPLACE FUNCTION cybersecurity_session_private.scanner_session_exists(p_owner uuid, p_session uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (SELECT 1 FROM auth.sessions s WHERE s.user_id=p_owner AND s.id=p_session
 AND (s.not_after IS NULL OR s.not_after>statement_timestamp()))
$function$;
GRANT EXECUTE ON FUNCTION cybersecurity_session_private.scanner_session_exists(p_owner uuid, p_session uuid) TO postgres;
GRANT EXECUTE ON FUNCTION cybersecurity_session_private.scanner_session_exists(p_owner uuid, p_session uuid) TO service_role;

CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.record_fenced(p_user uuid, p_session uuid, p_bundle text, p_transcript text, p_facts jsonb, p_instance text, p_nonce text, p_worker_owner text, p_worker_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE c eternyx_labs_assessment_private.observation_challenges%ROWTYPE; t timestamptz;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,340);
 SELECT * INTO c FROM eternyx_labs_assessment_private.observation_challenges WHERE session_id=p_session FOR UPDATE;
 IF NOT FOUND OR c.consumed_at IS NOT NULL OR c.user_id IS DISTINCT FROM p_user
 OR c.bundle_sha IS DISTINCT FROM p_bundle OR c.worker_owner IS DISTINCT FROM p_worker_owner
 OR c.worker_fence IS DISTINCT FROM p_worker_fence OR c.nonce IS DISTINCT FROM p_nonce
 OR c.expires_at<=pg_catalog.clock_timestamp() THEN RETURN false; END IF;
 IF public.ctf_http_record_fenced_observation(p_user,p_session,p_bundle,p_transcript,p_facts,p_instance,p_nonce,p_worker_owner,p_worker_fence) IS DISTINCT FROM true
 THEN RETURN false; END IF;
 t:=pg_catalog.clock_timestamp();
 IF t>=c.expires_at THEN RAISE EXCEPTION 'Observation challenge expired during admission'; END IF;
 UPDATE eternyx_labs_assessment_private.observation_challenges SET consumed_at=t WHERE session_id=p_session AND consumed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Observation challenge consumption failed'; END IF;
 RETURN true;
END; $function$;
ALTER FUNCTION eternyx_labs_assessment_private.record_fenced(p_user uuid, p_session uuid, p_bundle text, p_transcript text, p_facts jsonb, p_instance text, p_nonce text, p_worker_owner text, p_worker_fence uuid) OWNER TO eternyx_labs_observe_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.record_fenced(p_user uuid, p_session uuid, p_bundle text, p_transcript text, p_facts jsonb, p_instance text, p_nonce text, p_worker_owner text, p_worker_fence uuid) TO eternyx_labs_observe_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.record_fenced(p_user uuid, p_session uuid, p_bundle text, p_transcript text, p_facts jsonb, p_instance text, p_nonce text, p_worker_owner text, p_worker_fence uuid) TO eternyx_labs_observe_call;

CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.submit_grade(p_user uuid, p_session uuid, p_grant_hash text, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT public.ctf_http_submit_assessment(p_user,p_session,p_grant_hash,p_answers);
$function$;
ALTER FUNCTION eternyx_labs_assessment_private.submit_grade(p_user uuid, p_session uuid, p_grant_hash text, p_answers jsonb) OWNER TO eternyx_labs_grade_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.submit_grade(p_user uuid, p_session uuid, p_grant_hash text, p_answers jsonb) TO eternyx_labs_grade_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.submit_grade(p_user uuid, p_session uuid, p_grant_hash text, p_answers jsonb) TO eternyx_labs_grade_call;

CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.read_grade(p_user uuid, p_session uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT public.ctf_http_read_assessment(p_user,p_session);
$function$;
ALTER FUNCTION eternyx_labs_assessment_private.read_grade(p_user uuid, p_session uuid) OWNER TO eternyx_labs_grade_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.read_grade(p_user uuid, p_session uuid) TO eternyx_labs_grade_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.read_grade(p_user uuid, p_session uuid) TO eternyx_labs_grade_call;

CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.issue_challenge(p_user uuid, p_session uuid, p_bundle text, p_worker_owner text, p_worker_fence uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE l public.ctf_range_worker_lease%ROWTYPE;
 s public.ctf_range_sessions%ROWTYPE;
 p public.ctf_range_provider%ROWTYPE;
 a public.ctf_http_assessment_policy%ROWTYPE;
 t timestamptz; expiry timestamptz; challenge text;
 deny constant jsonb:='{"ok":false}';
BEGIN
 IF p_user IS NULL OR p_session IS NULL OR p_bundle IS NULL OR p_bundle !~ '^[a-f0-9]{64}$'
 OR p_worker_owner IS NULL OR p_worker_fence IS NULL THEN RETURN deny; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,340);
 SELECT * INTO l FROM public.ctf_range_worker_lease WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND OR l.owner_id IS DISTINCT FROM p_worker_owner OR l.fence_id IS DISTINCT FROM p_worker_fence THEN RETURN deny; END IF;
 SELECT * INTO s FROM public.ctf_range_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
 IF NOT FOUND OR s.worker_fence_id IS DISTINCT FROM p_worker_fence OR s.claimed_at IS NULL
 OR s.provider_instance_ref IS DISTINCT FROM ('cr-'||pg_catalog.replace(p_session::text,'-','')) THEN RETURN deny; END IF;
 SELECT * INTO a FROM public.ctf_http_assessment_policy WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN deny; END IF;
 SELECT * INTO p FROM public.ctf_range_provider WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN deny; END IF;
 t:=pg_catalog.clock_timestamp();
 IF l.expires_at IS NULL OR l.expires_at<=t OR s.status<>'running' OR s.started_at IS NULL OR s.started_at>t OR s.expires_at<=t
 OR a.enabled IS DISTINCT FROM true OR a.reviewed_bundle_sha IS DISTINCT FROM p_bundle
 OR p.enabled IS DISTINCT FROM true OR p.ingress_approved IS DISTINCT FROM true OR p.max_active_sessions<1
 OR p.last_heartbeat_at IS NULL OR p.last_heartbeat_at<=t-interval '60 seconds' OR p.last_heartbeat_at>t+interval '5 seconds'
 THEN RETURN deny; END IF;
 expiry:=least(t+interval '60 seconds',l.expires_at,s.expires_at);
 challenge:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(pg_catalog.gen_random_uuid()::text||pg_catalog.gen_random_uuid()::text,'UTF8')),'hex');
 INSERT INTO eternyx_labs_assessment_private.observation_challenges(session_id,user_id,bundle_sha,worker_owner,worker_fence,nonce,issued_at,expires_at)
 VALUES(p_session,p_user,p_bundle,p_worker_owner,p_worker_fence,challenge,t,expiry) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN deny; END IF;
 RETURN pg_catalog.jsonb_build_object('ok',true,'nonce',challenge,'expiresAt',expiry);
END; $function$;
ALTER FUNCTION eternyx_labs_assessment_private.issue_challenge(p_user uuid, p_session uuid, p_bundle text, p_worker_owner text, p_worker_fence uuid) OWNER TO eternyx_labs_observe_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.issue_challenge(p_user uuid, p_session uuid, p_bundle text, p_worker_owner text, p_worker_fence uuid) TO eternyx_labs_observe_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.issue_challenge(p_user uuid, p_session uuid, p_bundle text, p_worker_owner text, p_worker_fence uuid) TO eternyx_labs_challenge_call;

CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.bind_runtime_access()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE l public.ctf_range_worker_lease%ROWTYPE; t timestamptz;
BEGIN
 IF OLD.status IS DISTINCT FROM 'provisioning' OR NEW.status IS DISTINCT FROM 'running' THEN RETURN NEW; END IF;
 SELECT * INTO l FROM public.ctf_range_worker_lease WHERE singleton_id=1;
 t:=pg_catalog.clock_timestamp();
 IF NOT FOUND OR l.owner_id IS NULL OR l.fence_id IS NULL OR l.expires_at<=t
 OR NEW.worker_fence_id IS DISTINCT FROM l.fence_id OR NEW.claimed_at IS NULL
 OR NEW.started_at IS NULL OR NEW.started_at>t OR NEW.expires_at<=t
 OR NEW.provider_instance_ref IS DISTINCT FROM ('cr-'||pg_catalog.replace(NEW.id::text,'-',''))
 THEN RAISE EXCEPTION 'Runtime binding refused'; END IF;
 INSERT INTO eternyx_labs_assessment_private.runtime_access_binding(session_id,worker_owner,worker_fence,instance_ref,bound_at)
 VALUES(NEW.id,l.owner_id,l.fence_id,NEW.provider_instance_ref,t);
 RETURN NEW;
END; $function$;
ALTER FUNCTION eternyx_labs_assessment_private.bind_runtime_access() OWNER TO eternyx_labs_ingress_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.bind_runtime_access() TO eternyx_labs_ingress_owner;

CREATE OR REPLACE FUNCTION eternyx_labs_assessment_private.check_runtime_grant(p_session uuid, p_user uuid, p_token_hash text, p_worker_owner text, p_worker_fence uuid, p_instance text)
 RETURNS boolean
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 WITH moment AS MATERIALIZED (SELECT pg_catalog.clock_timestamp() AS t)
 SELECT EXISTS(
   SELECT 1 FROM public.ctf_range_access_grants g
   JOIN public.ctf_range_sessions s ON s.id=g.session_id AND s.user_id=g.user_id
   JOIN eternyx_labs_assessment_private.runtime_access_binding b ON b.session_id=s.id
   JOIN public.ctf_range_worker_lease l ON l.singleton_id=1
   JOIN public.ctf_range_provider p ON p.singleton_id=1
   CROSS JOIN moment m
   WHERE g.session_id=p_session AND g.user_id=p_user AND g.token_hash=p_token_hash
   AND p_token_hash ~ '^[a-f0-9]{64}$' AND g.revoked_at IS NULL
   AND g.issued_at<=m.t AND g.expires_at>m.t
   AND s.status='running' AND s.claimed_at IS NOT NULL AND s.started_at IS NOT NULL
   AND s.started_at<=m.t AND s.expires_at>m.t
   AND p_instance=('cr-'||pg_catalog.replace(p_session::text,'-',''))
   AND s.provider_instance_ref=p_instance AND b.instance_ref=p_instance
   AND b.bound_at<=m.t AND b.worker_owner=p_worker_owner AND b.worker_fence=p_worker_fence
   AND s.worker_fence_id=p_worker_fence AND l.owner_id=p_worker_owner AND l.fence_id=p_worker_fence AND l.expires_at>m.t
   AND p.enabled=true AND p.ingress_approved=true AND p.max_active_sessions>0
   AND p.last_heartbeat_at>m.t-interval '60 seconds' AND p.last_heartbeat_at<=m.t+interval '5 seconds'
 );
$function$;
ALTER FUNCTION eternyx_labs_assessment_private.check_runtime_grant(p_session uuid, p_user uuid, p_token_hash text, p_worker_owner text, p_worker_fence uuid, p_instance text) OWNER TO eternyx_labs_ingress_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.check_runtime_grant(p_session uuid, p_user uuid, p_token_hash text, p_worker_owner text, p_worker_fence uuid, p_instance text) TO eternyx_labs_ingress_owner;
GRANT EXECUTE ON FUNCTION eternyx_labs_assessment_private.check_runtime_grant(p_session uuid, p_user uuid, p_token_hash text, p_worker_owner text, p_worker_fence uuid, p_instance text) TO eternyx_labs_ingress_call;

CREATE OR REPLACE FUNCTION eternyx_private.guard_service_brief_amendment_burst()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.author_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only the signed-in owner may submit an amendment'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'service-brief-amendment:' || NEW.request_id::text || ':' || NEW.author_id::text, 0
  ));

  IF (
    SELECT count(*) FROM public.service_brief_amendments a
    WHERE a.request_id = NEW.request_id AND a.author_id = NEW.author_id
      AND a.created_at >= pg_catalog.clock_timestamp() - interval '10 minutes'
  ) >= 4 THEN
    RAISE EXCEPTION 'Too many brief amendments. Try again in ten minutes.'
      USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.service_brief_amendments a
    WHERE a.request_id = NEW.request_id AND a.author_id = NEW.author_id
      AND a.created_at >= pg_catalog.clock_timestamp() - interval '5 minutes'
      AND pg_catalog.lower(pg_catalog.btrim(a.summary)) =
          pg_catalog.lower(pg_catalog.btrim(NEW.summary))
      AND pg_catalog.lower(pg_catalog.btrim(a.details)) =
          pg_catalog.lower(pg_catalog.btrim(NEW.details))
  ) THEN
    RAISE EXCEPTION 'This brief amendment was already submitted recently.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$function$;
GRANT EXECUTE ON FUNCTION eternyx_private.guard_service_brief_amendment_burst() TO postgres;

CREATE OR REPLACE FUNCTION eternyx_private.stamp_service_brief_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;
  IF OLD.status <> 'pending' OR NEW.status <> 'reviewed'
     OR NOT (SELECT public.is_admin()) OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Only a verified administrator may review an amendment'
      USING ERRCODE = '42501';
  END IF;
  NEW.reviewed_at := pg_catalog.clock_timestamp();
  NEW.reviewed_by := auth.uid();
  RETURN NEW;
END;
$function$;
GRANT EXECUTE ON FUNCTION eternyx_private.stamp_service_brief_review() TO postgres;

CREATE OR REPLACE FUNCTION public.admin_approve_education_instructor(p_user_id uuid, p_display_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_name text := pg_catalog.btrim(p_display_name);
  v_teacher_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR v_name IS NULL OR pg_catalog.char_length(v_name) NOT BETWEEN 2 AND 120
     OR NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'Invalid instructor record' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.teachers (user_id, name)
  VALUES (p_user_id, v_name)
  ON CONFLICT (user_id) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_teacher_id;
  INSERT INTO public.education_instructor_grants (user_id, teacher_id)
  VALUES (p_user_id, v_teacher_id)
  ON CONFLICT (user_id) DO UPDATE SET teacher_id = EXCLUDED.teacher_id;
  RETURN pg_catalog.jsonb_build_object('approved', true, 'teacher_id', v_teacher_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_revoke_education_instructor(p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.education_instructor_grants AS g WHERE g.user_id = p_user_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_acknowledge_investigation_step(p_user_id uuid, p_plan_id uuid, p_expected_revision integer, p_step_kind text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE plan public.automation_investigation_plans%ROWTYPE;
  past public.automation_investigation_events%ROWTYPE;
  inc public.automation_incidents%ROWTYPE;
  ack_count integer;
BEGIN
 IF p_user_id IS NULL OR p_plan_id IS NULL OR p_request_key IS NULL OR
    p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 1 AND 2147483646 OR
    p_step_kind IS NULL OR p_step_kind NOT IN
      ('review_evidence','inspect_run_history','inspect_workflow_policy',
       'verify_schedule_state','review_quarantine','document_outcome') OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_investigation_events
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF past.plan_id IS DISTINCT FROM p_plan_id OR
      past.kind<>'step_acknowledged' OR past.step_kind IS DISTINCT FROM p_step_kind OR
      past.note IS DISTINCT FROM btrim(p_note) OR
      past.expected_revision IS DISTINCT FROM p_expected_revision THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   SELECT * INTO plan FROM public.automation_investigation_plans
     WHERE user_id=p_user_id AND id=p_plan_id;
   RETURN jsonb_build_object('ok',true,'replayed',true,'planId',p_plan_id,
     'stage',plan.stage,'revision',plan.revision,'noExternalExecution',true);
 END IF;
 SELECT * INTO plan FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND id=p_plan_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF plan.revision<>p_expected_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_plan');
 END IF;
 IF plan.stage<>'draft' THEN
   RETURN jsonb_build_object('ok',false,'reason','plan_not_draft');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=plan.incident_id;
 IF NOT FOUND OR inc.status<>'investigating' THEN
   RETURN jsonb_build_object('ok',false,'reason','requires_investigating');
 END IF;
 IF NOT plan.steps ? p_step_kind THEN
   -- jsonb ? on an array of strings correctly tests membership.
   RETURN jsonb_build_object('ok',false,'reason','step_not_planned');
 END IF;
 IF EXISTS(SELECT 1 FROM public.automation_investigation_events
   WHERE user_id=p_user_id AND plan_id=p_plan_id AND
     kind='step_acknowledged' AND step_kind=p_step_kind) THEN
   RETURN jsonb_build_object('ok',false,'reason','already_acknowledged');
 END IF;
 INSERT INTO public.automation_investigation_events(
   user_id,plan_id,request_key,expected_revision,kind,step_kind,note
 ) VALUES(p_user_id,p_plan_id,p_request_key,p_expected_revision,
     'step_acknowledged',p_step_kind,btrim(p_note));
 UPDATE public.automation_investigation_plans
   SET revision=revision+1,updated_at=pg_catalog.statement_timestamp()
   WHERE id=p_plan_id AND user_id=p_user_id RETURNING * INTO plan;
 RETURN jsonb_build_object('ok',true,'replayed',false,
   'planId',plan.id,'stage',plan.stage,'revision',plan.revision,
   'acknowledgedStep',p_step_kind,'noExternalExecution',true,
   'userAttestationOnly',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_approve_webhook_execution(p_user_id uuid, p_approval_id uuid, p_workflow_revision integer, p_input_lines integer, p_output_lines integer, p_input_characters integer, p_output_characters integer, p_trace jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE a public.automation_approval_requests%ROWTYPE;
  t public.automation_webhook_triggers%ROWTYPE;
  w public.automation_workflows%ROWTYPE;
  r jsonb;
BEGIN
  IF p_user_id IS NULL OR p_approval_id IS NULL OR p_workflow_revision IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO a FROM public.automation_approval_requests
    WHERE id=p_approval_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF a.status<>'pending' THEN
    RETURN jsonb_build_object('ok',false,'reason','not_pending');
  END IF;
  IF a.expires_at<=pg_catalog.statement_timestamp() THEN
    UPDATE public.automation_approval_requests
    SET status='expired',decided_at=pg_catalog.statement_timestamp(),
        input_ciphertext=NULL,input_nonce=NULL WHERE id=a.id;
    RETURN jsonb_build_object('ok',false,'reason','expired');
  END IF;
  SELECT * INTO t FROM public.automation_webhook_triggers
    WHERE id=a.trigger_id AND user_id=p_user_id AND workflow_id=a.workflow_id
      AND enabled=true AND approval_required=true
      AND credential_version=a.credential_version;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','trigger_revoked'); END IF;
  SELECT * INTO w FROM public.automation_workflows
    WHERE id=a.workflow_id AND user_id=p_user_id AND active=true
      AND trigger_kind='manual' AND revision=p_workflow_revision
      AND revision=a.workflow_revision;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_workflow'); END IF;
  IF (SELECT count(*) FROM public.automation_runs
      WHERE user_id=p_user_id AND webhook_trigger_id=a.trigger_id
        AND created_at>pg_catalog.statement_timestamp()-interval '24 hours')
      >= t.daily_execution_limit THEN
    RETURN jsonb_build_object('ok',false,'reason','trigger_run_limit');
  END IF;
  SELECT public.automation_record_run(
    p_user_id,a.workflow_id,a.workflow_revision,a.request_key,a.request_fingerprint,
    p_input_lines,p_output_lines,p_input_characters,p_output_characters,p_trace
  ) INTO r;
  IF r->>'ok' IS DISTINCT FROM 'true' THEN RETURN r; END IF;
  IF r->>'already_recorded'='true' THEN
    RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
  END IF;
  UPDATE public.automation_runs SET trigger_type='webhook',webhook_trigger_id=a.trigger_id
    WHERE id=(r->>'run_id')::uuid AND user_id=p_user_id;
  UPDATE public.automation_approval_requests SET
    status='approved',run_id=(r->>'run_id')::uuid,
    decided_at=pg_catalog.statement_timestamp(),
    input_ciphertext=NULL,input_nonce=NULL
    WHERE id=a.id AND status='pending';
  UPDATE public.automation_webhook_triggers SET last_used_at=pg_catalog.statement_timestamp()
    WHERE id=t.id AND user_id=p_user_id;
  RETURN jsonb_build_object('ok',true,'approval_id',a.id,'run_id',r->>'run_id',
    'status','approved','created_at',r->>'created_at');
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_attest_case_audit_handoff(p_user_id uuid, p_package_id uuid, p_review_id uuid, p_incident_revision integer, p_note text, p_ack_owner_review boolean, p_ack_ci_unverified boolean, p_ack_deployment_unverified boolean, p_ack_worker_unverified boolean, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE replay public.automation_case_audit_handoffs%ROWTYPE;
 original public.automation_case_audit_packages%ROWTYPE;
 inc public.automation_incidents%ROWTYPE;
 latest_review public.automation_case_audit_reviews%ROWTYPE;
 made public.automation_case_audit_handoffs%ROWTYPE;
 projected jsonb;case_check jsonb;
 daily_count integer;case_count integer;
BEGIN
 IF p_user_id IS NULL OR p_package_id IS NULL OR p_review_id IS NULL OR
    p_request_key IS NULL OR p_incident_revision IS NULL OR
    p_incident_revision NOT BETWEEN 1 AND 2147483647 OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 OR
    p_ack_owner_review IS DISTINCT FROM true OR
    p_ack_ci_unverified IS DISTINCT FROM true OR
    p_ack_deployment_unverified IS DISTINCT FROM true OR
    p_ack_worker_unverified IS DISTINCT FROM true THEN
  RETURN jsonb_build_object('ok',false,'reason','invalid_handoff_attestation');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO replay FROM public.automation_case_audit_handoffs
  WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
  IF replay.package_id IS DISTINCT FROM p_package_id OR
    replay.review_id IS DISTINCT FROM p_review_id OR
    replay.incident_revision IS DISTINCT FROM p_incident_revision OR
    replay.note IS DISTINCT FROM btrim(p_note) OR
    replay.acknowledged_owner_review IS DISTINCT FROM p_ack_owner_review OR
    replay.acknowledged_ci_unverified IS DISTINCT FROM p_ack_ci_unverified OR
    replay.acknowledged_deployment_unverified IS DISTINCT FROM
      p_ack_deployment_unverified OR
    replay.acknowledged_worker_unverified IS DISTINCT FROM p_ack_worker_unverified THEN
   RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
  END IF;
  RETURN jsonb_build_object('ok',true,'replayed',true,'handoffId',replay.id,
    'packageId',replay.package_id,'reviewId',replay.review_id,
    'incidentRevision',replay.incident_revision,
    'ownerAttestationOnly',true,'automaticRelease',false,
    'externalExecutionTriggered',false);
 END IF;
 SELECT * INTO original FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND id=p_package_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO inc FROM public.automation_incidents
  WHERE id=original.incident_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF inc.revision<>p_incident_revision OR
    original.incident_revision<>p_incident_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_handoff_revision');
 END IF;
 SELECT * INTO latest_review FROM public.automation_case_audit_reviews
  WHERE user_id=p_user_id AND package_id=original.id
  ORDER BY sequence DESC LIMIT 1;
 IF latest_review.id IS NULL OR latest_review.id<>p_review_id OR
    latest_review.decision<>'reviewed_for_manual_release_checklist' OR
    NOT latest_review.acknowledged_source OR
    NOT latest_review.acknowledged_no_deployment OR
    NOT latest_review.acknowledged_no_crypto_proof THEN
   RETURN jsonb_build_object('ok',false,'reason','latest_manual_review_required');
 END IF;
 SELECT public.automation_case_audit_projection(
   p_user_id,inc.id,original.evidence_id) INTO projected;
 SELECT public.automation_incident_lifecycle_check(p_user_id,inc.id)
 INTO case_check;
 IF projected IS NULL OR projected IS DISTINCT FROM original.snapshot OR
    case_check->>'consistent'<>'true' THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_handoff_source');
 END IF;
 SELECT count(*) INTO daily_count FROM public.automation_case_audit_handoffs
  WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO case_count FROM public.automation_case_audit_handoffs
  WHERE user_id=p_user_id AND package_id=p_package_id;
 IF daily_count>=20 OR case_count>=4 THEN
   RETURN jsonb_build_object('ok',false,'reason','handoff_limit');
 END IF;
 INSERT INTO public.automation_case_audit_handoffs(
   user_id,package_id,review_id,request_key,incident_revision,note,
   acknowledged_owner_review,acknowledged_ci_unverified,
   acknowledged_deployment_unverified,acknowledged_worker_unverified)
 VALUES(p_user_id,p_package_id,p_review_id,p_request_key,p_incident_revision,
   btrim(p_note),p_ack_owner_review,p_ack_ci_unverified,
   p_ack_deployment_unverified,p_ack_worker_unverified)
 RETURNING * INTO made;
 RETURN jsonb_build_object('ok',true,'replayed',false,'handoffId',made.id,
   'packageId',made.package_id,'reviewId',made.review_id,
   'incidentRevision',made.incident_revision,
   'ownerAttestationOnly',true,'automaticRelease',false,
   'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_bulk_operation_usage(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE used_count integer;
BEGIN
 IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 SELECT count(*) INTO used_count FROM public.automation_bulk_workflow_receipts
   WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 RETURN jsonb_build_object('ok',true,'used',used_count,'limit',10,
   'window','rolling_24_hours');
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_bulk_toggle_workflows(p_user_id uuid, p_request_key uuid, p_items jsonb, p_active boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE receipt public.automation_bulk_workflow_receipts%ROWTYPE;
  item jsonb; wf public.automation_workflows%ROWTYPE;
  target uuid; expected_revision integer; expected_active boolean;
  seen uuid[]:=ARRAY[]::uuid[]; changed uuid[]:=ARRAY[]::uuid[];
  n integer;
BEGIN
  IF p_user_id IS NULL OR p_request_key IS NULL OR p_active IS NULL OR
     p_items IS NULL OR jsonb_typeof(p_items)<>'array' OR
     jsonb_array_length(p_items) NOT BETWEEN 1 AND 5 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(item)<>'object' OR
       (SELECT count(*) FROM jsonb_object_keys(item))<>3 OR
       item->>'id' IS NULL OR
       item->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR
       jsonb_typeof(item->'revision')<>'number' OR
       (item->>'revision') !~ '^[0-9]{1,10}$' OR
       jsonb_typeof(item->'active')<>'boolean' THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_items');
    END IF;
    BEGIN
      expected_revision:=(item->>'revision')::integer;
    EXCEPTION WHEN numeric_value_out_of_range THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_items');
    END;
    IF expected_revision<1 THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_items');
    END IF;
    target:=(item->>'id')::uuid;
    IF target=ANY(seen) THEN
      RETURN jsonb_build_object('ok',false,'reason','duplicate_workflow');
    END IF;
    seen:=array_append(seen,target);
  END LOOP;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO receipt FROM public.automation_bulk_workflow_receipts
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF receipt.items IS DISTINCT FROM p_items OR receipt.target_active IS DISTINCT FROM p_active THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'replayed',true,'affected_ids',receipt.affected_ids,
      'active',receipt.target_active,'count',cardinality(receipt.affected_ids));
  END IF;
  SELECT count(*) INTO n FROM public.automation_bulk_workflow_receipts
    WHERE user_id=p_user_id AND
      created_at>pg_catalog.statement_timestamp()-interval '24 hours';
  IF n>=10 THEN RETURN jsonb_build_object('ok',false,'reason','daily_bulk_limit'); END IF;
  -- Validate ALL ownership and state/revisions BEFORE updating any workflow.
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    target:=(item->>'id')::uuid;
    expected_revision:=(item->>'revision')::integer;
    expected_active:=(item->>'active')::boolean;
    SELECT * INTO wf FROM public.automation_workflows
      WHERE id=target AND user_id=p_user_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok',false,'reason','not_found');
    END IF;
    IF wf.revision<>expected_revision OR wf.active IS DISTINCT FROM expected_active THEN
      RETURN jsonb_build_object('ok',false,'reason','stale_workflow');
    END IF;
  END LOOP;
  UPDATE public.automation_workflows SET
    active=p_active,updated_at=pg_catalog.statement_timestamp()
    WHERE user_id=p_user_id AND id=ANY(seen);
  INSERT INTO public.automation_bulk_workflow_receipts(
    user_id,request_key,items,target_active,affected_ids
  ) VALUES(p_user_id,p_request_key,p_items,p_active,seen);
  RETURN jsonb_build_object('ok',true,'replayed',false,'affected_ids',seen,
    'active',p_active,'count',cardinality(seen));
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_capture_incident_evidence(p_user_id uuid, p_incident_id uuid, p_evidence_kind text, p_source_id uuid, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE existing public.automation_incident_evidence%ROWTYPE;
  inc public.automation_incidents%ROWTYPE;
  r public.automation_runs%ROWTYPE;
  s public.automation_schedules%ROWTYPE;
  q public.automation_schedule_quarantines%ROWTYPE;
  snap jsonb; cnt integer;item_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_incident_id IS NULL OR p_source_id IS NULL OR
    p_request_key IS NULL OR p_evidence_kind IS NULL OR p_evidence_kind NOT IN
      ('incident_origin','completed_run','schedule_state','quarantine_receipt')
  THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO existing FROM public.automation_incident_evidence
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF existing.incident_id IS DISTINCT FROM p_incident_id OR
       existing.evidence_kind IS DISTINCT FROM p_evidence_kind OR
       existing.source_id IS DISTINCT FROM p_source_id THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'replayed',true,'evidenceId',existing.id,
      'capturedAt',existing.captured_at,'snapshot',existing.snapshot,
      'externalExecutionTriggered',false);
  END IF;
  SELECT * INTO inc FROM public.automation_incidents
    WHERE id=p_incident_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF EXISTS(SELECT 1 FROM public.automation_incident_evidence
    WHERE user_id=p_user_id AND incident_id=p_incident_id
      AND evidence_kind=p_evidence_kind AND source_id=p_source_id) THEN
    RETURN jsonb_build_object('ok',false,'reason','already_captured');
  END IF;
  SELECT count(*) INTO cnt FROM public.automation_incident_evidence
    WHERE user_id=p_user_id AND incident_id=p_incident_id;
  IF cnt>=8 THEN RETURN jsonb_build_object('ok',false,'reason','incident_evidence_limit'); END IF;
  SELECT count(*) INTO cnt FROM public.automation_incident_evidence
    WHERE user_id=p_user_id AND captured_at>
      pg_catalog.statement_timestamp()-interval '24 hours';
  IF cnt>=30 THEN RETURN jsonb_build_object('ok',false,'reason','daily_evidence_limit'); END IF;
  IF p_evidence_kind='incident_origin' THEN
    IF p_source_id IS DISTINCT FROM inc.id THEN
      RETURN jsonb_build_object('ok',false,'reason','unrelated_evidence');
    END IF;
    snap:=jsonb_build_object('incidentId',inc.id,'originKind',inc.source_kind,
      'originId',inc.source_id,'openedAt',inc.created_at,
      'originSnapshot',inc.source_evidence,'capturedFrom','stored_incident_origin');
  ELSIF p_evidence_kind='completed_run' THEN
    SELECT * INTO r FROM public.automation_runs
      WHERE id=p_source_id AND user_id=p_user_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','evidence_not_found'); END IF;
    IF NOT (inc.source_kind='completed_run_review' AND inc.source_id=r.id) AND
       (inc.workflow_id IS NULL OR r.workflow_id IS DISTINCT FROM inc.workflow_id) THEN
      RETURN jsonb_build_object('ok',false,'reason','unrelated_evidence');
    END IF;
    snap:=jsonb_build_object('runId',r.id,'completedAt',r.created_at,
      'triggerType',r.trigger_type,'workflowId',r.workflow_id,
      'workflowRevision',r.workflow_revision,'inputLines',r.input_lines,
      'outputLines',r.output_lines,'inputCharacters',r.input_characters,
      'outputCharacters',r.output_characters,
      'capturedFrom','completed_run_metadata');
  ELSIF p_evidence_kind='schedule_state' THEN
    SELECT * INTO s FROM public.automation_schedules
      WHERE id=p_source_id AND user_id=p_user_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','evidence_not_found'); END IF;
    IF NOT (inc.source_kind IN ('schedule_failed','schedule_expired_lease') AND
      inc.source_id=s.id) AND
      (inc.workflow_id IS NULL OR s.workflow_id IS DISTINCT FROM inc.workflow_id) THEN
      RETURN jsonb_build_object('ok',false,'reason','unrelated_evidence');
    END IF;
    snap:=jsonb_build_object('scheduleId',s.id,'workflowId',s.workflow_id,
      'scheduleRevision',s.revision,'enabled',s.enabled,
      'attempts',s.attempt_count,'lastStatus',s.last_status,
      'nextRunAt',s.next_run_at,'lastRunAt',s.last_run_at,
      'leaseActive',(s.lease_token IS NOT NULL AND
        s.lease_expires_at>pg_catalog.statement_timestamp()),
      'leaseExpired',(s.lease_token IS NOT NULL AND
        s.lease_expires_at<=pg_catalog.statement_timestamp()),
      'capturedFrom','scheduled_state_metadata');
  ELSE
    SELECT * INTO q FROM public.automation_schedule_quarantines
      WHERE request_key=p_source_id AND user_id=p_user_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','evidence_not_found'); END IF;
    IF NOT (inc.source_kind='schedule_quarantine' AND inc.source_id=q.request_key) THEN
      SELECT * INTO s FROM public.automation_schedules
        WHERE id=q.schedule_id AND user_id=p_user_id;
      IF inc.workflow_id IS NULL OR NOT FOUND OR
         s.workflow_id IS DISTINCT FROM inc.workflow_id THEN
        RETURN jsonb_build_object('ok',false,'reason','unrelated_evidence');
      END IF;
    END IF;
    snap:=jsonb_build_object('receiptId',q.request_key,
      'scheduleId',q.schedule_id,'previousAttempts',q.previous_attempts,
      'previousStatus',q.previous_status,'newRevision',q.new_revision,
      'reason',q.reason,'quarantinedAt',q.created_at,
      'capturedFrom','quarantine_receipt_metadata');
  END IF;
  INSERT INTO public.automation_incident_evidence(
    user_id,incident_id,request_key,evidence_kind,source_id,snapshot)
    VALUES(p_user_id,p_incident_id,p_request_key,p_evidence_kind,p_source_id,snap)
    RETURNING id INTO item_id;
  RETURN jsonb_build_object('ok',true,'replayed',false,'evidenceId',item_id,
    'snapshot',snap,'capturedAt',pg_catalog.statement_timestamp(),
    'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_case_audit_handoff_assessment(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
 pkg public.automation_case_audit_packages%ROWTYPE;
 rev public.automation_case_audit_reviews%ROWTYPE;
 receipt public.automation_case_audit_handoffs%ROWTYPE;
 current_projection jsonb;case_check jsonb;
 review_current boolean;handoff_current boolean;
 case_consistent boolean;
 packages jsonb:='[]'::jsonb;
 rows_total integer:=0;ready_count integer:=0;handoff_count integer:=0;
 actual_evidence boolean;fresh boolean;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
  WHERE user_id=p_user_id AND id=p_incident_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT public.automation_incident_lifecycle_check(p_user_id,p_incident_id)
 INTO case_check;
 IF case_check->>'ok'<>'true' THEN
  RETURN jsonb_build_object('ok',false,'reason','case_unavailable');
 END IF;
 case_consistent:=case_check->>'consistent'='true';
 SELECT count(*) INTO rows_total FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND incident_id=p_incident_id;
 FOR pkg IN SELECT * FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND incident_id=p_incident_id
  ORDER BY sequence DESC LIMIT 8
 LOOP
   SELECT public.automation_case_audit_projection(
     p_user_id,p_incident_id,pkg.evidence_id) INTO current_projection;
   fresh:=current_projection IS NOT DISTINCT FROM pkg.snapshot
     AND case_consistent AND pkg.incident_revision=inc.revision;
   actual_evidence:=EXISTS(
     SELECT 1 FROM public.automation_incident_evidence e
      WHERE e.id=pkg.evidence_id AND e.user_id=p_user_id
       AND e.incident_id=p_incident_id
   );
   SELECT * INTO rev FROM public.automation_case_audit_reviews
     WHERE user_id=p_user_id AND package_id=pkg.id
     ORDER BY sequence DESC LIMIT 1;
   review_current:=fresh AND actual_evidence AND
     rev.id IS NOT NULL AND
     rev.decision='reviewed_for_manual_release_checklist' AND
     rev.acknowledged_source AND rev.acknowledged_no_deployment AND
     rev.acknowledged_no_crypto_proof;
   SELECT * INTO receipt FROM public.automation_case_audit_handoffs
     WHERE user_id=p_user_id AND package_id=pkg.id
     ORDER BY sequence DESC LIMIT 1;
   handoff_current:=review_current AND receipt.id IS NOT NULL AND
     receipt.review_id=rev.id AND
     receipt.incident_revision=inc.revision;
   IF review_current THEN ready_count:=ready_count+1; END IF;
   IF handoff_current THEN handoff_count:=handoff_count+1; END IF;
   packages:=packages||jsonb_build_array(jsonb_build_object(
    'packageId',pkg.id,'incidentRevision',pkg.incident_revision,
    'evidenceId',pkg.evidence_id,'capturedAt',pkg.created_at,
    'sourceSnapshotCurrent',fresh,'evidenceExists',actual_evidence,
    'latestReviewId',rev.id,'latestReviewDecision',rev.decision,
    'latestReviewAt',rev.created_at,
    'eligibleForManualHandoff',review_current,
    'latestHandoffId',receipt.id,'latestHandoffReviewId',receipt.review_id,
    'latestHandoffAt',receipt.created_at,
    'manualHandoffCurrent',handoff_current,
    'freshnessReason',CASE
      WHEN NOT actual_evidence THEN 'evidence_missing'
      WHEN NOT case_consistent THEN 'source_ledger_inconsistent'
      WHEN NOT fresh THEN 'source_changed'
      WHEN rev.id IS NULL THEN 'no_manual_review'
      WHEN rev.decision='needs_attention' THEN 'latest_review_needs_attention'
      WHEN NOT review_current THEN 'review_limitations_missing'
      ELSE 'current_owner_review' END
   ));
 END LOOP;
 RETURN jsonb_build_object(
   'ok',true,'source','owner_audit_handoff_metadata',
   'incidentId',inc.id,'incidentStatus',inc.status,
   'incidentRevision',inc.revision,'caseConsistent',case_consistent,
   'totalPackages',rows_total,'packages',packages,
   'eligibleForManualHandoffCount',ready_count,
   'currentManualHandoffCount',handoff_count,
   'generatedAt',pg_catalog.statement_timestamp(),
   'ownerAttestationOnly',true,'twoPersonReviewed',false,
   'ciVerified',false,'deploymentVerified',false,
   'workerVerified',false,'cryptographicProof',false,
   'externalExecutionTriggered',false
 );
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_case_audit_handoff_history(p_user_id uuid, p_package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE original public.automation_case_audit_packages%ROWTYPE;
 items jsonb;total integer;
BEGIN
 IF p_user_id IS NULL OR p_package_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO original FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND id=p_package_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT count(*) INTO total FROM public.automation_case_audit_handoffs
  WHERE user_id=p_user_id AND package_id=p_package_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.sequence DESC),'[]'::jsonb)
 INTO items FROM (
   SELECT id,sequence,review_id,incident_revision,note,
     acknowledged_owner_review,acknowledged_ci_unverified,
     acknowledged_deployment_unverified,acknowledged_worker_unverified,created_at
   FROM public.automation_case_audit_handoffs
   WHERE user_id=p_user_id AND package_id=p_package_id
   ORDER BY sequence DESC LIMIT 4
 ) x;
 RETURN jsonb_build_object('ok',true,'source','owner_handoff_receipt_history',
   'packageId',p_package_id,'incidentId',original.incident_id,
   'rows',items,'total',total,
   'ownerAttestationOnly',true,'releaseVerified',false,
   'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_case_audit_package_inbox(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
 pkg public.automation_case_audit_packages%ROWTYPE;
 item jsonb;projected jsonb;checks jsonb;
 packages jsonb:='[]'::jsonb;
 proofs jsonb;notes jsonb;note_count integer;counts integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
    WHERE user_id=p_user_id AND id=p_incident_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT public.automation_incident_lifecycle_check(p_user_id,p_incident_id) INTO checks;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
     'id',e.id,'kind',e.evidence_kind,'capturedAt',e.captured_at)
     ORDER BY e.captured_at DESC,e.id DESC),'[]'::jsonb) INTO proofs
 FROM public.automation_incident_evidence e
 WHERE e.user_id=p_user_id AND e.incident_id=p_incident_id;
 FOR pkg IN SELECT * FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND incident_id=p_incident_id
  ORDER BY sequence DESC LIMIT 8
 LOOP
   SELECT public.automation_case_audit_projection(
       p_user_id,p_incident_id,pkg.evidence_id) INTO projected;
   SELECT count(*) INTO note_count FROM public.automation_case_audit_reviews
     WHERE user_id=p_user_id AND package_id=pkg.id;
   SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.sequence DESC),'[]'::jsonb)
     INTO notes FROM (
     SELECT id,sequence,decision,note,acknowledged_source,
       acknowledged_no_deployment,acknowledged_no_crypto_proof,created_at
     FROM public.automation_case_audit_reviews
     WHERE user_id=p_user_id AND package_id=pkg.id
     ORDER BY sequence DESC LIMIT 8
   ) q;
   item:=jsonb_build_object(
     'id',pkg.id,'incidentId',pkg.incident_id,
     'incidentRevision',pkg.incident_revision,
     'evidenceId',pkg.evidence_id,'capturedAt',pkg.created_at,
     'snapshot',pkg.snapshot,'reviewCount',note_count,
     'reviews',notes,'current',projected IS NOT DISTINCT FROM pkg.snapshot);
   packages:=packages||jsonb_build_array(item);
 END LOOP;
 SELECT count(*) INTO counts FROM public.automation_case_audit_packages
   WHERE user_id=p_user_id AND incident_id=p_incident_id;
 RETURN jsonb_build_object(
  'ok',true,'source','owner_audit_packages_metadata',
  'incidentId',inc.id,'incidentStatus',inc.status,
  'incidentRevision',inc.revision,'caseConsistent',checks->'consistent',
  'evidence',proofs,'packages',packages,'packageCount',counts,
  'capturedAt',pg_catalog.statement_timestamp(),
  'rawInputsIncluded',false,'rawOutputsIncluded',false,
  'releaseVerified',false,'cryptographicProof',false,
  'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_case_audit_projection(p_user_id uuid, p_incident_id uuid, p_evidence_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE item jsonb;e public.automation_incident_evidence%ROWTYPE;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_evidence_id IS NULL THEN
  RETURN NULL;
 END IF;
 SELECT * INTO e
 FROM public.automation_incident_evidence
 WHERE user_id=p_user_id AND incident_id=p_incident_id AND id=p_evidence_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT public.automation_incident_lifecycle_check(p_user_id,p_incident_id)
 INTO item;
 IF item->>'ok'<>'true' OR item->>'source'<>'owner_case_ledger_consistency' THEN
  RETURN NULL;
 END IF;
 RETURN jsonb_build_object(
  'source','owner_case_ledger_consistency',
  'incidentId',item->'incidentId',
  'incidentStatus',item->'incidentStatus',
  'incidentRevision',item->'incidentRevision',
  'consistent',item->'consistent',
  'findings',item->'findings',
  'capturedEvidenceCount',item->'capturedEvidenceCount',
  'hasPlan',item->'hasPlan',
  'planStage',item->'planStage',
  'planRevision',item->'planRevision',
  'acknowledgedSteps',item->'acknowledgedSteps',
  'plannedSteps',item->'plannedSteps',
  'incidentEventCount',item->'incidentEventCount',
  'planEventCount',item->'planEventCount',
  'closureDecisionCount',item->'closureDecisionCount',
  'reopenDecisionCount',item->'reopenDecisionCount',
  'auditLedgerCount',item->'auditLedgerCount',
  'auditProjectionCount',item->'auditProjectionCount',
  'evidenceId',to_jsonb(e.id),
  'evidenceKind',to_jsonb(e.evidence_kind),
  'evidenceCapturedAt',to_jsonb(e.captured_at),
  'cryptographicIntegrityVerified',false,
  'workerLivenessVerified',false,
  'releaseDeployed',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_claim_due_schedule()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v public.automation_schedules%ROWTYPE;
  v_max integer;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,900);
  SELECT max_claims INTO v_max FROM public.automation_scheduler_config
    WHERE singleton_id=1 AND enabled=true;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
  UPDATE public.automation_schedules
  SET enabled=false,last_status='failed',lease_token=NULL,lease_expires_at=NULL,
      updated_at=pg_catalog.statement_timestamp()
  WHERE enabled=true AND attempt_count>=3
    AND (lease_expires_at IS NULL OR lease_expires_at<=pg_catalog.statement_timestamp());
  IF (SELECT count(*) FROM public.automation_schedules
      WHERE lease_expires_at>pg_catalog.statement_timestamp())>=v_max THEN
    RETURN jsonb_build_object('ok',false,'reason','capacity_full');
  END IF;
  SELECT s.* INTO v FROM public.automation_schedules s
    JOIN public.automation_workflows w ON w.id=s.workflow_id AND w.user_id=s.user_id
    WHERE s.enabled=true AND w.active=true AND w.trigger_kind='manual'
      AND s.next_run_at<=pg_catalog.statement_timestamp()
      AND (s.lease_expires_at IS NULL OR s.lease_expires_at<=pg_catalog.statement_timestamp())
      AND s.attempt_count<3
    ORDER BY s.next_run_at,s.id FOR UPDATE OF s SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','empty'); END IF;
  UPDATE public.automation_schedules
  SET lease_token=gen_random_uuid(),
      lease_expires_at=pg_catalog.statement_timestamp()+interval '90 seconds',
      attempt_count=attempt_count+1,last_status='processing',
      updated_at=pg_catalog.statement_timestamp()
    WHERE id=v.id RETURNING * INTO v;
  RETURN jsonb_build_object(
    'ok',true,'schedule_id',v.id,'user_id',v.user_id,
    'workflow_id',v.workflow_id,'revision',v.revision,
    'request_key',v.run_request_key,
    'ciphertext',v.input_ciphertext,'nonce',v.input_nonce,
    'lease_token',v.lease_token);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_claim_github_issue(p_user_id uuid, p_draft_id uuid, p_connection_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.automation_github_issue_connections%ROWTYPE;
  d public.automation_github_issue_drafts%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_draft_id IS NULL OR p_connection_version IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO d FROM public.automation_github_issue_drafts
    WHERE id=p_draft_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF d.status<>'pending' THEN
    RETURN jsonb_build_object('ok',false,'reason','not_pending'); END IF;
  IF d.expires_at<=pg_catalog.statement_timestamp() THEN
    UPDATE public.automation_github_issue_drafts SET
      status='expired',decided_at=pg_catalog.statement_timestamp(),
      payload_ciphertext=NULL,payload_nonce=NULL WHERE id=d.id;
    RETURN jsonb_build_object('ok',false,'reason','expired');
  END IF;
  IF d.previewed_at IS NULL OR
     d.previewed_at<pg_catalog.statement_timestamp()-interval '10 minutes' THEN
    RETURN jsonb_build_object('ok',false,'reason','not_reviewed');
  END IF;
  SELECT * INTO c FROM public.automation_github_issue_connections
    WHERE user_id=p_user_id AND enabled=true AND scope='github_issue_create'
      AND version=p_connection_version
      AND lower(repo_owner)=lower(d.repo_owner)
      AND lower(repo_name)=lower(d.repo_name);
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','connection_changed'); END IF;
  IF EXISTS(SELECT 1 FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND status='submitting'
      AND decided_at>pg_catalog.statement_timestamp()-interval '90 seconds') THEN
    RETURN jsonb_build_object('ok',false,'reason','issue_in_flight');
  END IF;
  UPDATE public.automation_github_issue_drafts SET
    status='uncertain',finished_at=pg_catalog.statement_timestamp(),
    error_code='commit_unknown'
    WHERE user_id=p_user_id AND status='submitting'
      AND decided_at<=pg_catalog.statement_timestamp()-interval '90 seconds';
  -- Charge every claimed write attempt, including known GitHub failures and
  -- uncertain outcomes, against three/day/account. No unaudited side effects.
  IF (SELECT count(*) FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND decided_at>
      pg_catalog.statement_timestamp()-interval '24 hours'
      AND status IN ('submitting','succeeded','failed','uncertain'))>=3 THEN
    RETURN jsonb_build_object('ok',false,'reason','write_limit');
  END IF;
  UPDATE public.automation_github_issue_drafts SET
    status='submitting',payload_ciphertext=NULL,payload_nonce=NULL,
    decided_at=pg_catalog.statement_timestamp()
    WHERE id=d.id AND user_id=p_user_id AND status='pending';
  RETURN jsonb_build_object('ok',true,'draft_id',d.id,'state','submitting',
    'owner',c.repo_owner,'repo',c.repo_name,'version',c.version);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_clear_resolved_approvals(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE removed integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_approval_requests
    SET status='expired',decided_at=pg_catalog.statement_timestamp(),
        input_ciphertext=NULL,input_nonce=NULL
    WHERE user_id=p_user_id AND status='pending'
      AND expires_at<=pg_catalog.statement_timestamp();
  DELETE FROM public.automation_approval_requests
    WHERE user_id=p_user_id AND status<>'pending';
  GET DIAGNOSTICS removed=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'deleted',removed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_complete_scheduled_run(p_schedule_id uuid, p_lease_token uuid, p_schedule_revision integer, p_workflow_revision integer, p_fingerprint text, p_input_lines integer, p_output_lines integer, p_input_characters integer, p_output_characters integer, p_trace jsonb, p_output_ciphertext text, p_output_nonce text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s public.automation_schedules%ROWTYPE;
  v_record jsonb;
BEGIN
  IF p_schedule_id IS NULL OR p_lease_token IS NULL OR p_schedule_revision IS NULL
     OR p_workflow_revision IS NULL OR p_output_ciphertext IS NULL
     OR char_length(p_output_ciphertext) NOT BETWEEN 32 AND 16032
     OR p_output_ciphertext !~ '^[0-9a-f]+$'
     OR char_length(p_output_ciphertext)%2<>0
     OR p_output_nonce IS NULL OR p_output_nonce !~ '^[0-9a-f]{24}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  SELECT * INTO s FROM public.automation_schedules WHERE id=p_schedule_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(s.user_id::text));
  SELECT * INTO s FROM public.automation_schedules WHERE id=p_schedule_id FOR UPDATE;
  IF NOT FOUND OR s.enabled IS DISTINCT FROM true OR s.revision<>p_schedule_revision
     OR s.lease_token IS DISTINCT FROM p_lease_token
     OR s.lease_expires_at<=pg_catalog.statement_timestamp() THEN
    RETURN jsonb_build_object('ok',false,'reason','stale_lease');
  END IF;
  SELECT public.automation_record_run(
    s.user_id,s.workflow_id,p_workflow_revision,s.run_request_key,p_fingerprint,
    p_input_lines,p_output_lines,p_input_characters,p_output_characters,p_trace
  ) INTO v_record;
  IF v_record->>'ok' IS DISTINCT FROM 'true' THEN RETURN v_record; END IF;
  IF v_record->>'already_recorded'='false' THEN
    UPDATE public.automation_runs
    SET trigger_type='scheduled',schedule_id=s.id
    WHERE id=(v_record->>'run_id')::uuid AND user_id=s.user_id;
    INSERT INTO public.automation_schedule_outputs(
      run_id,user_id,schedule_id,output_ciphertext,output_nonce
    ) VALUES((v_record->>'run_id')::uuid,s.user_id,s.id,p_output_ciphertext,p_output_nonce);
  END IF;
  UPDATE public.automation_schedules
  SET next_run_at=GREATEST(pg_catalog.statement_timestamp(),next_run_at)
      +pg_catalog.make_interval(mins=>interval_minutes),
      lease_token=NULL,lease_expires_at=NULL,run_request_key=gen_random_uuid(),
      attempt_count=0,last_run_at=pg_catalog.statement_timestamp(),
      last_status='completed',updated_at=pg_catalog.statement_timestamp()
  WHERE id=s.id;
  RETURN jsonb_build_object('ok',true,'run_id',v_record->>'run_id',
    'already_recorded',v_record->>'already_recorded');
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_connect_github_issues(p_user_id uuid, p_owner text, p_repo text, p_login text, p_ciphertext text, p_nonce text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.automation_github_issue_connections%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_owner IS NULL OR p_repo IS NULL OR p_login IS NULL
     OR char_length(p_owner) NOT BETWEEN 1 AND 39
     OR p_owner !~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,37}[A-Za-z0-9])?$'
     OR char_length(p_repo) NOT BETWEEN 1 AND 100
     OR p_repo !~ '^[A-Za-z0-9_.-]+$' OR p_repo IN ('.','..')
     OR char_length(p_login) NOT BETWEEN 1 AND 80
     OR p_ciphertext IS NULL OR char_length(p_ciphertext) NOT BETWEEN 128 AND 1024
     OR p_ciphertext !~ '^[0-9a-f]+$' OR char_length(p_ciphertext)%2<>0
     OR p_nonce IS NULL OR p_nonce !~ '^[0-9a-f]{24}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  IF EXISTS (SELECT 1 FROM public.automation_github_issue_connections
      WHERE user_id=p_user_id AND version>=2147483646) THEN
    RETURN jsonb_build_object('ok',false,'reason','version_exhausted');
  END IF;
  INSERT INTO public.automation_github_issue_connections(
    user_id,repo_owner,repo_name,github_login,credential_ciphertext,credential_nonce)
  VALUES(p_user_id,p_owner,p_repo,p_login,p_ciphertext,p_nonce)
  ON CONFLICT(user_id) DO UPDATE SET
    repo_owner=EXCLUDED.repo_owner,repo_name=EXCLUDED.repo_name,
    github_login=EXCLUDED.github_login,
    credential_ciphertext=EXCLUDED.credential_ciphertext,
    credential_nonce=EXCLUDED.credential_nonce,
    version=public.automation_github_issue_connections.version+1,
    enabled=false,verified_at=pg_catalog.statement_timestamp(),
    updated_at=pg_catalog.statement_timestamp()
  RETURNING * INTO c;
  RETURN jsonb_build_object('ok',true,'owner',c.repo_owner,'repo',c.repo_name,
    'login',c.github_login,'enabled',false,'version',c.version);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_create_case_audit_package(p_user_id uuid, p_incident_id uuid, p_incident_revision integer, p_evidence_id uuid, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE existing public.automation_case_audit_packages%ROWTYPE;
 created public.automation_case_audit_packages%ROWTYPE;
 inc public.automation_incidents%ROWTYPE;
 projection jsonb;daily_count integer;case_count integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_evidence_id IS NULL OR
    p_request_key IS NULL OR p_incident_revision IS NULL OR
    p_incident_revision<1 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO existing FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF existing.incident_id IS DISTINCT FROM p_incident_id OR
      existing.evidence_id IS DISTINCT FROM p_evidence_id OR
      existing.incident_revision IS DISTINCT FROM p_incident_revision THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,
     'packageId',existing.id,'incidentId',existing.incident_id,
     'incidentRevision',existing.incident_revision,
     'automaticRelease',false,'externalExecutionTriggered',false);
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF inc.revision<>p_incident_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_incident');
 END IF;
 SELECT public.automation_case_audit_projection(p_user_id,inc.id,p_evidence_id)
 INTO projection;
 IF projection IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','audit_evidence_not_found');
 END IF;
 IF projection->>'consistent'<>'true' THEN
   RETURN jsonb_build_object('ok',false,'reason','inconsistent_case_ledger');
 END IF;
 SELECT count(*) INTO daily_count FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO case_count FROM public.automation_case_audit_packages
  WHERE user_id=p_user_id AND incident_id=inc.id;
 IF daily_count>=30 OR case_count>=8 THEN
   RETURN jsonb_build_object('ok',false,'reason','audit_package_limit');
 END IF;
 INSERT INTO public.automation_case_audit_packages(
   user_id,incident_id,evidence_id,request_key,incident_revision,snapshot)
 VALUES(p_user_id,inc.id,p_evidence_id,p_request_key,p_incident_revision,projection)
 RETURNING * INTO created;
 RETURN jsonb_build_object('ok',true,'replayed',false,
    'packageId',created.id,'incidentId',created.incident_id,
    'incidentRevision',created.incident_revision,'automaticRelease',false,
    'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_create_investigation_plan(p_user_id uuid, p_incident_id uuid, p_incident_revision integer, p_steps jsonb, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
  existing public.automation_investigation_plans%ROWTYPE;
  made public.automation_investigation_plans%ROWTYPE;
  step jsonb;seen text[]:=ARRAY[]::text[];kind text;count_today integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_request_key IS NULL OR
    p_incident_revision IS NULL OR p_incident_revision<1 OR p_steps IS NULL OR
    jsonb_typeof(p_steps)<>'array' OR jsonb_array_length(p_steps) NOT BETWEEN 1 AND 6 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 FOR step IN SELECT value FROM jsonb_array_elements(p_steps) LOOP
   IF jsonb_typeof(step)<>'string' THEN
     RETURN jsonb_build_object('ok',false,'reason','invalid_steps');
   END IF;
   kind:=step #>> '{}';
   IF kind NOT IN ('review_evidence','inspect_run_history','inspect_workflow_policy',
      'verify_schedule_state','review_quarantine','document_outcome')
      OR kind=ANY(seen) THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_steps');
   END IF;
   seen:=array_append(seen,kind);
 END LOOP;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO existing FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF existing.incident_id IS DISTINCT FROM p_incident_id OR
      existing.incident_revision_at_creation IS DISTINCT FROM p_incident_revision OR
      existing.steps IS DISTINCT FROM p_steps THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,'planId',existing.id,
     'stage',existing.stage,'revision',existing.revision,
     'noExternalExecution',true);
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF inc.revision<>p_incident_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_incident');
 END IF;
 IF inc.status<>'investigating' THEN
   RETURN jsonb_build_object('ok',false,'reason','requires_investigating');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incident_evidence
   WHERE user_id=p_user_id AND incident_id=p_incident_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','missing_captured_evidence');
 END IF;
 IF EXISTS(SELECT 1 FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND incident_id=p_incident_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','already_exists');
 END IF;
 SELECT count(*) INTO count_today FROM public.automation_investigation_plans
    WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 IF count_today>=10 THEN
   RETURN jsonb_build_object('ok',false,'reason','plan_daily_limit');
 END IF;
 INSERT INTO public.automation_investigation_plans(
   user_id,incident_id,request_key,incident_revision_at_creation,steps
 ) VALUES(p_user_id,p_incident_id,p_request_key,p_incident_revision,p_steps)
 RETURNING * INTO made;
 RETURN jsonb_build_object('ok',true,'replayed',false,'planId',made.id,
   'stage',made.stage,'revision',made.revision,'noExternalExecution',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_defer_scheduled_run(p_schedule_id uuid, p_lease_token uuid, p_schedule_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s public.automation_schedules%ROWTYPE;
BEGIN
  IF p_schedule_id IS NULL OR p_lease_token IS NULL OR p_schedule_revision IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  SELECT * INTO s FROM public.automation_schedules WHERE id=p_schedule_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(s.user_id::text));
  UPDATE public.automation_schedules
  SET lease_token=NULL,lease_expires_at=NULL,attempt_count=0,
    next_run_at=pg_catalog.statement_timestamp()+interval '1 hour',
    last_status='retrying',updated_at=pg_catalog.statement_timestamp()
  WHERE id=p_schedule_id AND enabled=true AND revision=p_schedule_revision
    AND lease_token=p_lease_token RETURNING * INTO s;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_lease'); END IF;
  RETURN jsonb_build_object('ok',true,'deferred',true,'next_run_at',s.next_run_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_delete_schedule(p_user_id uuid, p_schedule_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_schedule_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  DELETE FROM public.automation_schedules
  WHERE id=p_schedule_id AND user_id=p_user_id RETURNING id INTO v_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'schedule_id',v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_delete_webhook(p_user_id uuid, p_trigger_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_trigger_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  DELETE FROM public.automation_webhook_triggers
  WHERE user_id=p_user_id AND id=p_trigger_id RETURNING id INTO v_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'trigger_id',v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_delete_workflow(p_user_id uuid, p_workflow_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  DELETE FROM public.automation_workflows
  WHERE id = p_workflow_id AND user_id = p_user_id RETURNING id INTO v_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  -- Historical run metadata remains owned by the user but workflow_id becomes NULL.
  RETURN jsonb_build_object('ok',true,'workflow_id',v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_disconnect_github_issues(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE n integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  -- Prevent reconnecting with a fresh version=1 from authorizing an old draft.
  -- The deletion and invalidation are atomic under the owner advisory lock.
  UPDATE public.automation_github_issue_drafts SET
    status='rejected',decided_at=pg_catalog.statement_timestamp(),
    payload_ciphertext=NULL,payload_nonce=NULL
    WHERE user_id=p_user_id AND status='pending';
  DELETE FROM public.automation_github_issue_connections WHERE user_id=p_user_id;
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'disconnected',n>0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_enqueue_webhook_approval(p_user_id uuid, p_trigger_id uuid, p_workflow_id uuid, p_workflow_revision integer, p_credential_version integer, p_request_key uuid, p_fingerprint text, p_ciphertext text, p_nonce text, p_input_bytes integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE t public.automation_webhook_triggers%ROWTYPE;
  w public.automation_workflows%ROWTYPE;
  a public.automation_approval_requests%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_trigger_id IS NULL OR p_workflow_id IS NULL
     OR p_request_key IS NULL OR p_workflow_revision IS NULL OR p_workflow_revision<1
     OR p_credential_version IS NULL OR p_credential_version<1
     OR p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$'
     OR p_ciphertext IS NULL OR char_length(p_ciphertext) NOT BETWEEN 32 AND 4032
     OR p_ciphertext !~ '^[0-9a-f]+$' OR char_length(p_ciphertext)%2<>0
     OR p_nonce IS NULL OR p_nonce !~ '^[0-9a-f]{24}$'
     OR p_input_bytes IS NULL OR p_input_bytes NOT BETWEEN 0 AND 2000 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO t FROM public.automation_webhook_triggers
    WHERE id=p_trigger_id AND user_id=p_user_id AND workflow_id=p_workflow_id
      AND enabled=true AND approval_required=true
      AND credential_version=p_credential_version;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','trigger_revoked'); END IF;
  SELECT * INTO w FROM public.automation_workflows WHERE id=p_workflow_id AND user_id=p_user_id
    AND active=true AND trigger_kind='manual' AND revision=p_workflow_revision;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_workflow'); END IF;

  UPDATE public.automation_approval_requests
    SET status='expired',decided_at=pg_catalog.statement_timestamp(),
        input_ciphertext=NULL,input_nonce=NULL
    WHERE user_id=p_user_id AND status='pending'
      AND expires_at<=pg_catalog.statement_timestamp();

  SELECT * INTO a FROM public.automation_approval_requests
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF a.trigger_id IS DISTINCT FROM p_trigger_id
       OR a.workflow_id IS DISTINCT FROM p_workflow_id
       OR a.request_fingerprint IS DISTINCT FROM p_fingerprint
       OR a.workflow_revision IS DISTINCT FROM p_workflow_revision
       OR a.credential_version IS DISTINCT FROM p_credential_version THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'approval_id',a.id,
      'status',a.status,'reused',true,'expires_at',a.expires_at);
  END IF;
  IF EXISTS (SELECT 1 FROM public.automation_runs
             WHERE user_id=p_user_id AND request_key=p_request_key) THEN
    RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
  END IF;
  DELETE FROM public.automation_approval_requests
    WHERE user_id=p_user_id AND status<>'pending'
      AND created_at<pg_catalog.statement_timestamp()-interval '7 days';
  IF (SELECT count(*) FROM public.automation_approval_requests
      WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours') >= 40 THEN
    RETURN jsonb_build_object('ok',false,'reason','daily_approval_limit');
  END IF;
  IF (SELECT count(*) FROM public.automation_approval_requests
      WHERE user_id=p_user_id AND trigger_id=p_trigger_id
        AND created_at>pg_catalog.statement_timestamp()-interval '24 hours')
      >= t.daily_submission_limit THEN
    RETURN jsonb_build_object('ok',false,'reason','trigger_submission_limit');
  END IF;
  IF (SELECT count(*) FROM public.automation_approval_requests
      WHERE user_id=p_user_id AND status='pending') >= 10 THEN
    RETURN jsonb_build_object('ok',false,'reason','pending_limit');
  END IF;
  INSERT INTO public.automation_approval_requests(
    user_id,workflow_id,trigger_id,workflow_revision,credential_version,
    request_key,request_fingerprint,input_ciphertext,input_nonce,input_bytes,
    created_at,expires_at
  ) VALUES(
    p_user_id,p_workflow_id,p_trigger_id,p_workflow_revision,p_credential_version,
    p_request_key,p_fingerprint,p_ciphertext,p_nonce,p_input_bytes,
    pg_catalog.statement_timestamp(),pg_catalog.statement_timestamp()+interval '24 hours'
  ) RETURNING * INTO a;
  RETURN jsonb_build_object('ok',true,'approval_id',a.id,'status','pending',
    'reused',false,'expires_at',a.expires_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_fail_scheduled_run(p_schedule_id uuid, p_lease_token uuid, p_schedule_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s public.automation_schedules%ROWTYPE;
BEGIN
  IF p_schedule_id IS NULL OR p_lease_token IS NULL OR p_schedule_revision IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  SELECT * INTO s FROM public.automation_schedules WHERE id=p_schedule_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(s.user_id::text));
  UPDATE public.automation_schedules
  SET enabled=(attempt_count<3),lease_token=NULL,lease_expires_at=NULL,
    last_status=CASE WHEN attempt_count>=3 THEN 'failed' ELSE 'retrying' END,
    next_run_at=pg_catalog.statement_timestamp()+interval '5 minutes',
    updated_at=pg_catalog.statement_timestamp()
  WHERE id=p_schedule_id AND enabled=true AND revision=p_schedule_revision
    AND lease_token=p_lease_token
  RETURNING * INTO s;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_lease'); END IF;
  RETURN jsonb_build_object('ok',true,'retrying',s.enabled,'attempts',s.attempt_count);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_finish_github_issue_status(p_user_id uuid, p_check_id uuid, p_observed_state text, p_error_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE q public.automation_github_issue_status_checks%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_check_id IS NULL OR
     ((p_observed_state IN ('open','closed') AND p_error_code IS NULL) IS NOT TRUE
      AND (p_observed_state IS NULL AND p_error_code IN (
        'github_not_found','github_forbidden','github_rate_limit',
        'github_unavailable','github_invalid_response','request_timeout')) IS NOT TRUE)
    THEN RETURN jsonb_build_object('ok',false,'reason','invalid_result');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_github_issue_status_checks SET
    state=CASE WHEN p_observed_state IS NOT NULL THEN 'succeeded' ELSE 'failed' END,
    observed_state=p_observed_state,error_code=p_error_code,
    finished_at=pg_catalog.statement_timestamp()
    WHERE id=p_check_id AND user_id=p_user_id AND state='reserved'
      AND created_at>pg_catalog.statement_timestamp()-interval '30 seconds'
    RETURNING * INTO q;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_check'); END IF;
  IF q.state='succeeded' THEN
    UPDATE public.automation_github_issue_drafts SET
      last_known_issue_state=q.observed_state,last_checked_at=q.finished_at
      WHERE id=q.draft_id AND user_id=p_user_id AND status='succeeded';
  END IF;
  RETURN jsonb_build_object('ok',true,'check_id',q.id,'status',q.state,
    'observed_state',q.observed_state,'error_code',q.error_code);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_finish_github_issue(p_user_id uuid, p_draft_id uuid, p_state text, p_issue_number integer, p_issue_url text, p_error_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE d public.automation_github_issue_drafts%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_draft_id IS NULL OR p_state NOT IN
     ('succeeded','failed','uncertain') THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  IF p_state='succeeded' THEN
    IF p_issue_number IS NULL OR p_issue_number<=0 OR p_issue_url IS NULL OR
       p_error_code IS NOT NULL THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_result'); END IF;
  ELSE
    IF p_issue_number IS NOT NULL OR p_issue_url IS NOT NULL OR
       p_error_code IS NULL OR p_error_code NOT IN (
       'github_forbidden','github_validation','github_not_found',
       'github_rate_limit','github_unavailable','network_uncertain',
       'github_invalid_response') THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_result'); END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO d FROM public.automation_github_issue_drafts
    WHERE id=p_draft_id AND user_id=p_user_id AND status='submitting'
    AND decided_at>pg_catalog.statement_timestamp()-interval '90 seconds'
    FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_submission'); END IF;
  IF p_state='succeeded' THEN
    IF p_issue_url<>('https://github.com/'||d.repo_owner||'/'||d.repo_name||
       '/issues/'||p_issue_number::text) THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_result'); END IF;
  END IF;
  UPDATE public.automation_github_issue_drafts SET
    status=p_state,issue_number=CASE WHEN p_state='succeeded' THEN p_issue_number ELSE NULL END,
    issue_url=CASE WHEN p_state='succeeded' THEN p_issue_url ELSE NULL END,
    error_code=CASE WHEN p_state='succeeded' THEN NULL ELSE p_error_code END,
    finished_at=pg_catalog.statement_timestamp()
    WHERE id=d.id;
  RETURN jsonb_build_object('ok',true,'draft_id',d.id,'status',p_state);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_finish_github_read(p_user_id uuid, p_call_id uuid, p_succeeded boolean, p_status integer, p_result jsonb, p_error text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.automation_provider_calls%ROWTYPE;
  allowed_keys text[]:=ARRAY[
    'name','fullName','description','stars','forks','openIssues','language',
    'archived','defaultBranch','url'
  ];
BEGIN
  IF p_user_id IS NULL OR p_call_id IS NULL OR p_succeeded IS NULL OR
     (p_status IS NOT NULL AND p_status NOT BETWEEN 200 AND 599) THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  IF p_succeeded THEN
    IF p_status<>200 OR p_result IS NULL OR jsonb_typeof(p_result)<>'object'
       OR char_length(p_result::text)>4000 OR p_error IS NOT NULL OR
       NOT (p_result ?& allowed_keys) OR
       EXISTS(SELECT 1 FROM jsonb_object_keys(p_result) x
             WHERE NOT (x=ANY(allowed_keys))) OR
       jsonb_typeof(p_result->'name')<>'string' OR
       jsonb_typeof(p_result->'fullName')<>'string' OR
       jsonb_typeof(p_result->'url')<>'string' OR
       jsonb_typeof(p_result->'stars')<>'number' OR
       jsonb_typeof(p_result->'forks')<>'number' OR
       jsonb_typeof(p_result->'openIssues')<>'number' OR
       jsonb_typeof(p_result->'archived')<>'boolean' OR
       jsonb_typeof(p_result->'description') NOT IN ('null','string') OR
       jsonb_typeof(p_result->'language') NOT IN ('null','string') OR
       jsonb_typeof(p_result->'defaultBranch') NOT IN ('null','string') THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_result');
    END IF;
  ELSE
    IF p_result IS NOT NULL OR p_error IS NULL OR p_error NOT IN
        ('not_found','provider_rate_limited','provider_unavailable',
         'upstream_invalid','private_repository','request_timeout') THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_result');
    END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_provider_calls
    SET state=CASE WHEN p_succeeded THEN 'succeeded' ELSE 'failed' END,
      http_status=p_status,result=CASE WHEN p_succeeded THEN p_result ELSE NULL END,
      error_code=CASE WHEN p_succeeded THEN NULL ELSE p_error END,
      completed_at=pg_catalog.statement_timestamp()
    WHERE id=p_call_id AND user_id=p_user_id AND state='reserved'
      AND created_at>pg_catalog.statement_timestamp()-interval '45 seconds'
    RETURNING * INTO c;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_call'); END IF;
  RETURN jsonb_build_object('ok',true,'call_id',c.id,'state',c.state);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_governed_incident_transition(p_user_id uuid, p_incident_id uuid, p_revision integer, p_next_status text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.automation_investigation_plans%ROWTYPE;
 preflight jsonb;inc public.automation_incidents%ROWTYPE;
 prior public.automation_incident_events%ROWTYPE;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_revision IS NULL OR
   p_request_key IS NULL OR p_next_status IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF p_next_status IN ('resolved','investigating') THEN
   SELECT * INTO prior FROM public.automation_incident_events
     WHERE user_id=p_user_id AND request_key=p_request_key;
   IF FOUND THEN
     RETURN public.automation_transition_incident(p_user_id,p_incident_id,
       p_revision,p_next_status,p_note,p_request_key);
   END IF;
   SELECT * INTO inc FROM public.automation_incidents
     WHERE user_id=p_user_id AND id=p_incident_id;
   IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
   SELECT * INTO p FROM public.automation_investigation_plans
     WHERE user_id=p_user_id AND incident_id=p_incident_id;
   IF FOUND AND p_next_status='resolved' THEN
     SELECT public.automation_incident_closure_preflight(
       p_user_id,p_incident_id) INTO preflight;
     IF preflight->>'readyToResolve'<>'true' THEN
       RETURN jsonb_build_object('ok',false,'reason','closure_approval_required');
     END IF;
   ELSIF FOUND AND p_next_status='investigating' AND inc.status='resolved' THEN
     SELECT public.automation_incident_reopen_preflight(
       p_user_id,p_incident_id) INTO preflight;
     IF preflight->>'readyToReopen'<>'true' THEN
       RETURN jsonb_build_object('ok',false,'reason','reopen_approval_required');
     END IF;
   END IF;
 END IF;
 RETURN public.automation_transition_incident(p_user_id,p_incident_id,
   p_revision,p_next_status,p_note,p_request_key);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_guard_planned_reopen()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.automation_investigation_plans%ROWTYPE;
 latest public.automation_incident_reopen_decisions%ROWTYPE;
BEGIN
 IF OLD.status IS DISTINCT FROM 'resolved' OR
    NEW.status IS DISTINCT FROM 'investigating' THEN
   RETURN NEW;
 END IF;
 SELECT * INTO p FROM public.automation_investigation_plans
   WHERE user_id=OLD.user_id AND incident_id=OLD.id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT * INTO latest FROM public.automation_incident_reopen_decisions
  WHERE user_id=OLD.user_id AND incident_id=OLD.id
  ORDER BY decision_sequence DESC LIMIT 1;
 IF p.stage NOT IN ('reviewed','closed') OR latest.id IS NULL OR
   latest.decision<>'approve' OR latest.incident_revision<>OLD.revision OR
   latest.plan_revision<>p.revision OR NOT EXISTS(
     SELECT 1 FROM public.automation_incident_evidence e
     WHERE e.id=latest.evidence_id AND e.user_id=OLD.user_id AND
       e.incident_id=OLD.id) THEN
   RAISE EXCEPTION 'Planned incident needs current approved manual reopening decision'
     USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_guard_planned_resolution()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.automation_investigation_plans%ROWTYPE;
  latest public.automation_incident_closure_decisions%ROWTYPE;
  n_evidence integer;n_steps integer;
BEGIN
 IF OLD.status IS NOT DISTINCT FROM NEW.status OR NEW.status<>'resolved' THEN
   RETURN NEW;
 END IF;
 SELECT * INTO p FROM public.automation_investigation_plans
   WHERE user_id=OLD.user_id AND incident_id=OLD.id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT count(*) INTO n_evidence FROM public.automation_incident_evidence
    WHERE user_id=OLD.user_id AND incident_id=OLD.id;
 SELECT count(*) INTO n_steps FROM public.automation_investigation_events
    WHERE user_id=OLD.user_id AND plan_id=p.id AND kind='step_acknowledged';
 SELECT * INTO latest FROM public.automation_incident_closure_decisions
   WHERE user_id=OLD.user_id AND incident_id=OLD.id
   ORDER BY decision_sequence DESC LIMIT 1;
 IF OLD.status<>'investigating' OR p.stage NOT IN ('reviewed','closed') OR
    n_evidence<1 OR n_steps<>jsonb_array_length(p.steps) OR
    latest.id IS NULL OR latest.decision<>'approve' OR
    latest.incident_revision<>OLD.revision OR latest.plan_revision<>p.revision THEN
   RAISE EXCEPTION 'Planned incident requires current approved manual closure decision'
      USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_guard_run_classification()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.automation_workflow_policies%ROWTYPE;
BEGIN
  IF NEW.trigger_type IS DISTINCT FROM OLD.trigger_type AND
      NEW.trigger_type IN ('webhook','scheduled') THEN
    SELECT * INTO p FROM public.automation_workflow_policies
      WHERE user_id=NEW.user_id AND workflow_id=NEW.workflow_id;
    IF FOUND AND (
      (NEW.trigger_type='webhook' AND p.allow_webhook=false)
      OR (NEW.trigger_type='scheduled' AND p.allow_schedule=false)) THEN
      RAISE EXCEPTION USING ERRCODE='P0001',
        MESSAGE='automation_policy_channel_denied';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_housekeep_approval_inbox(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE scrubbed integer;pruned integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_approval_requests
    SET status='expired',decided_at=pg_catalog.statement_timestamp(),
        input_ciphertext=NULL,input_nonce=NULL
    WHERE user_id=p_user_id AND status='pending'
      AND expires_at<=pg_catalog.statement_timestamp();
  GET DIAGNOSTICS scrubbed=ROW_COUNT;
  DELETE FROM public.automation_approval_requests
    WHERE user_id=p_user_id AND status<>'pending'
      AND created_at<pg_catalog.statement_timestamp()-interval '7 days';
  GET DIAGNOSTICS pruned=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'expired',scrubbed,'deleted',pruned);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_housekeep_github_issue_status(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE stale integer;removed integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_github_issue_status_checks
    SET state='failed',error_code='request_timeout',
        finished_at=pg_catalog.statement_timestamp()
    WHERE user_id=p_user_id AND state='reserved'
      AND created_at<=pg_catalog.statement_timestamp()-interval '30 seconds';
  GET DIAGNOSTICS stale=ROW_COUNT;
  DELETE FROM public.automation_github_issue_status_checks
    WHERE user_id=p_user_id AND state<>'reserved'
      AND created_at<=pg_catalog.statement_timestamp()-interval '7 days';
  GET DIAGNOSTICS removed=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'stale',stale,'removed',removed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_housekeep_github_issues(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE expired integer;uncertain integer;deleted integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_github_issue_drafts SET
    status='expired',decided_at=pg_catalog.statement_timestamp(),
    payload_ciphertext=NULL,payload_nonce=NULL
    WHERE user_id=p_user_id AND status='pending'
      AND expires_at<=pg_catalog.statement_timestamp();
  GET DIAGNOSTICS expired=ROW_COUNT;
  UPDATE public.automation_github_issue_drafts SET
    status='uncertain',finished_at=pg_catalog.statement_timestamp(),
    error_code='commit_unknown'
    WHERE user_id=p_user_id AND status='submitting'
      AND decided_at<=pg_catalog.statement_timestamp()-interval '90 seconds';
  GET DIAGNOSTICS uncertain=ROW_COUNT;
  DELETE FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND status NOT IN ('pending','submitting')
      AND created_at<=pg_catalog.statement_timestamp()-interval '7 days';
  GET DIAGNOSTICS deleted=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'expired',expired,
    'uncertain',uncertain,'deleted',deleted);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_audit_trace(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE items jsonb;total integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incidents
   WHERE id=p_incident_id AND user_id=p_user_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 WITH trace AS (
   SELECT 'incident_status'::text AS kind,ev.id::text AS ref,
     ev.created_at AS at,
     jsonb_build_object('state',ev.to_status,'type',ev.kind) AS metadata
   FROM public.automation_incident_events ev
   WHERE ev.user_id=p_user_id AND ev.incident_id=p_incident_id
   UNION ALL
   SELECT 'evidence_capture',ev.id::text,ev.captured_at,
     jsonb_build_object('evidenceKind',ev.evidence_kind,'sourceId',ev.source_id)
   FROM public.automation_incident_evidence ev
   WHERE ev.user_id=p_user_id AND ev.incident_id=p_incident_id
   UNION ALL
   SELECT 'plan_review',ev.id::text,ev.created_at,
     jsonb_build_object('stepKind',ev.step_kind,'type',ev.kind)
   FROM public.automation_investigation_events ev
   JOIN public.automation_investigation_plans p ON p.id=ev.plan_id
   WHERE ev.user_id=p_user_id AND p.user_id=p_user_id AND p.incident_id=p_incident_id
   UNION ALL
   SELECT 'closure_decision',ev.id::text,ev.created_at,
     jsonb_build_object('decision',ev.decision,'incidentRevision',ev.incident_revision)
   FROM public.automation_incident_closure_decisions ev
   WHERE ev.user_id=p_user_id AND ev.incident_id=p_incident_id
   UNION ALL
   SELECT 'reopen_decision',ev.id::text,ev.created_at,
     jsonb_build_object('decision',ev.decision,'reason',ev.reason,
       'incidentRevision',ev.incident_revision,'evidenceId',ev.evidence_id)
   FROM public.automation_incident_reopen_decisions ev
   WHERE ev.user_id=p_user_id AND ev.incident_id=p_incident_id
 ), counted AS (
   SELECT kind,ref,at,metadata FROM trace
 )
 SELECT count(*)::integer,
   COALESCE(jsonb_agg(jsonb_build_object(
     'kind',kind,'ref',ref,'recordedAt',at,'metadata',metadata)
     ORDER BY at,kind,ref),'[]'::jsonb)
 INTO total,items FROM counted;
 RETURN jsonb_build_object('ok',true,'source','owner_database_audit_trace',
   'incidentId',p_incident_id,'rows',items,'total',total,'truncated',false,
   'containsNotes',false,'containsCredentials',false,
   'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_closure_history(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE items jsonb;total integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incidents
   WHERE id=p_incident_id AND user_id=p_user_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 SELECT count(*) INTO total FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.decision_sequence ASC),
   '[]'::jsonb) INTO items FROM (
   SELECT id,decision,note,decision_sequence,incident_revision,plan_revision,evidence_count,
     acknowledged_steps,created_at
   FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND incident_id=p_incident_id
   ORDER BY decision_sequence ASC LIMIT 5
 ) x;
 RETURN jsonb_build_object('ok',true,'source','owner_closure_decision_history',
   'incidentId',p_incident_id,'rows',items,'total',total,
   'userAttestationOnly',true,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_closure_preflight(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
  p public.automation_investigation_plans%ROWTYPE;
  latest public.automation_incident_closure_decisions%ROWTYPE;
  n_evidence integer;n_steps integer;n_decisions integer;
  reviewed boolean;approved boolean;eligible boolean;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO p FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND incident_id=p_incident_id;
 IF NOT FOUND THEN
   RETURN jsonb_build_object('ok',true,'source','owner_incident_closure_metadata',
     'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
     'hasPlan',false,'governedClosureRequired',false,'planStage',NULL,
     'planRevision',NULL,'capturedEvidence',0,'acknowledgedSteps',0,'plannedSteps',0,
     'decisionCount',0,'latestDecision',NULL,'approvalCurrent',false,
     'eligibleForApproval',false,'readyToResolve',false,
     'legacyNoPlanPath',true,'externalExecutionTriggered',false);
 END IF;
 SELECT count(*) INTO n_evidence FROM public.automation_incident_evidence
   WHERE user_id=p_user_id AND incident_id=inc.id;
 SELECT count(*) INTO n_steps FROM public.automation_investigation_events
   WHERE user_id=p_user_id AND plan_id=p.id AND kind='step_acknowledged';
 SELECT count(*) INTO n_decisions FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND incident_id=inc.id;
 SELECT * INTO latest FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND incident_id=inc.id
   ORDER BY decision_sequence DESC LIMIT 1;
 reviewed:=p.stage IN ('reviewed','closed') AND
   n_steps=jsonb_array_length(p.steps);
 eligible:=inc.status='investigating' AND reviewed AND n_evidence>=1;
 approved:=eligible AND latest.id IS NOT NULL AND
   latest.decision='approve' AND
   latest.incident_revision=inc.revision AND
   latest.plan_revision=p.revision;
 RETURN jsonb_build_object('ok',true,'source','owner_incident_closure_metadata',
   'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
   'hasPlan',true,'governedClosureRequired',true,'planId',p.id,
   'planStage',p.stage,'planRevision',p.revision,
   'capturedEvidence',n_evidence,'acknowledgedSteps',n_steps,
   'plannedSteps',jsonb_array_length(p.steps),'decisionCount',n_decisions,
   'latestDecision',CASE WHEN latest.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id',latest.id,'decision',latest.decision,'createdAt',latest.created_at,
      'incidentRevision',latest.incident_revision,'planRevision',latest.plan_revision)
      END,'approvalCurrent',approved,'eligibleForApproval',eligible,
   'readyToResolve',approved,'legacyNoPlanPath',false,
   'externalExecutionTriggered',false,
   'externalDeliveryVerified',false,'workerLivenessVerified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_coverage_page(p_user_id uuid, p_page_size integer, p_before_created_at timestamp with time zone, p_before_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 rec record;
 result jsonb;
 rows jsonb:='[]'::jsonb;
 n integer:=0;
 inconsistent integer:=0;
 historical integer:=0;
 missing_evidence integer:=0;
 owner_total integer;
 has_more boolean:=false;
 next_time timestamptz;
 next_id uuid;
 inspected_at timestamptz;
BEGIN
 IF p_user_id IS NULL OR p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 20 OR
    ((p_before_created_at IS NULL) IS DISTINCT FROM (p_before_id IS NULL)) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_coverage_cursor');
 END IF;
 inspected_at:=pg_catalog.statement_timestamp();
 SELECT count(*)::integer INTO owner_total FROM public.automation_incidents
   WHERE user_id=p_user_id;
 FOR rec IN
   SELECT i.id,i.created_at FROM public.automation_incidents i
   WHERE i.user_id=p_user_id AND
    (p_before_created_at IS NULL OR
      (i.created_at,i.id)<(p_before_created_at,p_before_id))
   ORDER BY i.created_at DESC,i.id DESC LIMIT p_page_size+1
 LOOP
   IF n>=p_page_size THEN
     has_more:=true;EXIT;
   END IF;
   SELECT public.automation_incident_lifecycle_check(p_user_id,rec.id) INTO result;
   IF result->>'ok'<>'true' OR result->>'source'<>'owner_case_ledger_consistency' THEN
      RETURN jsonb_build_object('ok',false,'reason','coverage_case_failed');
   END IF;
   n:=n+1;
   IF result->>'consistent'='false' THEN inconsistent:=inconsistent+1; END IF;
   IF result->>'historicalClosedPlanAfterReopen'='true' THEN
     historical:=historical+1;
   END IF;
   IF (result->>'capturedEvidenceCount')::integer=0 THEN
     missing_evidence:=missing_evidence+1;
   END IF;
   next_time:=rec.created_at;next_id:=rec.id;
   rows:=rows||jsonb_build_array(jsonb_build_object(
     'incidentId',rec.id,'createdAt',rec.created_at,
     'status',result->'incidentStatus',
     'revision',result->'incidentRevision',
     'consistent',result->'consistent','findings',result->'findings',
     'hasPlan',result->'hasPlan','planStage',result->'planStage',
     'evidenceCount',result->'capturedEvidenceCount',
     'closureApprovalCurrent',result->'closureApprovalCurrent',
     'reopenApprovalCurrent',result->'reopenApprovalCurrent',
     'historicalClosedPlanAfterReopen',result->'historicalClosedPlanAfterReopen'
   ));
 END LOOP;
 RETURN jsonb_build_object(
   'ok',true,'source','owner_case_coverage_page',
   'ordering','created_at_desc_id_desc',
   'scope','best_effort_multi_request_not_atomic_snapshot',
   'checkedAt',inspected_at,'ownerCaseTotalAtRead',owner_total,
   'pageSize',p_page_size,'returned',n,'rows',rows,
   'requestedCursor',CASE WHEN p_before_created_at IS NULL THEN NULL
     ELSE jsonb_build_object('beforeCreatedAt',p_before_created_at,
       'beforeId',p_before_id) END,
   'pageInconsistent',inconsistent,
   'pageHistoricalClosedAfterReopen',historical,
   'pageCasesWithNoEvidence',missing_evidence,
   'hasMore',has_more,
   'nextCursor',CASE WHEN has_more THEN jsonb_build_object(
     'beforeCreatedAt',next_time,'beforeId',next_id) ELSE NULL END,
   'allOwnerCasesCheckedInSinglePage',
     p_before_created_at IS NULL AND NOT has_more,
   'transactionallyConsistentAcrossPages',false,
   'cryptographicIntegrityVerified',false,
   'workerLivenessVerified',false,'automatedFailureDetection',false,
   'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_daily_trend(p_user_id uuid, p_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE last_day date;first_day date;rows jsonb;created_total integer;
  resolved_total integer;
BEGIN
 IF p_user_id IS NULL OR p_days IS NULL OR p_days NOT IN (7,30) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 last_day:=(pg_catalog.statement_timestamp() AT TIME ZONE 'UTC')::date;
 first_day:=last_day-(p_days-1);
 WITH days AS (
   SELECT (first_day+g.n)::date AS day FROM generate_series(0,p_days-1) AS g(n)
 ), openings AS (
   SELECT (created_at AT TIME ZONE 'UTC')::date AS day,count(*) AS ct
   FROM public.automation_incidents
   WHERE user_id=p_user_id AND (created_at AT TIME ZONE 'UTC')::date BETWEEN first_day AND last_day
   GROUP BY 1
 ), resolutions AS (
   SELECT (created_at AT TIME ZONE 'UTC')::date AS day,count(*) AS ct
   FROM public.automation_incident_events
   WHERE user_id=p_user_id AND to_status='resolved'
     AND (created_at AT TIME ZONE 'UTC')::date BETWEEN first_day AND last_day
   GROUP BY 1
 )
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'date',days.day,'casesOpened',COALESCE(o.ct,0),
   'resolutionEvents',COALESCE(r.ct,0)) ORDER BY days.day),'[]'::jsonb),
   COALESCE(sum(o.ct),0),COALESCE(sum(r.ct),0)
 INTO rows,created_total,resolved_total
 FROM days LEFT JOIN openings o ON o.day=days.day
 LEFT JOIN resolutions r ON r.day=days.day;
 RETURN jsonb_build_object('ok',true,'source','recorded_incident_activity',
   'rangeDays',p_days,'timezone','UTC','days',rows,
   'casesOpened',created_total,'resolutionEvents',resolved_total,
   'automatedFailureDetection',false,'actualWorkerUptimeMeasured',false,
   'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_evidence_list(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE rows jsonb;total integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 SELECT count(*) INTO total FROM public.automation_incident_evidence
    WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.captured_at DESC,e.id DESC),
   '[]'::jsonb) INTO rows FROM (
   SELECT id,incident_id,evidence_kind,source_id,snapshot,captured_at
   FROM public.automation_incident_evidence
   WHERE user_id=p_user_id AND incident_id=p_incident_id
   ORDER BY captured_at DESC,id DESC LIMIT 8
 ) e;
 RETURN jsonb_build_object('ok',true,'source','persisted_owner_evidence',
   'incidentId',p_incident_id,'rows',rows,'total',total,
   'rawInputsIncluded',false,'rawOutputsIncluded',false,
   'liveWorkerVerified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_inbox(p_user_id uuid, p_status text, p_severity text, p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE items jsonb;total integer;by_status jsonb;
BEGIN
 IF p_user_id IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 30 OR
    (p_status IS NOT NULL AND p_status NOT IN ('open','investigating','resolved')) OR
    (p_severity IS NOT NULL AND p_severity NOT IN ('low','medium','high')) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT count(*) INTO total FROM public.automation_incidents
   WHERE user_id=p_user_id AND
    (p_status IS NULL OR status=p_status) AND
    (p_severity IS NULL OR severity=p_severity);
 SELECT COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.updated_at DESC,i.id DESC),
    '[]'::jsonb) INTO items FROM (
    SELECT id,source_kind,source_id,workflow_id,title,severity,status,revision,
      source_evidence,created_at,updated_at
    FROM public.automation_incidents
    WHERE user_id=p_user_id AND
      (p_status IS NULL OR status=p_status) AND
      (p_severity IS NULL OR severity=p_severity)
    ORDER BY updated_at DESC,id DESC LIMIT p_limit
 ) i;
 SELECT jsonb_build_object(
    'open',count(*) FILTER(WHERE status='open'),
    'investigating',count(*) FILTER(WHERE status='investigating'),
    'resolved',count(*) FILTER(WHERE status='resolved'),
    'highUnresolved',count(*) FILTER(WHERE severity='high' AND status<>'resolved'),
    'scheduleSources',count(*) FILTER(WHERE source_kind LIKE 'schedule_%'),
    'runReviewSources',count(*) FILTER(WHERE source_kind='completed_run_review')
 ) INTO by_status FROM public.automation_incidents WHERE user_id=p_user_id;
 RETURN jsonb_build_object('ok',true,'source','owner_recorded_incidents',
   'rows',items,'totalMatching',total,'included',jsonb_array_length(items),
   'truncated',total>jsonb_array_length(items),'counts',by_status,
   'allFailuresMeasured',false,'autoRecoveryEnabled',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_lifecycle_check(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
 p public.automation_investigation_plans%ROWTYPE;
 last_status text;
 incident_events integer;incident_open_events integer;bad_transitions integer;
 plan_events integer;plan_steps integer;plan_ack integer;
 reviewed_events integer;closed_events integer;unplanned_acks integer;
 review_event_id bigint;close_event_id bigint;
 evidence_count integer;closure_count integer;reopen_count integer;
 audit_count integer;trace_result jsonb;findings text[]:=ARRAY[]::text[];
 last_closure public.automation_incident_closure_decisions%ROWTYPE;
 last_reopen public.automation_incident_reopen_decisions%ROWTYPE;
 closure_current boolean:=false;reopen_current boolean:=false;
 plan_stage text;plan_revision integer;has_plan boolean;
 historical_review boolean:=false;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
  RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
  WHERE id=p_incident_id AND user_id=p_user_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 WITH chain AS (
   SELECT id,kind,from_status,to_status,
    row_number() OVER(ORDER BY id) AS ordinal,
    lag(to_status) OVER(ORDER BY id) AS previous_to_status
   FROM public.automation_incident_events
   WHERE user_id=p_user_id AND incident_id=p_incident_id
 )
 SELECT count(*)::integer,
  count(*) FILTER(WHERE kind='opened')::integer,
  count(*) FILTER(WHERE
    (ordinal=1 AND (kind<>'opened' OR
      from_status IS NOT NULL OR to_status<>'open')) OR
    (ordinal>1 AND (kind<>'transition' OR
      from_status IS DISTINCT FROM previous_to_status OR
      from_status IS NOT DISTINCT FROM to_status)))::integer
 INTO incident_events,incident_open_events,bad_transitions
 FROM chain;
 SELECT to_status INTO last_status FROM public.automation_incident_events
  WHERE user_id=p_user_id AND incident_id=p_incident_id ORDER BY id DESC LIMIT 1;
 IF incident_events<1 OR incident_open_events<>1 OR bad_transitions<>0 THEN
  findings:=array_append(findings,'incident_event_chain_inconsistent');
 END IF;
 IF inc.status IS DISTINCT FROM last_status THEN
  findings:=array_append(findings,'incident_status_mismatch');
 END IF;
 IF inc.revision<>incident_events THEN
  findings:=array_append(findings,'incident_revision_mismatch');
 END IF;
 SELECT count(*) INTO evidence_count FROM public.automation_incident_evidence
  WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT count(*) INTO closure_count FROM public.automation_incident_closure_decisions
  WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT count(*) INTO reopen_count FROM public.automation_incident_reopen_decisions
  WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT * INTO p FROM public.automation_investigation_plans
  WHERE user_id=p_user_id AND incident_id=p_incident_id;
 has_plan:=FOUND;
 IF has_plan THEN
  plan_stage:=p.stage;plan_revision:=p.revision;
  plan_steps:=jsonb_array_length(p.steps);
  SELECT count(*)::integer,
    count(*) FILTER(WHERE kind='step_acknowledged')::integer,
    count(*) FILTER(WHERE kind='reviewed')::integer,
    count(*) FILTER(WHERE kind='closed')::integer,
    count(*) FILTER(WHERE kind='step_acknowledged' AND
      (step_kind IS NULL OR NOT (p.steps ? step_kind)))::integer,
    min(id) FILTER(WHERE kind='reviewed'),
    min(id) FILTER(WHERE kind='closed')
  INTO plan_events,plan_ack,reviewed_events,closed_events,unplanned_acks,
    review_event_id,close_event_id
  FROM public.automation_investigation_events
  WHERE user_id=p_user_id AND plan_id=p.id;
  IF p.revision<>1+plan_events THEN
   findings:=array_append(findings,'plan_revision_mismatch');
  END IF;
  IF evidence_count<1 THEN
   findings:=array_append(findings,'plan_evidence_missing');
  END IF;
  IF unplanned_acks<>0 OR plan_ack>plan_steps THEN
   findings:=array_append(findings,'plan_step_attestation_mismatch');
  END IF;
  IF NOT (
    (p.stage='draft' AND reviewed_events=0 AND closed_events=0) OR
    (p.stage='reviewed' AND reviewed_events=1 AND closed_events=0
      AND plan_ack=plan_steps) OR
    (p.stage='closed' AND reviewed_events=1 AND closed_events=1
      AND plan_ack=plan_steps AND close_event_id>review_event_id)
  ) THEN
   findings:=array_append(findings,'plan_stage_event_mismatch');
  END IF;
  IF review_event_id IS NOT NULL AND EXISTS(
    SELECT 1 FROM public.automation_investigation_events e
    WHERE e.user_id=p_user_id AND e.plan_id=p.id AND
      e.kind='step_acknowledged' AND e.id>review_event_id
  ) THEN
    findings:=array_append(findings,'late_review_attestation');
  END IF;
  SELECT * INTO last_closure FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND incident_id=p_incident_id
   ORDER BY decision_sequence DESC LIMIT 1;
  closure_current:=inc.status='investigating' AND
   p.stage IN ('reviewed','closed') AND plan_ack=plan_steps AND
   evidence_count>0 AND last_closure.id IS NOT NULL AND
   last_closure.decision='approve' AND
   last_closure.incident_revision=inc.revision AND
   last_closure.plan_revision=p.revision;
  SELECT * INTO last_reopen FROM public.automation_incident_reopen_decisions
   WHERE user_id=p_user_id AND incident_id=p_incident_id
   ORDER BY decision_sequence DESC LIMIT 1;
  reopen_current:=inc.status='resolved' AND p.stage IN ('reviewed','closed')
   AND evidence_count>0 AND last_reopen.id IS NOT NULL AND
   last_reopen.decision='approve' AND
   last_reopen.incident_revision=inc.revision AND
   last_reopen.plan_revision=p.revision AND EXISTS(
    SELECT 1 FROM public.automation_incident_evidence e
    WHERE e.user_id=p_user_id AND e.incident_id=p_incident_id
      AND e.id=last_reopen.evidence_id
   );
  historical_review:=p.stage='closed' AND inc.status='investigating' AND
    EXISTS(SELECT 1 FROM public.automation_incident_events ev
     WHERE ev.user_id=p_user_id AND ev.incident_id=p_incident_id AND
      ev.from_status='resolved' AND ev.to_status='investigating');
 ELSE
  plan_stage:=NULL;plan_revision:=NULL;plan_steps:=0;plan_events:=0;
  plan_ack:=0;reviewed_events:=0;closed_events:=0;
  IF closure_count>0 OR reopen_count>0 THEN
   findings:=array_append(findings,'orphaned_governance_decisions');
  END IF;
 END IF;
 -- This cross-check compares separately counted rows with their metadata
 -- projection. It is NOT a cryptographic integrity signature.
 audit_count:=incident_events+evidence_count+plan_events+closure_count+reopen_count;
 SELECT public.automation_incident_audit_trace(p_user_id,p_incident_id)
  INTO trace_result;
 IF trace_result->>'ok'<>'true' OR
    (trace_result->>'total')::integer IS DISTINCT FROM audit_count THEN
  findings:=array_append(findings,'audit_projection_count_mismatch');
 END IF;
 RETURN jsonb_build_object(
  'ok',true,'source','owner_case_ledger_consistency',
  'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
  'incidentEventCount',incident_events,'latestIncidentEventStatus',last_status,
  'capturedEvidenceCount',evidence_count,'hasPlan',has_plan,
  'planStage',plan_stage,'planRevision',plan_revision,
  'plannedSteps',plan_steps,'acknowledgedSteps',plan_ack,
  'planEventCount',plan_events,'closureDecisionCount',closure_count,
  'reopenDecisionCount',reopen_count,'auditLedgerCount',audit_count,
  'auditProjectionCount',trace_result->'total',
  'closureApprovalCurrent',closure_current,'reopenApprovalCurrent',reopen_current,
  'historicalClosedPlanAfterReopen',historical_review,
  'consistent',cardinality(findings)=0,'findings',to_jsonb(findings),
  'automatedDetectionEnabled',false,'cryptographicIntegrityVerified',false,
  'workerLivenessVerified',false,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_operational_report(p_user_id uuid, p_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE t timestamptz;created_count integer;resolved_event_count integer;
 open_count integer;investigating_count integer;resolved_count integer;
 high_unresolved integer;older24 integer;older7 integer;
 source_failed integer;source_lease integer;source_quarantine integer;source_run integer;
 severity_low integer;severity_medium integer;severity_high integer;
 evidence_count integer;with_evidence integer;without_evidence integer;
 top_workflows jsonb;generated timestamptz;
BEGIN
 IF p_user_id IS NULL OR p_days IS NULL OR p_days NOT IN (7,30) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 generated:=pg_catalog.statement_timestamp();
 t:=generated-pg_catalog.make_interval(days=>p_days);
 SELECT count(*) FILTER(WHERE created_at>=t),
  count(*) FILTER(WHERE status='open'),
  count(*) FILTER(WHERE status='investigating'),
  count(*) FILTER(WHERE status='resolved'),
  count(*) FILTER(WHERE status<>'resolved' AND severity='high'),
  count(*) FILTER(WHERE status<>'resolved' AND created_at<generated-interval '24 hours'),
  count(*) FILTER(WHERE status<>'resolved' AND created_at<generated-interval '7 days'),
  count(*) FILTER(WHERE created_at>=t AND source_kind='schedule_failed'),
  count(*) FILTER(WHERE created_at>=t AND source_kind='schedule_expired_lease'),
  count(*) FILTER(WHERE created_at>=t AND source_kind='schedule_quarantine'),
  count(*) FILTER(WHERE created_at>=t AND source_kind='completed_run_review'),
  count(*) FILTER(WHERE created_at>=t AND severity='low'),
  count(*) FILTER(WHERE created_at>=t AND severity='medium'),
  count(*) FILTER(WHERE created_at>=t AND severity='high')
 INTO created_count,open_count,investigating_count,resolved_count,
   high_unresolved,older24,older7,source_failed,source_lease,
   source_quarantine,source_run,severity_low,severity_medium,severity_high
 FROM public.automation_incidents WHERE user_id=p_user_id;
 SELECT count(*) INTO resolved_event_count FROM public.automation_incident_events
   WHERE user_id=p_user_id AND to_status='resolved' AND created_at>=t;
 SELECT count(*) INTO evidence_count FROM public.automation_incident_evidence
   WHERE user_id=p_user_id AND captured_at>=t;
 SELECT count(*) FILTER(WHERE EXISTS(
    SELECT 1 FROM public.automation_incident_evidence e WHERE
    e.user_id=i.user_id AND e.incident_id=i.id)),
    count(*) FILTER(WHERE NOT EXISTS(
    SELECT 1 FROM public.automation_incident_evidence e WHERE
    e.user_id=i.user_id AND e.incident_id=i.id))
 INTO with_evidence,without_evidence
 FROM public.automation_incidents i
 WHERE i.user_id=p_user_id AND i.status<>'resolved';
 SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.unresolved_cases DESC,v.workflow_id),
   '[]'::jsonb) INTO top_workflows FROM (
   SELECT workflow_id,count(*) AS unresolved_cases
   FROM public.automation_incidents
   WHERE user_id=p_user_id AND status<>'resolved' AND workflow_id IS NOT NULL
   GROUP BY workflow_id ORDER BY count(*) DESC,workflow_id ASC LIMIT 5
 ) v;
 RETURN jsonb_build_object('ok',true,'source','database_incident_reporting',
   'generatedAt',generated,'rangeDays',p_days,
   'casesOpenedInWindow',created_count,
   'resolutionEventsInWindow',resolved_event_count,
   'currentOpen',open_count,'currentInvestigating',investigating_count,
   'currentResolved',resolved_count,'currentHighUnresolved',high_unresolved,
   'unresolvedOlder24h',older24,'unresolvedOlder7d',older7,
   'sourcesInWindow',jsonb_build_object('failedSchedule',source_failed,
     'expiredLease',source_lease,'quarantine',source_quarantine,
     'manualRunReview',source_run),
   'severitiesInWindow',jsonb_build_object('low',severity_low,
     'medium',severity_medium,'high',severity_high),
   'capturedEvidenceInWindow',evidence_count,
   'currentUnresolvedWithEvidence',with_evidence,
   'currentUnresolvedWithoutEvidence',without_evidence,
   'topUnresolvedWorkflows',top_workflows,
   'allFailureAttemptsMeasured',false,'automaticDetectionEnabled',false,
   'externalDeliveryVerified',false,'recoveryExecuted',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_readiness_report(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE total integer;status_open integer;status_investigating integer;
 status_resolved integer;high_unresolved integer;older24 integer;
 evidence_covered integer;evidence_missing integer;
 plan_draft integer;plan_reviewed integer;plan_closed integer;
 case_rec record;item jsonb;rows jsonb:='[]'::jsonb;
 sampled integer:=0;issues integer:=0;historical integer:=0;generated timestamptz;
BEGIN
 IF p_user_id IS NULL THEN
  RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 generated:=pg_catalog.statement_timestamp();
 SELECT count(*)::integer,
   count(*) FILTER(WHERE status='open')::integer,
   count(*) FILTER(WHERE status='investigating')::integer,
   count(*) FILTER(WHERE status='resolved')::integer,
   count(*) FILTER(WHERE severity='high' AND status<>'resolved')::integer,
   count(*) FILTER(WHERE status<>'resolved' AND
     created_at<generated-interval '24 hours')::integer,
   count(*) FILTER(WHERE status<>'resolved' AND EXISTS(
     SELECT 1 FROM public.automation_incident_evidence e
     WHERE e.user_id=i.user_id AND e.incident_id=i.id))::integer,
   count(*) FILTER(WHERE status<>'resolved' AND NOT EXISTS(
     SELECT 1 FROM public.automation_incident_evidence e
     WHERE e.user_id=i.user_id AND e.incident_id=i.id))::integer
 INTO total,status_open,status_investigating,status_resolved,
   high_unresolved,older24,evidence_covered,evidence_missing
 FROM public.automation_incidents i WHERE i.user_id=p_user_id;
 SELECT count(*) FILTER(WHERE stage='draft')::integer,
  count(*) FILTER(WHERE stage='reviewed')::integer,
  count(*) FILTER(WHERE stage='closed')::integer
 INTO plan_draft,plan_reviewed,plan_closed
 FROM public.automation_investigation_plans WHERE user_id=p_user_id;
 FOR case_rec IN
   SELECT id FROM public.automation_incidents
   WHERE user_id=p_user_id
   ORDER BY updated_at DESC,id DESC LIMIT 30
 LOOP
   SELECT public.automation_incident_lifecycle_check(p_user_id,case_rec.id) INTO item;
   sampled:=sampled+1;
   IF item->>'consistent'='false' THEN issues:=issues+1; END IF;
   IF item->>'historicalClosedPlanAfterReopen'='true' THEN
     historical:=historical+1;
   END IF;
   rows:=rows||jsonb_build_array(jsonb_build_object(
     'incidentId',case_rec.id,
     'status',item->'incidentStatus','consistent',item->'consistent',
     'findings',item->'findings','hasPlan',item->'hasPlan',
     'planStage',item->'planStage',
     'evidenceCount',item->'capturedEvidenceCount',
     'closureApprovalCurrent',item->'closureApprovalCurrent',
     'reopenApprovalCurrent',item->'reopenApprovalCurrent',
     'historicalClosedPlanAfterReopen',
       item->'historicalClosedPlanAfterReopen'));
 END LOOP;
 RETURN jsonb_build_object(
   'ok',true,'source','owner_actual_case_readiness',
   'generatedAt',generated,'totalOwnerCases',total,
   'currentOpen',status_open,'currentInvestigating',status_investigating,
   'currentResolved',status_resolved,'currentHighUnresolved',high_unresolved,
   'currentUnresolvedOlder24h',older24,
   'currentUnresolvedWithEvidence',evidence_covered,
   'currentUnresolvedWithoutEvidence',evidence_missing,
   'planDraft',plan_draft,'planReviewed',plan_reviewed,'planClosed',plan_closed,
   'recentSampleLimit',30,'recentCasesScanned',sampled,
   'recentSampleTruncated',total>sampled,
   'inconsistentCasesInRecentSample',issues,
   'historicallyClosedPlansInRecentSample',historical,
   'recentCases',rows,
   'allCasesIntegrityChecked',total<=sampled,
   'cryptographicIntegrityVerified',false,
   'automaticFailuresMeasured',false,
   'workerLivenessVerified',false,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_recovery_check(p_user_id uuid, p_quarantine_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE q public.automation_schedule_quarantines%ROWTYPE;
  s public.automation_schedules%ROWTYPE;
  r public.automation_recovery_reviews%ROWTYPE;
  present boolean;at_revision boolean;idle boolean;reviewed boolean;
BEGIN
 IF p_user_id IS NULL OR p_quarantine_key IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO q FROM public.automation_schedule_quarantines
   WHERE user_id=p_user_id AND request_key=p_quarantine_key;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO s FROM public.automation_schedules
   WHERE user_id=p_user_id AND id=q.schedule_id;
 present:=FOUND;
 SELECT * INTO r FROM public.automation_recovery_reviews
   WHERE user_id=p_user_id AND quarantine_request_key=p_quarantine_key;
 reviewed:=FOUND;
 at_revision:=present AND s.revision=q.new_revision;
 idle:=present AND s.lease_token IS NULL AND s.lease_expires_at IS NULL;
 RETURN jsonb_build_object('ok',true,'source','real_quarantine_and_schedule',
   'quarantineKey',q.request_key,'scheduleId',q.schedule_id,
   'expectedRevision',q.new_revision,'currentRevision',CASE WHEN present THEN s.revision ELSE NULL END,
   'scheduleExists',present,'stillDisabled',present AND NOT s.enabled,
   'sameRevision',at_revision,'noLease',idle,
   'reviewExists',reviewed,'reviewDecision',CASE WHEN reviewed THEN r.decision ELSE NULL END,
   'manualReviewEligible',present AND NOT s.enabled AND at_revision AND idle AND NOT reviewed,
   'separateManualRestoreConsideration',present AND NOT s.enabled AND
     at_revision AND idle AND reviewed AND r.decision='reviewed_for_manual_restore',
   'automaticRestore',false,'executed',false,'workerLivenessVerified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_reopen_history(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE items jsonb;total integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incidents
   WHERE id=p_incident_id AND user_id=p_user_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 SELECT count(*) INTO total FROM public.automation_incident_reopen_decisions
   WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.decision_sequence),'[]'::jsonb)
 INTO items FROM (
   SELECT id,decision_sequence,decision,reason,note,evidence_id,
     incident_revision,plan_revision,created_at
   FROM public.automation_incident_reopen_decisions
   WHERE user_id=p_user_id AND incident_id=p_incident_id
   ORDER BY decision_sequence LIMIT 5
 ) v;
 RETURN jsonb_build_object('ok',true,'source','owner_reopen_history',
  'incidentId',p_incident_id,'rows',items,'total',total,
  'userAttestationOnly',true,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_reopen_preflight(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
 p public.automation_investigation_plans%ROWTYPE;
 latest public.automation_incident_reopen_decisions%ROWTYPE;
 n_evidence integer;n_decisions integer;eligible boolean;approved boolean;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO p FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND incident_id=p_incident_id;
 IF NOT FOUND THEN
   RETURN jsonb_build_object('ok',true,'source','owner_reopen_metadata',
     'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
     'hasPlan',false,'governedReopenRequired',false,'planRevision',NULL,
     'planStage',NULL,'evidenceCount',0,'decisionCount',0,'latestDecision',NULL,
     'eligibleForReview',false,'approvalCurrent',false,'readyToReopen',false,
     'legacyNoPlanPath',true,'externalExecutionTriggered',false);
 END IF;
 SELECT count(*) INTO n_evidence FROM public.automation_incident_evidence
  WHERE user_id=p_user_id AND incident_id=inc.id;
 SELECT count(*) INTO n_decisions FROM public.automation_incident_reopen_decisions
  WHERE user_id=p_user_id AND incident_id=inc.id;
 SELECT * INTO latest FROM public.automation_incident_reopen_decisions
  WHERE user_id=p_user_id AND incident_id=inc.id
  ORDER BY decision_sequence DESC LIMIT 1;
 eligible:=inc.status='resolved' AND p.stage IN ('reviewed','closed') AND n_evidence>=1;
 approved:=eligible AND latest.id IS NOT NULL AND latest.decision='approve'
   AND latest.incident_revision=inc.revision AND latest.plan_revision=p.revision
   AND EXISTS(SELECT 1 FROM public.automation_incident_evidence e
     WHERE e.id=latest.evidence_id AND e.user_id=p_user_id AND e.incident_id=inc.id);
 RETURN jsonb_build_object('ok',true,'source','owner_reopen_metadata',
   'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
   'hasPlan',true,'governedReopenRequired',true,'planId',p.id,
   'planRevision',p.revision,'planStage',p.stage,
   'evidenceCount',n_evidence,'decisionCount',n_decisions,
   'latestDecision',CASE WHEN latest.id IS NULL THEN NULL ELSE jsonb_build_object(
     'id',latest.id,'decision',latest.decision,'reason',latest.reason,
     'evidenceId',latest.evidence_id,'incidentRevision',latest.incident_revision,
     'planRevision',latest.plan_revision,'createdAt',latest.created_at) END,
   'eligibleForReview',eligible,'approvalCurrent',approved,
   'readyToReopen',approved,'legacyNoPlanPath',false,
   'externalExecutionTriggered',false,'externalDeliveryVerified',false,
   'workerLivenessVerified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_incident_timeline(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE events jsonb;count_events integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incidents
    WHERE id=p_incident_id AND user_id=p_user_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 SELECT count(*) INTO count_events FROM public.automation_incident_events
   WHERE incident_id=p_incident_id AND user_id=p_user_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.id ASC),
   '[]'::jsonb) INTO events FROM (
   SELECT id,kind,from_status,to_status,note,created_at
   FROM public.automation_incident_events
   WHERE incident_id=p_incident_id AND user_id=p_user_id
   ORDER BY id ASC LIMIT 30
 ) e;
 RETURN jsonb_build_object('ok',true,'incidentId',p_incident_id,
   'events',events,'total',count_events,'truncated',count_events>30);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_instantiate_template(p_user_id uuid, p_template_id text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE t public.automation_template_catalog%ROWTYPE;
  claim public.automation_template_instantiations%ROWTYPE;
  wf public.automation_workflows%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_template_id IS NULL
    OR char_length(p_template_id)>40 OR p_request_key IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO claim FROM public.automation_template_instantiations
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF claim.template_id<>p_template_id THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    IF claim.workflow_id IS NULL OR NOT EXISTS(
      SELECT 1 FROM public.automation_workflows
        WHERE id=claim.workflow_id AND user_id=p_user_id) THEN
      RETURN jsonb_build_object('ok',false,'reason','template_copy_deleted');
    END IF;
    RETURN jsonb_build_object('ok',true,'replayed',true,
      'workflow_id',claim.workflow_id,'template_id',claim.template_id);
  END IF;
  SELECT * INTO t FROM public.automation_template_catalog
    WHERE id=p_template_id AND version=1;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','unknown_template'); END IF;
  IF (SELECT count(*) FROM public.automation_workflows WHERE user_id=p_user_id)>=20 THEN
    RETURN jsonb_build_object('ok',false,'reason','workflow_limit');
  END IF;
  INSERT INTO public.automation_workflows(
    user_id,name,steps,source_template_id,source_template_version
  ) VALUES (p_user_id,t.name,t.steps,t.id,t.version)
  RETURNING * INTO wf;
  INSERT INTO public.automation_template_instantiations(
    user_id,request_key,template_id,workflow_id
  ) VALUES(p_user_id,p_request_key,t.id,wf.id);
  RETURN jsonb_build_object('ok',true,'replayed',false,'workflow_id',wf.id,
    'template_id',t.id,'revision',wf.revision,'active',wf.active);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_mark_github_issue_previewed(p_user_id uuid, p_draft_id uuid, p_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.automation_github_issue_connections%ROWTYPE;
  d public.automation_github_issue_drafts%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_draft_id IS NULL OR p_version IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO d FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND id=p_draft_id AND status='pending'
      AND expires_at>pg_catalog.statement_timestamp();
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_pending'); END IF;
  SELECT * INTO c FROM public.automation_github_issue_connections
    WHERE user_id=p_user_id AND enabled=true AND scope='github_issue_create'
      AND version=p_version AND version=d.connection_version
      AND lower(repo_owner)=lower(d.repo_owner)
      AND lower(repo_name)=lower(d.repo_name);
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','connection_changed'); END IF;
  UPDATE public.automation_github_issue_drafts
    SET previewed_at=pg_catalog.statement_timestamp()
    WHERE user_id=p_user_id AND id=p_draft_id AND status='pending';
  RETURN jsonb_build_object('ok',true,'draft_id',d.id,
    'previewed_at',pg_catalog.statement_timestamp());
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_observability_snapshot(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE runs24 integer; runs7 integer; man24 integer; web24 integer;
  sch24 integer; maxrun timestamptz;
  webhook_enabled integer; webhook_paused integer;
  sch_enabled integer; sch_failed integer; sch_expired_lease integer;
  sch_live_lease integer; pending_approvals integer; stale_approvals integer;
  approvals_rejected integer; policies_paused integer; recent_export integer;
  recent_quarantine integer;
BEGIN
 IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 SELECT count(*),count(*) FILTER(WHERE trigger_type='manual'),
   count(*) FILTER(WHERE trigger_type='webhook'),
   count(*) FILTER(WHERE trigger_type='scheduled'),max(created_at)
   INTO runs24,man24,web24,sch24,maxrun
   FROM public.automation_runs
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO runs7 FROM public.automation_runs
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '7 days';
 SELECT count(*) FILTER(WHERE enabled),
   count(*) FILTER(WHERE NOT enabled)
   INTO webhook_enabled,webhook_paused FROM public.automation_webhook_triggers
   WHERE user_id=p_user_id;
 SELECT count(*) FILTER(WHERE enabled),
   count(*) FILTER(WHERE last_status='failed'),
   count(*) FILTER(WHERE lease_token IS NOT NULL
      AND lease_expires_at<=pg_catalog.statement_timestamp()),
   count(*) FILTER(WHERE lease_token IS NOT NULL
      AND lease_expires_at>pg_catalog.statement_timestamp())
   INTO sch_enabled,sch_failed,sch_expired_lease,sch_live_lease
   FROM public.automation_schedules WHERE user_id=p_user_id;
 SELECT count(*) FILTER(WHERE status='pending' AND
      expires_at>pg_catalog.statement_timestamp()),
   count(*) FILTER(WHERE status='pending' AND
      expires_at<=pg_catalog.statement_timestamp()),
   count(*) FILTER(WHERE status='rejected')
   INTO pending_approvals,stale_approvals,approvals_rejected
   FROM public.automation_approval_requests WHERE user_id=p_user_id;
 SELECT count(*) INTO policies_paused
  FROM public.automation_workflows WHERE user_id=p_user_id AND active=false;
 SELECT count(*) INTO recent_export FROM public.automation_audit_exports
  WHERE user_id=p_user_id AND created_at>
    pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO recent_quarantine FROM public.automation_schedule_quarantines
  WHERE user_id=p_user_id AND created_at>
    pg_catalog.statement_timestamp()-interval '24 hours';
 RETURN jsonb_build_object(
   'ok',true,'source','measured_database_metadata',
   'runs24h',runs24,'runs7d',runs7,'manual24h',man24,
   'webhook24h',web24,'scheduled24h',sch24,'lastCompletedAt',maxrun,
   'enabledWebhooks',webhook_enabled,'disabledWebhooks',webhook_paused,
   'enabledSchedules',sch_enabled,'failedScheduleStates',sch_failed,
   'expiredScheduleLeases',sch_expired_lease,'activeScheduleLeases',sch_live_lease,
   'pendingApprovals',pending_approvals,'pastDuePendingApprovals',stale_approvals,
   'rejectedApprovalStates',approvals_rejected,'pausedWorkflows',policies_paused,
   'auditExports24h',recent_export,'auditExportLimit24h',5,
   'quarantines24h',recent_quarantine,'quarantineLimit24h',5,
   'successfulExecutionsOnly',true,'allAttemptFailuresMeasured',false,
   'liveWorkerVerified',false,'externalDeliveryVerified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_open_incident(p_user_id uuid, p_source_kind text, p_source_id uuid, p_title text, p_severity text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE old public.automation_incidents%ROWTYPE;
  new_inc public.automation_incidents%ROWTYPE;
  s public.automation_schedules%ROWTYPE;
  q public.automation_schedule_quarantines%ROWTYPE;
  r public.automation_runs%ROWTYPE;
  evidence jsonb;source_workflow uuid;used integer;
BEGIN
 IF p_user_id IS NULL OR p_request_key IS NULL OR p_source_id IS NULL OR
    p_source_kind NOT IN ('schedule_failed','schedule_expired_lease',
      'schedule_quarantine','completed_run_review') OR p_source_kind IS NULL OR
    p_severity NOT IN ('low','medium','high') OR p_severity IS NULL OR
    p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 8 AND 100 OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 8 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO old FROM public.automation_incidents
   WHERE user_id=p_user_id AND creation_key=p_request_key;
 IF FOUND THEN
   IF old.source_kind IS DISTINCT FROM p_source_kind OR
      old.source_id IS DISTINCT FROM p_source_id OR
      old.title IS DISTINCT FROM btrim(p_title) OR
      old.severity IS DISTINCT FROM p_severity OR
      NOT EXISTS(SELECT 1 FROM public.automation_incident_events
        WHERE incident_id=old.id AND user_id=p_user_id AND kind='opened'
          AND note=btrim(p_note)) THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,'incidentId',old.id,
     'status',old.status,'revision',old.revision);
 END IF;
 IF EXISTS(SELECT 1 FROM public.automation_incidents
   WHERE user_id=p_user_id AND source_kind=p_source_kind AND source_id=p_source_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','already_reported');
 END IF;
 SELECT count(*) INTO used FROM public.automation_incidents
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '24 hours';
 IF used>=10 THEN RETURN jsonb_build_object('ok',false,'reason','incident_daily_limit'); END IF;
 SELECT count(*) INTO used FROM public.automation_incidents
   WHERE user_id=p_user_id AND status<>'resolved';
 IF used>=20 THEN RETURN jsonb_build_object('ok',false,'reason','incident_open_limit'); END IF;
 IF p_source_kind IN ('schedule_failed','schedule_expired_lease') THEN
   SELECT * INTO s FROM public.automation_schedules
     WHERE id=p_source_id AND user_id=p_user_id;
   IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','evidence_not_found'); END IF;
   IF p_source_kind='schedule_failed' AND s.last_status<>'failed' THEN
     RETURN jsonb_build_object('ok',false,'reason','evidence_not_ready');
   END IF;
   IF p_source_kind='schedule_expired_lease' AND NOT
      (s.lease_token IS NOT NULL AND
       s.lease_expires_at<=pg_catalog.statement_timestamp()) THEN
     RETURN jsonb_build_object('ok',false,'reason','evidence_not_ready');
   END IF;
   source_workflow:=s.workflow_id;
   evidence:=jsonb_build_object('scheduleId',s.id,
     'scheduleRevision',s.revision,'observedStatus',s.last_status,
     'attempts',s.attempt_count,'leaseExpired',
     s.lease_token IS NOT NULL AND
       s.lease_expires_at<=pg_catalog.statement_timestamp());
 ELSIF p_source_kind='schedule_quarantine' THEN
   SELECT * INTO q FROM public.automation_schedule_quarantines
     WHERE user_id=p_user_id AND request_key=p_source_id;
   IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','evidence_not_found'); END IF;
   SELECT workflow_id INTO source_workflow FROM public.automation_schedules
     WHERE id=q.schedule_id AND user_id=p_user_id;
   evidence:=jsonb_build_object('quarantineReceiptId',q.request_key,
      'scheduleId',q.schedule_id,'quarantineReason',q.reason,
      'scheduleRevisionAfterHold',q.new_revision,'quarantinedAt',q.created_at);
 ELSE
   SELECT * INTO r FROM public.automation_runs
     WHERE id=p_source_id AND user_id=p_user_id;
   IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','evidence_not_found'); END IF;
   source_workflow:=r.workflow_id;
   evidence:=jsonb_build_object('runId',r.id,'completedAt',r.created_at,
     'channel',r.trigger_type,'workflowRevision',r.workflow_revision,
     'inputLines',r.input_lines,'outputLines',r.output_lines);
 END IF;
 INSERT INTO public.automation_incidents(
   user_id,creation_key,source_kind,source_id,workflow_id,title,severity,source_evidence
 ) VALUES(p_user_id,p_request_key,p_source_kind,p_source_id,source_workflow,
   btrim(p_title),p_severity,evidence) RETURNING * INTO new_inc;
 INSERT INTO public.automation_incident_events(
   user_id,incident_id,request_key,kind,from_status,to_status,note
 ) VALUES(p_user_id,new_inc.id,p_request_key,'opened',NULL,'open',btrim(p_note));
 RETURN jsonb_build_object('ok',true,'replayed',false,'incidentId',new_inc.id,
   'status',new_inc.status,'revision',new_inc.revision);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prepare_audit_export(p_user_id uuid, p_request_key uuid, p_workflow_id uuid, p_channel text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE past public.automation_audit_exports%ROWTYPE;
  current_snapshot jsonb;rows jsonb;count_all integer;used integer;
  cutoff timestamptz;
BEGIN
 IF p_user_id IS NULL OR p_request_key IS NULL OR
    (p_channel IS NOT NULL AND p_channel NOT IN ('manual','webhook','scheduled')) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_audit_exports
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF past.workflow_id IS DISTINCT FROM p_workflow_id OR
     past.channel IS DISTINCT FROM p_channel THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,
     'snapshot',past.snapshot,'receiptId',past.request_key);
 END IF;
 IF p_workflow_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.automation_workflows
     WHERE id=p_workflow_id AND user_id=p_user_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 SELECT count(*) INTO used FROM public.automation_audit_exports
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '24 hours';
 IF used>=5 THEN RETURN jsonb_build_object('ok',false,'reason','daily_export_limit'); END IF;
 cutoff:=pg_catalog.statement_timestamp()-interval '7 days';
 SELECT count(*) INTO count_all FROM public.automation_runs
   WHERE user_id=p_user_id AND created_at>=cutoff
   AND (p_workflow_id IS NULL OR workflow_id=p_workflow_id)
   AND (p_channel IS NULL OR trigger_type=p_channel);
 SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id DESC),
   '[]'::jsonb) INTO rows FROM (
   SELECT id,workflow_id,workflow_revision,trigger_type,created_at,
     input_lines,output_lines,input_characters,output_characters,trace
   FROM public.automation_runs WHERE user_id=p_user_id AND created_at>=cutoff
     AND (p_workflow_id IS NULL OR workflow_id=p_workflow_id)
     AND (p_channel IS NULL OR trigger_type=p_channel)
   ORDER BY created_at DESC,id DESC LIMIT 100
 ) r;
 current_snapshot:=jsonb_build_object(
   'schema','eternyx-automation-audit-v1','source','database_completed_runs',
   'generatedAt',pg_catalog.statement_timestamp(),
   'rangeDays',7,'workflowId',p_workflow_id,'channel',p_channel,
   'totalMatching',count_all,'included',jsonb_array_length(rows),
   'truncated',count_all>100,
   'rawInputsIncluded',false,'rawOutputsIncluded',false,'rows',rows);
 IF octet_length(current_snapshot::text)>125000 THEN
   RETURN jsonb_build_object('ok',false,'reason','export_too_large');
 END IF;
 INSERT INTO public.automation_audit_exports(
   user_id,request_key,workflow_id,channel,snapshot
 ) VALUES(p_user_id,p_request_key,p_workflow_id,p_channel,current_snapshot);
 RETURN jsonb_build_object('ok',true,'replayed',false,
   'snapshot',current_snapshot,'receiptId',p_request_key);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prepare_github_issue(p_user_id uuid, p_request_key uuid, p_fingerprint text, p_ciphertext text, p_nonce text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.automation_github_issue_connections%ROWTYPE;
  d public.automation_github_issue_drafts%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_request_key IS NULL OR p_fingerprint IS NULL OR
     p_fingerprint !~ '^[0-9a-f]{64}$' OR p_ciphertext IS NULL
     OR char_length(p_ciphertext) NOT BETWEEN 34 AND 5500
     OR p_ciphertext !~ '^[0-9a-f]+$' OR char_length(p_ciphertext)%2<>0
     OR p_nonce IS NULL OR p_nonce !~ '^[0-9a-f]{24}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO c FROM public.automation_github_issue_connections
    WHERE user_id=p_user_id AND enabled=true AND scope='github_issue_create';
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
  UPDATE public.automation_github_issue_drafts SET status='expired',
    decided_at=pg_catalog.statement_timestamp(),
    payload_ciphertext=NULL,payload_nonce=NULL
    WHERE user_id=p_user_id AND status='pending'
      AND expires_at<=pg_catalog.statement_timestamp();
  SELECT * INTO d FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF d.request_fingerprint<>p_fingerprint OR
       d.connection_version<>c.version OR
       lower(d.repo_owner)<>lower(c.repo_owner) OR
       lower(d.repo_name)<>lower(c.repo_name) THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'draft_id',d.id,'status',d.status,
      'replayed',true,'expires_at',d.expires_at);
  END IF;
  IF (SELECT count(*) FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours')
    >= 10 THEN
    RETURN jsonb_build_object('ok',false,'reason','draft_limit');
  END IF;
  IF (SELECT count(*) FROM public.automation_github_issue_drafts
    WHERE user_id=p_user_id AND status='pending')>=3 THEN
    RETURN jsonb_build_object('ok',false,'reason','pending_limit');
  END IF;
  INSERT INTO public.automation_github_issue_drafts(
    user_id,request_key,request_fingerprint,repo_owner,repo_name,
    connection_version,payload_ciphertext,payload_nonce,
    created_at,expires_at
  ) VALUES(
    p_user_id,p_request_key,p_fingerprint,c.repo_owner,c.repo_name,
    c.version,p_ciphertext,p_nonce,pg_catalog.statement_timestamp(),
    pg_catalog.statement_timestamp()+interval '24 hours'
  ) RETURNING * INTO d;
  RETURN jsonb_build_object('ok',true,'draft_id',d.id,'status','pending',
    'replayed',false,'expires_at',d.expires_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prepare_github_workflow_issue(p_user_id uuid, p_request_key uuid, p_fingerprint text, p_ciphertext text, p_nonce text, p_workflow_id uuid, p_workflow_revision integer, p_input_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE w public.automation_workflows%ROWTYPE;
  result jsonb;
  d public.automation_github_issue_drafts%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_request_key IS NULL OR p_workflow_id IS NULL
      OR p_workflow_revision IS NULL OR p_workflow_revision<1
      OR p_input_hash IS NULL OR p_input_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO w FROM public.automation_workflows
    WHERE id=p_workflow_id AND user_id=p_user_id AND active=true
      AND trigger_kind='manual' AND revision=p_workflow_revision;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_workflow'); END IF;
  SELECT public.automation_prepare_github_issue(
    p_user_id,p_request_key,p_fingerprint,p_ciphertext,p_nonce
  ) INTO result;
  IF result->>'ok' IS DISTINCT FROM 'true' THEN RETURN result; END IF;
  SELECT * INTO d FROM public.automation_github_issue_drafts
    WHERE id=(result->>'draft_id')::uuid AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF result->>'replayed'='true' THEN
    IF d.source_workflow_id IS DISTINCT FROM p_workflow_id
       OR d.source_workflow_revision IS DISTINCT FROM p_workflow_revision
       OR d.source_input_sha256 IS DISTINCT FROM p_input_hash THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN result;
  END IF;
  UPDATE public.automation_github_issue_drafts
    SET source_workflow_id=p_workflow_id,
        source_workflow_revision=p_workflow_revision,
        source_input_sha256=p_input_hash
    WHERE id=d.id AND user_id=p_user_id AND status='pending';
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_preview_usage(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE num integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false); END IF;
  SELECT count(*) INTO num FROM public.automation_workflow_previews
    WHERE user_id=p_user_id AND created_at>
      pg_catalog.statement_timestamp()-interval '24 hours';
  RETURN jsonb_build_object('ok',true,'used',num,'limit',20,
    'window','rolling_24_hours');
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prune_audit_recovery(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE erased_exports integer;erased_quarantines integer;
BEGIN
 IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 DELETE FROM public.automation_audit_exports WHERE user_id=p_user_id
  AND created_at<pg_catalog.statement_timestamp()-interval '7 days';
 GET DIAGNOSTICS erased_exports=ROW_COUNT;
 DELETE FROM public.automation_schedule_quarantines WHERE user_id=p_user_id
  AND created_at<pg_catalog.statement_timestamp()-interval '7 days';
 GET DIAGNOSTICS erased_quarantines=ROW_COUNT;
 RETURN jsonb_build_object('ok',true,'exports',erased_exports,
   'quarantines',erased_quarantines);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prune_bulk_receipts(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE erased integer;
BEGIN
 IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 DELETE FROM public.automation_bulk_workflow_receipts
  WHERE user_id=p_user_id AND created_at<pg_catalog.statement_timestamp()-interval '7 days';
 GET DIAGNOSTICS erased=ROW_COUNT;
 RETURN jsonb_build_object('ok',true,'deleted',erased);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prune_github_reads(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE n integer; m integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_provider_calls SET result=NULL
    WHERE user_id=p_user_id AND state='succeeded'
      AND created_at<=pg_catalog.statement_timestamp()-interval '24 hours';
  -- Success check permits result=NULL only after expiry; row constraint
  -- above will be relaxed below to preserve privacy-with-audit semantics.
  GET DIAGNOSTICS n=ROW_COUNT;
  DELETE FROM public.automation_provider_calls
    WHERE user_id=p_user_id AND created_at<=pg_catalog.statement_timestamp()-interval '7 days';
  GET DIAGNOSTICS m=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'results_scrubbed',n,'audit_deleted',m);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prune_schedule_outputs()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE n integer;
BEGIN
  DELETE FROM public.automation_schedule_outputs
  WHERE expires_at<=pg_catalog.statement_timestamp();
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN n;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_prune_template_metadata(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE previews_deleted integer;install_deleted integer;
BEGIN
  IF p_user_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  DELETE FROM public.automation_workflow_previews
    WHERE user_id=p_user_id AND created_at<
      pg_catalog.statement_timestamp()-interval '7 days';
  GET DIAGNOSTICS previews_deleted=ROW_COUNT;
  DELETE FROM public.automation_template_instantiations
    WHERE user_id=p_user_id AND created_at<
      pg_catalog.statement_timestamp()-interval '7 days';
  GET DIAGNOSTICS install_deleted=ROW_COUNT;
  RETURN jsonb_build_object('ok',true,'previews_deleted',previews_deleted,
    'instantiations_deleted',install_deleted);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_quarantine_schedule(p_user_id uuid, p_schedule_id uuid, p_expected_revision integer, p_reason text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s public.automation_schedules%ROWTYPE;
  prior public.automation_schedule_quarantines%ROWTYPE;
  used integer; oldattempt integer;oldstatus text;
BEGIN
 IF p_user_id IS NULL OR p_schedule_id IS NULL OR
   p_request_key IS NULL OR p_expected_revision IS NULL OR p_expected_revision<1
   OR p_reason IS NULL OR p_reason NOT IN
     ('stale_lease','unexpected_behavior','manual_safety_hold') THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO prior FROM public.automation_schedule_quarantines
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF prior.schedule_id IS DISTINCT FROM p_schedule_id OR
     prior.expected_revision IS DISTINCT FROM p_expected_revision OR
     prior.reason IS DISTINCT FROM p_reason THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,
     'scheduleId',prior.schedule_id,'newRevision',prior.new_revision,
     'enabled',false,'externalExecutionTriggered',false);
 END IF;
 SELECT * INTO s FROM public.automation_schedules WHERE
   id=p_schedule_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF s.revision<>p_expected_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_schedule');
 END IF;
 IF s.lease_token IS NOT NULL AND s.lease_expires_at>
   pg_catalog.statement_timestamp() THEN
   RETURN jsonb_build_object('ok',false,'reason','lease_active');
 END IF;
 IF s.enabled=false AND s.lease_token IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','already_disabled');
 END IF;
 IF s.revision>=2147483647 THEN
   RETURN jsonb_build_object('ok',false,'reason','revision_exhausted');
 END IF;
 SELECT count(*) INTO used FROM public.automation_schedule_quarantines
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '24 hours';
 IF used>=5 THEN RETURN jsonb_build_object('ok',false,'reason','daily_quarantine_limit'); END IF;
 oldattempt:=s.attempt_count;oldstatus:=s.last_status;
 UPDATE public.automation_schedules SET
   enabled=false,revision=revision+1,
   lease_token=NULL,lease_expires_at=NULL,
   last_status='failed',run_request_key=gen_random_uuid(),
   updated_at=pg_catalog.statement_timestamp()
 WHERE id=s.id AND user_id=p_user_id RETURNING * INTO s;
 INSERT INTO public.automation_schedule_quarantines(
   user_id,request_key,schedule_id,expected_revision,reason,
   previous_attempts,previous_status,new_revision
 ) VALUES(p_user_id,p_request_key,p_schedule_id,p_expected_revision,p_reason,
   oldattempt,oldstatus,s.revision);
 RETURN jsonb_build_object('ok',true,'replayed',false,'scheduleId',s.id,
   'newRevision',s.revision,'enabled',false,'reason',p_reason,
   'previousAttempts',oldattempt,'previousStatus',oldstatus,
   'externalExecutionTriggered',false,'automaticRetryQueued',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_query_run_history(p_user_id uuid, p_workflow_id uuid, p_channel text, p_before_time timestamp with time zone, p_before_id uuid, p_page_size integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE page jsonb;has_more boolean:=false; total_count integer;
  last_run jsonb;cnt integer;
BEGIN
 IF p_user_id IS NULL OR
   (p_channel IS NOT NULL AND p_channel NOT IN ('manual','webhook','scheduled')) OR
   p_page_size IS NULL OR p_page_size NOT BETWEEN 1 AND 30 OR
   ((p_before_time IS NULL) <> (p_before_id IS NULL)) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF p_workflow_id IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.automation_workflows
     WHERE user_id=p_user_id AND id=p_workflow_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 WITH records AS (
   SELECT id,workflow_id,workflow_revision,trigger_type,
     webhook_trigger_id,schedule_id,status,input_lines,output_lines,
     input_characters,output_characters,trace,created_at
   FROM public.automation_runs
   WHERE user_id=p_user_id
     AND (p_workflow_id IS NULL OR workflow_id=p_workflow_id)
     AND (p_channel IS NULL OR trigger_type=p_channel)
     AND (p_before_time IS NULL OR
       (created_at,id)<(p_before_time,p_before_id))
   ORDER BY created_at DESC,id DESC
   LIMIT p_page_size+1
 ), numbered AS (
   SELECT records.*,row_number() OVER (ORDER BY created_at DESC,id DESC) AS rn
   FROM records
 )
 SELECT count(*),COALESCE(jsonb_agg(to_jsonb(numbered) - 'rn' ORDER BY rn)
   FILTER(WHERE rn<=p_page_size),'[]'::jsonb)
 INTO cnt,page FROM numbered;
 has_more:=cnt>p_page_size;
 IF jsonb_array_length(page)>0 THEN
   last_run:=page->(jsonb_array_length(page)-1);
 END IF;
 SELECT count(*) INTO total_count FROM public.automation_runs
   WHERE user_id=p_user_id
     AND (p_workflow_id IS NULL OR workflow_id=p_workflow_id)
     AND (p_channel IS NULL OR trigger_type=p_channel);
 RETURN jsonb_build_object('ok',true,'source','database_completed_runs',
   'rows',page,'hasMore',has_more,'totalMatching',total_count,
   'nextBeforeTime',CASE WHEN has_more THEN last_run->>'created_at' ELSE NULL END,
   'nextBeforeId',CASE WHEN has_more THEN last_run->>'id' ELSE NULL END,
   'rawInputsStored',false,'rawOutputsStored',false,
   'pageSize',p_page_size);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_read_investigation_plan(p_user_id uuid, p_incident_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
  plan public.automation_investigation_plans%ROWTYPE;
  events jsonb;acknowledged integer;origin_count integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO plan FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND incident_id=p_incident_id;
 SELECT count(*) INTO origin_count FROM public.automation_incident_evidence
    WHERE user_id=p_user_id AND incident_id=p_incident_id;
 IF NOT FOUND OR plan.id IS NULL THEN
   RETURN jsonb_build_object('ok',true,'source','owner_case_and_evidence',
     'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
     'evidenceCount',origin_count,'plan',NULL,'events','[]'::jsonb,
     'externalExecutionTriggered',false);
 END IF;
 SELECT count(*) INTO acknowledged FROM public.automation_investigation_events
   WHERE user_id=p_user_id AND plan_id=plan.id AND kind='step_acknowledged';
 SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.id ASC),'[]'::jsonb)
   INTO events FROM (
    SELECT id,kind,step_kind,note,created_at
    FROM public.automation_investigation_events
    WHERE user_id=p_user_id AND plan_id=plan.id
    ORDER BY id ASC LIMIT 8
   ) e;
 RETURN jsonb_build_object('ok',true,'source','owner_case_and_evidence',
   'incidentId',inc.id,'incidentStatus',inc.status,'incidentRevision',inc.revision,
   'evidenceCount',origin_count,'plan',jsonb_build_object(
      'id',plan.id,'stage',plan.stage,'revision',plan.revision,
      'steps',plan.steps,'acknowledged',acknowledged,
      'createdAt',plan.created_at,'updatedAt',plan.updated_at),
   'events',events,'truncated',false,
   'externalExecutionTriggered',false,'reviewAcknowledgmentOnly',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_record_incident_closure_decision(p_user_id uuid, p_incident_id uuid, p_incident_revision integer, p_plan_revision integer, p_decision text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
  p public.automation_investigation_plans%ROWTYPE;
  past public.automation_incident_closure_decisions%ROWTYPE;
  made public.automation_incident_closure_decisions%ROWTYPE;
  n_evidence integer;n_steps integer;account_day integer;case_total integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_request_key IS NULL OR
    p_incident_revision IS NULL OR p_incident_revision<1 OR
    p_plan_revision IS NULL OR p_plan_revision<1 OR
    p_decision IS NULL OR p_decision NOT IN ('defer','approve') OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF past.incident_id IS DISTINCT FROM p_incident_id OR
      past.incident_revision IS DISTINCT FROM p_incident_revision OR
      past.plan_revision IS DISTINCT FROM p_plan_revision OR
      past.decision IS DISTINCT FROM p_decision OR
      past.note IS DISTINCT FROM btrim(p_note) THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,'decisionId',past.id,
     'decision',past.decision,'incidentRevision',past.incident_revision,
     'planRevision',past.plan_revision,'externalExecutionTriggered',false);
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO p FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND incident_id=p_incident_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','plan_not_found'); END IF;
 IF inc.revision<>p_incident_revision OR p.revision<>p_plan_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_closure_review');
 END IF;
 IF inc.status<>'investigating' OR p.stage NOT IN ('reviewed','closed') THEN
   RETURN jsonb_build_object('ok',false,'reason','closure_not_ready');
 END IF;
 SELECT count(*) INTO n_evidence FROM public.automation_incident_evidence
   WHERE user_id=p_user_id AND incident_id=inc.id;
 SELECT count(*) INTO n_steps FROM public.automation_investigation_events
   WHERE user_id=p_user_id AND plan_id=p.id AND kind='step_acknowledged';
 IF n_evidence<1 OR n_steps<>jsonb_array_length(p.steps) THEN
   RETURN jsonb_build_object('ok',false,'reason','closure_evidence_incomplete');
 END IF;
 SELECT count(*) INTO account_day FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO case_total FROM public.automation_incident_closure_decisions
   WHERE user_id=p_user_id AND incident_id=inc.id;
 IF account_day>=10 OR case_total>=5 THEN
   RETURN jsonb_build_object('ok',false,'reason','closure_review_limit');
 END IF;
 INSERT INTO public.automation_incident_closure_decisions(
   user_id,incident_id,plan_id,request_key,incident_revision,plan_revision,
   decision,note,evidence_count,acknowledged_steps
 ) VALUES(p_user_id,inc.id,p.id,p_request_key,p_incident_revision,p_plan_revision,
   p_decision,btrim(p_note),n_evidence,n_steps) RETURNING * INTO made;
 RETURN jsonb_build_object('ok',true,'replayed',false,'decisionId',made.id,
   'decision',made.decision,'incidentRevision',made.incident_revision,
   'planRevision',made.plan_revision,'capturedEvidence',made.evidence_count,
   'acknowledgedSteps',made.acknowledged_steps,
   'automaticallyResolved',false,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_record_incident_reopen_decision(p_user_id uuid, p_incident_id uuid, p_incident_revision integer, p_plan_revision integer, p_evidence_id uuid, p_decision text, p_reason text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
 p public.automation_investigation_plans%ROWTYPE;
 past public.automation_incident_reopen_decisions%ROWTYPE;
 made public.automation_incident_reopen_decisions%ROWTYPE;
 n_day integer;n_case integer;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_request_key IS NULL OR
   p_evidence_id IS NULL OR p_incident_revision IS NULL OR
   p_incident_revision<1 OR p_plan_revision IS NULL OR p_plan_revision<1 OR
   p_decision IS NULL OR p_decision NOT IN ('hold','approve') OR
   p_reason IS NULL OR p_reason NOT IN
     ('new_evidence','recurrence','incomplete_review','other') OR
   p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_incident_reopen_decisions
  WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF past.incident_id IS DISTINCT FROM p_incident_id OR
     past.incident_revision IS DISTINCT FROM p_incident_revision OR
     past.plan_revision IS DISTINCT FROM p_plan_revision OR
     past.evidence_id IS DISTINCT FROM p_evidence_id OR
     past.decision IS DISTINCT FROM p_decision OR
     past.reason IS DISTINCT FROM p_reason OR
     past.note IS DISTINCT FROM btrim(p_note) THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,'decisionId',past.id,
     'decision',past.decision,'reason',past.reason,'evidenceId',past.evidence_id,
     'incidentRevision',past.incident_revision,'planRevision',past.plan_revision,
     'externalExecutionTriggered',false);
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE id=p_incident_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO p FROM public.automation_investigation_plans
   WHERE user_id=p_user_id AND incident_id=inc.id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','plan_not_found'); END IF;
 IF inc.revision<>p_incident_revision OR p.revision<>p_plan_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_reopen_review');
 END IF;
 IF inc.status<>'resolved' OR p.stage NOT IN ('reviewed','closed') THEN
   RETURN jsonb_build_object('ok',false,'reason','reopen_not_ready');
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.automation_incident_evidence
   WHERE user_id=p_user_id AND incident_id=inc.id AND id=p_evidence_id) THEN
   RETURN jsonb_build_object('ok',false,'reason','reopen_evidence_not_found');
 END IF;
 SELECT count(*) INTO n_day FROM public.automation_incident_reopen_decisions
   WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO n_case FROM public.automation_incident_reopen_decisions
   WHERE user_id=p_user_id AND incident_id=inc.id;
 IF n_day>=10 OR n_case>=5 THEN
   RETURN jsonb_build_object('ok',false,'reason','reopen_review_limit');
 END IF;
 INSERT INTO public.automation_incident_reopen_decisions(
   user_id,incident_id,plan_id,evidence_id,request_key,
   incident_revision,plan_revision,decision,reason,note)
 VALUES(p_user_id,inc.id,p.id,p_evidence_id,p_request_key,p_incident_revision,
   p_plan_revision,p_decision,p_reason,btrim(p_note)) RETURNING * INTO made;
 RETURN jsonb_build_object('ok',true,'replayed',false,'decisionId',made.id,
   'decision',made.decision,'reason',made.reason,'evidenceId',made.evidence_id,
   'incidentRevision',made.incident_revision,'planRevision',made.plan_revision,
   'automaticReopen',false,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_record_run(p_user_id uuid, p_workflow_id uuid, p_revision integer, p_request_key uuid, p_fingerprint text, p_input_lines integer, p_output_lines integer, p_input_characters integer, p_output_characters integer, p_trace jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_workflow public.automation_workflows%ROWTYPE;
  v_run public.automation_runs%ROWTYPE;
  v_policy public.automation_workflow_policies%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL OR p_revision IS NULL
     OR p_request_key IS NULL OR p_fingerprint IS NULL
     OR p_fingerprint !~ '^[0-9a-f]{64}$'
     OR p_input_lines NOT BETWEEN 0 AND 2500 OR p_output_lines NOT BETWEEN 0 AND 2500
     OR p_input_characters NOT BETWEEN 0 AND 12000 OR p_output_characters NOT BETWEEN 0 AND 30000
     OR p_trace IS NULL OR jsonb_typeof(p_trace) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_trace) NOT BETWEEN 1 AND 12
     OR char_length(p_trace::text) > 12000 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  -- Replay protection checked before quota. A key can be reused only for
  -- the exact same input and workflow revision; the browser may retry safely.
  SELECT * INTO v_run FROM public.automation_runs
  WHERE user_id=p_user_id AND request_key=p_request_key LIMIT 1;
  IF FOUND THEN
    IF v_run.request_fingerprint IS DISTINCT FROM p_fingerprint OR
       v_run.workflow_revision IS DISTINCT FROM p_revision OR
       v_run.workflow_id IS DISTINCT FROM p_workflow_id THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'run_id',v_run.id,'already_recorded',true,
      'created_at',v_run.created_at);
  END IF;
  SELECT * INTO v_workflow FROM public.automation_workflows
  WHERE id=p_workflow_id AND user_id=p_user_id AND active=true
    AND trigger_kind='manual' LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found_or_paused'); END IF;
  IF v_workflow.revision <> p_revision THEN
    RETURN jsonb_build_object('ok',false,'reason','stale_workflow');
  END IF;
  SELECT * INTO v_policy FROM public.automation_workflow_policies
    WHERE user_id=p_user_id AND workflow_id=p_workflow_id;
  IF FOUND THEN
    IF p_input_characters>v_policy.max_input_characters THEN
      RETURN jsonb_build_object('ok',false,'reason','policy_input_limit');
    END IF;
    IF p_output_characters>v_policy.max_output_characters THEN
      RETURN jsonb_build_object('ok',false,'reason','policy_output_limit');
    END IF;
    IF (SELECT count(*) FROM public.automation_runs
        WHERE user_id=p_user_id AND workflow_id=p_workflow_id AND
          created_at>pg_catalog.statement_timestamp()-interval '24 hours')
        >= v_policy.daily_run_limit THEN
      RETURN jsonb_build_object('ok',false,'reason','policy_daily_limit');
    END IF;
  END IF;
  IF (SELECT count(*) FROM public.automation_runs
      WHERE user_id=p_user_id AND created_at > pg_catalog.statement_timestamp() - interval '24 hours') >= 30 THEN
    RETURN jsonb_build_object('ok',false,'reason','daily_run_limit');
  END IF;
  INSERT INTO public.automation_runs(
    user_id,workflow_id,workflow_revision,request_key,request_fingerprint,
    input_lines,output_lines,input_characters,output_characters,trace
  ) VALUES (
    p_user_id,p_workflow_id,p_revision,p_request_key,p_fingerprint,
    p_input_lines,p_output_lines,p_input_characters,p_output_characters,p_trace
  ) RETURNING * INTO v_run;
  RETURN jsonb_build_object('ok',true,'run_id',v_run.id,'already_recorded',false,
    'created_at',v_run.created_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_record_webhook_run(p_trigger_id uuid, p_user_id uuid, p_workflow_id uuid, p_revision integer, p_request_key uuid, p_fingerprint text, p_input_lines integer, p_output_lines integer, p_input_characters integer, p_output_characters integer, p_trace jsonb, p_credential_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_trigger public.automation_webhook_triggers%ROWTYPE;
  v_result jsonb;
BEGIN
  IF p_trigger_id IS NULL OR p_user_id IS NULL OR p_workflow_id IS NULL
     OR p_credential_version IS NULL OR p_credential_version < 1 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO v_trigger FROM public.automation_webhook_triggers
  WHERE id=p_trigger_id AND user_id=p_user_id AND workflow_id=p_workflow_id
    AND enabled=true AND credential_version=p_credential_version;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','trigger_revoked'); END IF;
  -- A repeat with an existing request UUID does not consume new capacity.
  IF NOT EXISTS (SELECT 1 FROM public.automation_runs
      WHERE user_id=p_user_id AND request_key=p_request_key)
     AND (SELECT count(*) FROM public.automation_runs
       WHERE user_id=p_user_id AND webhook_trigger_id=p_trigger_id
         AND created_at>pg_catalog.statement_timestamp()-interval '24 hours')
       >= v_trigger.daily_execution_limit THEN
    RETURN jsonb_build_object('ok',false,'reason','trigger_run_limit');
  END IF;
  -- The same owner lock also protects pause and workflow revision changes.
  SELECT public.automation_record_run(
    p_user_id,p_workflow_id,p_revision,p_request_key,p_fingerprint,
    p_input_lines,p_output_lines,p_input_characters,p_output_characters,p_trace
  ) INTO v_result;
  IF v_result->>'ok' IS DISTINCT FROM 'true' THEN RETURN v_result; END IF;
  IF v_result->>'already_recorded' = 'false' THEN
    UPDATE public.automation_runs SET trigger_type='webhook',webhook_trigger_id=p_trigger_id
    WHERE id=(v_result->>'run_id')::uuid AND user_id=p_user_id;
  END IF;
  UPDATE public.automation_webhook_triggers SET last_used_at=pg_catalog.statement_timestamp()
  WHERE id=p_trigger_id AND user_id=p_user_id;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_record_workflow_preview(p_user_id uuid, p_workflow_id uuid, p_revision integer, p_request_key uuid, p_fingerprint text, p_input_bytes integer, p_output_bytes integer, p_output_lines integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE w public.automation_workflows%ROWTYPE;
  previous public.automation_workflow_previews%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL OR p_revision IS NULL OR
    p_revision<1 OR p_request_key IS NULL OR
    p_fingerprint IS NULL OR p_fingerprint !~ '^[0-9a-f]{64}$' OR
    p_input_bytes IS NULL OR p_input_bytes NOT BETWEEN 0 AND 2000 OR
    p_output_bytes IS NULL OR p_output_bytes NOT BETWEEN 0 AND 10000 OR
    p_output_lines IS NULL OR p_output_lines NOT BETWEEN 0 AND 2500 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO w FROM public.automation_workflows WHERE id=p_workflow_id
    AND user_id=p_user_id AND active=true AND revision=p_revision;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','stale_workflow'); END IF;
  SELECT * INTO previous FROM public.automation_workflow_previews
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF previous.workflow_id IS DISTINCT FROM p_workflow_id OR
       previous.workflow_revision<>p_revision OR
       previous.request_fingerprint<>p_fingerprint OR
       previous.input_bytes<>p_input_bytes OR
       previous.output_bytes<>p_output_bytes OR
       previous.output_lines<>p_output_lines THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'replayed',true,'created_at',previous.created_at);
  END IF;
  IF (SELECT count(*) FROM public.automation_workflow_previews
    WHERE user_id=p_user_id AND created_at>
      pg_catalog.statement_timestamp()-interval '24 hours')>=20 THEN
    RETURN jsonb_build_object('ok',false,'reason','preview_limit');
  END IF;
  INSERT INTO public.automation_workflow_previews(
    user_id,request_key,workflow_id,workflow_revision,request_fingerprint,
    input_bytes,output_bytes,output_lines
  ) VALUES(p_user_id,p_request_key,p_workflow_id,p_revision,p_fingerprint,
    p_input_bytes,p_output_bytes,p_output_lines);
  RETURN jsonb_build_object('ok',true,'replayed',false,
    'created_at',pg_catalog.statement_timestamp());
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_recovery_review_inbox(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE rows jsonb;total integer;review_rows jsonb;review_total integer;
BEGIN
 IF p_user_id IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT count(*) INTO total FROM public.automation_schedule_quarantines
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '30 days';
 SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.quarantined_at DESC),
   '[]'::jsonb) INTO rows FROM (
   SELECT q.request_key AS quarantine_key,q.schedule_id,q.reason,
     q.new_revision,q.created_at AS quarantined_at,
     s.enabled AS current_enabled,s.revision AS current_revision,
     COALESCE((s.lease_token IS NOT NULL AND
      s.lease_expires_at>pg_catalog.statement_timestamp()),false) AS lease_active,
     r.id AS review_id,r.decision AS review_decision,r.created_at AS reviewed_at
   FROM public.automation_schedule_quarantines q
   LEFT JOIN public.automation_schedules s ON s.id=q.schedule_id AND s.user_id=q.user_id
   LEFT JOIN public.automation_recovery_reviews r
     ON r.user_id=q.user_id AND r.quarantine_request_key=q.request_key
   WHERE q.user_id=p_user_id AND q.created_at>
      pg_catalog.statement_timestamp()-interval '30 days'
   ORDER BY q.created_at DESC LIMIT 20
 ) t;
 SELECT count(*) INTO review_total FROM public.automation_recovery_reviews
   WHERE user_id=p_user_id;
 SELECT COALESCE(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),
   '[]'::jsonb) INTO review_rows FROM (
    SELECT id,quarantine_request_key,schedule_id,schedule_revision,decision,
      note,created_at
    FROM public.automation_recovery_reviews
    WHERE user_id=p_user_id
    ORDER BY created_at DESC LIMIT 20
 ) r;
 RETURN jsonb_build_object('ok',true,'source','real_quarantine_receipts',
   'rows',rows,'totalMatching',total,'truncated',total>20,
   'pastReviews',review_rows,'pastReviewTotal',review_total,
   'pastReviewsTruncated',review_total>20,'automaticRecoveryEnabled',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_register_webhook(p_user_id uuid, p_workflow_id uuid, p_ciphertext text, p_iv text, p_rotate boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_trigger public.automation_webhook_triggers%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL OR p_rotate IS NULL OR
     p_ciphertext IS NULL OR p_ciphertext !~ '^[0-9a-f]{96}$' OR
     p_iv IS NULL OR p_iv !~ '^[0-9a-f]{24}$' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, pg_catalog.hashtext(p_user_id::text));
  IF NOT EXISTS (
    SELECT 1 FROM public.automation_workflows WHERE user_id=p_user_id AND id=p_workflow_id
  ) THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;

  IF p_rotate THEN
    UPDATE public.automation_webhook_triggers
    SET credential_ciphertext=p_ciphertext,credential_iv=p_iv,
        enabled=false,rotated_at=pg_catalog.statement_timestamp(),
        credential_version=credential_version + 1
    WHERE user_id=p_user_id AND workflow_id=p_workflow_id
      AND credential_version < 2147483647
    RETURNING * INTO v_trigger;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'not_found'); END IF;
  ELSE
    IF EXISTS (SELECT 1 FROM public.automation_webhook_triggers WHERE workflow_id=p_workflow_id) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
    END IF;
    IF (SELECT count(*) FROM public.automation_webhook_triggers WHERE user_id=p_user_id) >= 5 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'trigger_limit');
    END IF;
    INSERT INTO public.automation_webhook_triggers(user_id,workflow_id,credential_ciphertext,credential_iv)
    VALUES (p_user_id,p_workflow_id,p_ciphertext,p_iv) RETURNING * INTO v_trigger;
  END IF;
  RETURN jsonb_build_object('ok',true,'trigger_id',v_trigger.id,
    'workflow_id',v_trigger.workflow_id,'enabled',v_trigger.enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_reject_github_issue(p_user_id uuid, p_draft_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE d public.automation_github_issue_drafts%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_draft_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_github_issue_drafts SET
    status=CASE WHEN expires_at<=pg_catalog.statement_timestamp()
      THEN 'expired' ELSE 'rejected' END,
    decided_at=pg_catalog.statement_timestamp(),
    payload_ciphertext=NULL,payload_nonce=NULL
    WHERE id=p_draft_id AND user_id=p_user_id AND status='pending'
  RETURNING * INTO d;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_pending'); END IF;
  RETURN jsonb_build_object('ok',true,'draft_id',d.id,'status',d.status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_reject_webhook_approval(p_user_id uuid, p_approval_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE a public.automation_approval_requests%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_approval_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_approval_requests
    SET status=CASE WHEN expires_at<=pg_catalog.statement_timestamp()
                    THEN 'expired' ELSE 'rejected' END,
        decided_at=pg_catalog.statement_timestamp(),
        input_ciphertext=NULL,input_nonce=NULL
    WHERE id=p_approval_id AND user_id=p_user_id AND status='pending'
    RETURNING * INTO a;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_pending'); END IF;
  RETURN jsonb_build_object('ok',true,'approval_id',a.id,'status',a.status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_reserve_github_issue_status(p_user_id uuid, p_draft_id uuid, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE d public.automation_github_issue_drafts%ROWTYPE;
  c public.automation_github_issue_connections%ROWTYPE;
  q public.automation_github_issue_status_checks%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_draft_id IS NULL OR p_request_key IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO d FROM public.automation_github_issue_drafts
    WHERE id=p_draft_id AND user_id=p_user_id AND status='succeeded'
      AND issue_number IS NOT NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_confirmed'); END IF;
  SELECT * INTO c FROM public.automation_github_issue_connections
    WHERE user_id=p_user_id
      AND lower(repo_owner)=lower(d.repo_owner)
      AND lower(repo_name)=lower(d.repo_name);
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','connection_changed'); END IF;
  SELECT * INTO q FROM public.automation_github_issue_status_checks
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF q.draft_id IS DISTINCT FROM p_draft_id THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'replayed',true,'check_id',q.id,
      'state',q.state,'observed_state',q.observed_state,'error_code',q.error_code);
  END IF;
  UPDATE public.automation_github_issue_status_checks
    SET state='failed',error_code='request_timeout',
        finished_at=pg_catalog.statement_timestamp()
    WHERE user_id=p_user_id AND state='reserved'
      AND created_at<=pg_catalog.statement_timestamp()-interval '30 seconds';
  IF EXISTS (SELECT 1 FROM public.automation_github_issue_status_checks
      WHERE user_id=p_user_id AND state='reserved') THEN
    RETURN jsonb_build_object('ok',false,'reason','read_in_flight');
  END IF;
  IF (SELECT count(*) FROM public.automation_github_issue_status_checks
      WHERE user_id=p_user_id AND created_at>
        pg_catalog.statement_timestamp()-interval '24 hours')>=12 THEN
    RETURN jsonb_build_object('ok',false,'reason','read_limit');
  END IF;
  INSERT INTO public.automation_github_issue_status_checks(user_id,draft_id,request_key)
    VALUES (p_user_id,p_draft_id,p_request_key) RETURNING * INTO q;
  RETURN jsonb_build_object('ok',true,'replayed',false,'check_id',q.id,
    'state','reserved','owner',d.repo_owner,'repo',d.repo_name,
    'issue_number',d.issue_number);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_reserve_github_read(p_user_id uuid, p_repo_owner text, p_repo_name text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE policy public.automation_provider_policies%ROWTYPE;
  old public.automation_provider_calls%ROWTYPE;
  event public.automation_provider_calls%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_request_key IS NULL OR p_repo_owner IS NULL
    OR p_repo_name IS NULL
    OR char_length(p_repo_owner) NOT BETWEEN 1 AND 39
    OR p_repo_owner !~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,37}[A-Za-z0-9])?$'
    OR char_length(p_repo_name) NOT BETWEEN 1 AND 100
    OR p_repo_name !~ '^[A-Za-z0-9_.-]+$'
    OR p_repo_name IN ('.','..') THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  SELECT * INTO policy FROM public.automation_provider_policies
    WHERE user_id=p_user_id AND provider='github_public' AND enabled=true;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
  SELECT * INTO old FROM public.automation_provider_calls
    WHERE user_id=p_user_id AND request_key=p_request_key;
  IF FOUND THEN
    IF lower(old.repo_owner)<>lower(p_repo_owner) OR
       lower(old.repo_name)<>lower(p_repo_name) THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    RETURN jsonb_build_object('ok',true,'replayed',true,
      'call_id',old.id,'state',old.state);
  END IF;
  -- One active in-flight read at a time per owner. A crashed request is
  -- marked failed after 45s; the original request key is NEVER reissued.
  UPDATE public.automation_provider_calls SET state='failed',
    error_code='request_timeout',completed_at=pg_catalog.statement_timestamp()
    WHERE user_id=p_user_id AND state='reserved'
      AND created_at<=pg_catalog.statement_timestamp()-interval '45 seconds';
  IF EXISTS(SELECT 1 FROM public.automation_provider_calls
    WHERE user_id=p_user_id AND state='reserved') THEN
    RETURN jsonb_build_object('ok',false,'reason','request_in_flight');
  END IF;
  IF (SELECT count(*) FROM public.automation_provider_calls
    WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours')
      >= policy.daily_limit THEN
    RETURN jsonb_build_object('ok',false,'reason','daily_limit');
  END IF;
  INSERT INTO public.automation_provider_calls
    (user_id,request_key,repo_owner,repo_name)
    VALUES(p_user_id,p_request_key,p_repo_owner,p_repo_name)
    RETURNING * INTO event;
  RETURN jsonb_build_object('ok',true,'replayed',false,
    'call_id',event.id,'state','reserved');
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_review_case_audit_package(p_user_id uuid, p_package_id uuid, p_decision text, p_note text, p_acknowledged_source boolean, p_acknowledged_no_deployment boolean, p_acknowledged_no_crypto_proof boolean, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE original public.automation_case_audit_packages%ROWTYPE;
 replay public.automation_case_audit_reviews%ROWTYPE;
 added public.automation_case_audit_reviews%ROWTYPE;
 inc public.automation_incidents%ROWTYPE;
 current_projection jsonb;case_count integer;daily_count integer;
BEGIN
 IF p_user_id IS NULL OR p_package_id IS NULL OR p_request_key IS NULL OR
   p_decision IS NULL OR p_decision NOT IN
     ('needs_attention','reviewed_for_manual_release_checklist') OR
   p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 OR
   p_acknowledged_source IS NULL OR
   p_acknowledged_no_deployment IS NULL OR
   p_acknowledged_no_crypto_proof IS NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 IF p_decision='reviewed_for_manual_release_checklist' AND
   (p_acknowledged_source IS DISTINCT FROM true OR
    p_acknowledged_no_deployment IS DISTINCT FROM true OR
    p_acknowledged_no_crypto_proof IS DISTINCT FROM true) THEN
   RETURN jsonb_build_object('ok',false,'reason','manual_limitations_not_acknowledged');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO replay FROM public.automation_case_audit_reviews
  WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF replay.package_id IS DISTINCT FROM p_package_id OR
      replay.decision IS DISTINCT FROM p_decision OR
      replay.note IS DISTINCT FROM btrim(p_note) OR
      replay.acknowledged_source IS DISTINCT FROM p_acknowledged_source OR
      replay.acknowledged_no_deployment IS DISTINCT FROM p_acknowledged_no_deployment OR
      replay.acknowledged_no_crypto_proof IS DISTINCT FROM p_acknowledged_no_crypto_proof THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,'reviewId',replay.id,
     'decision',replay.decision,'manualAttestationOnly',true,
     'automaticRelease',false,'externalExecutionTriggered',false);
 END IF;
 SELECT * INTO original FROM public.automation_case_audit_packages
   WHERE user_id=p_user_id AND id=p_package_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE id=original.incident_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF p_decision='reviewed_for_manual_release_checklist' THEN
   SELECT public.automation_case_audit_projection(
      p_user_id,original.incident_id,original.evidence_id)
   INTO current_projection;
   IF current_projection IS NULL OR
      current_projection IS DISTINCT FROM original.snapshot THEN
     RETURN jsonb_build_object('ok',false,'reason','stale_audit_package');
   END IF;
   IF current_projection->>'consistent'<>'true' THEN
     RETURN jsonb_build_object('ok',false,'reason','inconsistent_case_ledger');
   END IF;
 END IF;
 SELECT count(*) INTO daily_count FROM public.automation_case_audit_reviews
   WHERE user_id=p_user_id AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
 SELECT count(*) INTO case_count FROM public.automation_case_audit_reviews
   WHERE user_id=p_user_id AND package_id=p_package_id;
 IF daily_count>=30 OR case_count>=8 THEN
   RETURN jsonb_build_object('ok',false,'reason','audit_review_limit');
 END IF;
 INSERT INTO public.automation_case_audit_reviews(
   user_id,package_id,request_key,decision,note,
   acknowledged_source,acknowledged_no_deployment,acknowledged_no_crypto_proof)
 VALUES(p_user_id,p_package_id,p_request_key,p_decision,btrim(p_note),
   p_acknowledged_source,p_acknowledged_no_deployment,p_acknowledged_no_crypto_proof)
 RETURNING * INTO added;
 RETURN jsonb_build_object('ok',true,'replayed',false,'reviewId',added.id,
   'decision',added.decision,'manualAttestationOnly',true,
   'automaticRelease',false,'externalExecutionTriggered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_review_quarantine(p_user_id uuid, p_quarantine_key uuid, p_decision text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE past public.automation_recovery_reviews%ROWTYPE;
  q public.automation_schedule_quarantines%ROWTYPE;
  s public.automation_schedules%ROWTYPE;
  new_review public.automation_recovery_reviews%ROWTYPE;used integer;
BEGIN
 IF p_user_id IS NULL OR p_quarantine_key IS NULL OR p_request_key IS NULL OR
    p_decision IS NULL OR p_decision NOT IN
      ('keep_quarantined','reviewed_for_manual_restore') OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_recovery_reviews
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF past.quarantine_request_key IS DISTINCT FROM p_quarantine_key OR
      past.decision IS DISTINCT FROM p_decision OR
      past.note IS DISTINCT FROM btrim(p_note) THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   RETURN jsonb_build_object('ok',true,'replayed',true,
     'reviewId',past.id,'decision',past.decision,'scheduleId',past.schedule_id,
     'automaticRestore',false,'externalExecutionTriggered',false);
 END IF;
 IF EXISTS(SELECT 1 FROM public.automation_recovery_reviews
   WHERE user_id=p_user_id AND quarantine_request_key=p_quarantine_key) THEN
   RETURN jsonb_build_object('ok',false,'reason','already_reviewed');
 END IF;
 SELECT * INTO q FROM public.automation_schedule_quarantines
   WHERE user_id=p_user_id AND request_key=p_quarantine_key;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO s FROM public.automation_schedules
   WHERE user_id=p_user_id AND id=q.schedule_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','schedule_missing'); END IF;
 IF s.enabled OR s.revision<>q.new_revision OR
    s.lease_token IS NOT NULL OR s.lease_expires_at IS NOT NULL THEN
   RETURN jsonb_build_object('ok',false,'reason','schedule_not_quarantined');
 END IF;
 SELECT count(*) INTO used FROM public.automation_recovery_reviews
   WHERE user_id=p_user_id AND created_at>
     pg_catalog.statement_timestamp()-interval '24 hours';
 IF used>=5 THEN RETURN jsonb_build_object('ok',false,'reason','recovery_review_limit'); END IF;
 INSERT INTO public.automation_recovery_reviews(
   user_id,request_key,quarantine_request_key,schedule_id,schedule_revision,
   decision,note
 ) VALUES(p_user_id,p_request_key,p_quarantine_key,q.schedule_id,
   q.new_revision,p_decision,btrim(p_note)) RETURNING * INTO new_review;
 RETURN jsonb_build_object('ok',true,'replayed',false,
   'reviewId',new_review.id,'decision',new_review.decision,
   'scheduleId',new_review.schedule_id,'automaticRestore',false,
   'externalExecutionTriggered',false,'scheduleStillDisabled',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_save_schedule(p_user_id uuid, p_workflow_id uuid, p_interval_minutes integer, p_ciphertext text, p_nonce text, p_schedule_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v public.automation_schedules%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL
     OR p_interval_minutes NOT IN (60,1440,10080) OR p_interval_minutes IS NULL
     OR p_ciphertext IS NULL OR char_length(p_ciphertext) NOT BETWEEN 34 AND 4050
     OR p_ciphertext !~ '^[0-9a-f]+$' OR char_length(p_ciphertext)%2<>0
     OR p_nonce IS NULL OR p_nonce !~ '^[0-9a-f]{24}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  IF NOT EXISTS (SELECT 1 FROM public.automation_workflows
                 WHERE id=p_workflow_id AND user_id=p_user_id) THEN
    RETURN jsonb_build_object('ok',false,'reason','not_found');
  END IF;
  IF p_schedule_id IS NULL THEN
    IF (SELECT count(*) FROM public.automation_schedules WHERE user_id=p_user_id)>=3 THEN
      RETURN jsonb_build_object('ok',false,'reason','schedule_limit');
    END IF;
    IF EXISTS(SELECT 1 FROM public.automation_schedules WHERE workflow_id=p_workflow_id) THEN
      RETURN jsonb_build_object('ok',false,'reason','already_exists');
    END IF;
    INSERT INTO public.automation_schedules(
      user_id,workflow_id,interval_minutes,input_ciphertext,input_nonce,next_run_at
    ) VALUES(p_user_id,p_workflow_id,p_interval_minutes,p_ciphertext,p_nonce,
      pg_catalog.statement_timestamp()+pg_catalog.make_interval(mins=>p_interval_minutes))
    RETURNING * INTO v;
  ELSE
    UPDATE public.automation_schedules
    SET interval_minutes=p_interval_minutes,input_ciphertext=p_ciphertext,
        input_nonce=p_nonce,enabled=false,revision=revision+1,
        lease_token=NULL,lease_expires_at=NULL,attempt_count=0,
        run_request_key=gen_random_uuid(),last_status='never',
        next_run_at=pg_catalog.statement_timestamp()+pg_catalog.make_interval(mins=>p_interval_minutes),
        updated_at=pg_catalog.statement_timestamp()
    WHERE id=p_schedule_id AND user_id=p_user_id AND workflow_id=p_workflow_id
      AND revision<2147483647 RETURNING * INTO v;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  END IF;
  RETURN jsonb_build_object('ok',true,'schedule_id',v.id,'enabled',v.enabled,
    'revision',v.revision,'next_run_at',v.next_run_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_save_workflow(p_user_id uuid, p_name text, p_steps jsonb, p_workflow_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_workflow public.automation_workflows%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_name IS NULL OR char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 1 AND 80
     OR p_steps IS NULL OR jsonb_typeof(p_steps) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_steps) NOT BETWEEN 1 AND 12
     OR char_length(p_steps::text) > 12000 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, pg_catalog.hashtext(p_user_id::text));
  IF p_workflow_id IS NULL THEN
    IF (SELECT count(*) FROM public.automation_workflows WHERE user_id = p_user_id) >= 20 THEN
      RETURN jsonb_build_object('ok',false,'reason','workflow_limit');
    END IF;
    INSERT INTO public.automation_workflows(user_id,name,steps)
    VALUES (p_user_id, pg_catalog.btrim(p_name), p_steps) RETURNING * INTO v_workflow;
  ELSE
    UPDATE public.automation_workflows
    SET name = pg_catalog.btrim(p_name), steps = p_steps,
        revision = revision + 1, updated_at = pg_catalog.statement_timestamp()
    WHERE id = p_workflow_id AND user_id = p_user_id AND revision < 2147483647
    RETURNING * INTO v_workflow;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  END IF;
  RETURN jsonb_build_object('ok',true,'workflow_id',v_workflow.id,
      'revision',v_workflow.revision,'active',v_workflow.active);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_set_github_read_policy(p_user_id uuid, p_enabled boolean, p_daily_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.automation_provider_policies%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_enabled IS NULL OR p_daily_limit IS NULL
    OR p_daily_limit NOT BETWEEN 1 AND 20 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  INSERT INTO public.automation_provider_policies(user_id,enabled,daily_limit,updated_at)
    VALUES(p_user_id,p_enabled,p_daily_limit,pg_catalog.statement_timestamp())
  ON CONFLICT (user_id) DO UPDATE SET
    enabled=EXCLUDED.enabled,daily_limit=EXCLUDED.daily_limit,
    updated_at=pg_catalog.statement_timestamp()
  RETURNING * INTO p;
  RETURN jsonb_build_object('ok',true,'enabled',p.enabled,
    'daily_limit',p.daily_limit,'provider',p.provider);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_set_webhook_approval(p_user_id uuid, p_trigger_id uuid, p_required boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v public.automation_webhook_triggers%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_trigger_id IS NULL OR p_required IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_webhook_triggers
  SET approval_required=p_required
  WHERE id=p_trigger_id AND user_id=p_user_id RETURNING * INTO v;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'trigger_id',v.id,'approval_required',v.approval_required);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_set_webhook_enabled(p_user_id uuid, p_trigger_id uuid, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_trigger public.automation_webhook_triggers%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_trigger_id IS NULL OR p_enabled IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_webhook_triggers
  SET enabled=p_enabled
  WHERE user_id=p_user_id AND id=p_trigger_id RETURNING * INTO v_trigger;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'trigger_id',v_trigger.id,'enabled',v_trigger.enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_set_webhook_limits(p_user_id uuid, p_trigger_id uuid, p_executions integer, p_submissions integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE t public.automation_webhook_triggers%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_trigger_id IS NULL
    OR p_executions IS NULL OR p_executions NOT BETWEEN 1 AND 30
    OR p_submissions IS NULL OR p_submissions NOT BETWEEN 1 AND 40 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_webhook_triggers
    SET daily_execution_limit=p_executions,daily_submission_limit=p_submissions
    WHERE id=p_trigger_id AND user_id=p_user_id AND allowed_scope='text_transform'
    RETURNING * INTO t;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'trigger_id',t.id,'allowed_scope',t.allowed_scope,
    'daily_execution_limit',t.daily_execution_limit,
    'daily_submission_limit',t.daily_submission_limit);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_set_workflow_policy(p_user_id uuid, p_workflow_id uuid, p_max_input integer, p_max_output integer, p_daily_limit integer, p_allow_webhook boolean, p_allow_schedule boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.automation_workflow_policies%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL OR
     p_max_input IS NULL OR p_max_input NOT BETWEEN 0 AND 12000 OR
     p_max_output IS NULL OR p_max_output NOT BETWEEN 0 AND 30000 OR
     p_daily_limit IS NULL OR p_daily_limit NOT BETWEEN 1 AND 30 OR
     p_allow_webhook IS NULL OR p_allow_schedule IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_policy');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  IF NOT EXISTS(SELECT 1 FROM public.automation_workflows
    WHERE id=p_workflow_id AND user_id=p_user_id) THEN
    RETURN jsonb_build_object('ok',false,'reason','not_found');
  END IF;
  INSERT INTO public.automation_workflow_policies(
    user_id,workflow_id,max_input_characters,max_output_characters,
    daily_run_limit,allow_webhook,allow_schedule)
    VALUES(p_user_id,p_workflow_id,p_max_input,p_max_output,
      p_daily_limit,p_allow_webhook,p_allow_schedule)
  ON CONFLICT(user_id,workflow_id) DO UPDATE SET
    max_input_characters=EXCLUDED.max_input_characters,
    max_output_characters=EXCLUDED.max_output_characters,
    daily_run_limit=EXCLUDED.daily_run_limit,
    allow_webhook=EXCLUDED.allow_webhook,
    allow_schedule=EXCLUDED.allow_schedule,
    updated_at=pg_catalog.statement_timestamp()
  RETURNING * INTO p;
  RETURN jsonb_build_object('ok',true,'workflow_id',p.workflow_id,
    'maxInputCharacters',p.max_input_characters,
    'maxOutputCharacters',p.max_output_characters,
    'dailyRunLimit',p.daily_run_limit,
    'allowWebhook',p.allow_webhook,'allowSchedule',p.allow_schedule);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_toggle_github_issues(p_user_id uuid, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.automation_github_issue_connections%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_enabled IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_github_issue_connections
    SET enabled=p_enabled,updated_at=pg_catalog.statement_timestamp()
    WHERE user_id=p_user_id RETURNING * INTO c;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_connected'); END IF;
  RETURN jsonb_build_object('ok',true,'enabled',c.enabled,'version',c.version);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_toggle_schedule(p_user_id uuid, p_schedule_id uuid, p_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v public.automation_schedules%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_schedule_id IS NULL OR p_enabled IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_schedules
  SET enabled=p_enabled,revision=revision+1,
      lease_token=NULL,lease_expires_at=NULL,attempt_count=0,
      run_request_key=gen_random_uuid(),
      next_run_at=pg_catalog.statement_timestamp()+pg_catalog.make_interval(mins=>interval_minutes),
      updated_at=pg_catalog.statement_timestamp()
  WHERE id=p_schedule_id AND user_id=p_user_id AND revision<2147483647
  RETURNING * INTO v;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'schedule_id',v.id,
    'enabled',v.enabled,'next_run_at',v.next_run_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_toggle_workflow(p_user_id uuid, p_workflow_id uuid, p_active boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_workflow public.automation_workflows%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL OR p_active IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
  UPDATE public.automation_workflows
  SET active = p_active, updated_at = pg_catalog.statement_timestamp()
  WHERE id = p_workflow_id AND user_id = p_user_id RETURNING * INTO v_workflow;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  RETURN jsonb_build_object('ok',true,'workflow_id',v_workflow.id,
    'active',v_workflow.active,'revision',v_workflow.revision);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_transition_incident(p_user_id uuid, p_incident_id uuid, p_revision integer, p_next_status text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE inc public.automation_incidents%ROWTYPE;
  past public.automation_incident_events%ROWTYPE;
  used integer;previous_status text;
BEGIN
 IF p_user_id IS NULL OR p_incident_id IS NULL OR p_request_key IS NULL OR
    p_revision IS NULL OR p_revision NOT BETWEEN 1 AND 2147483646 OR
    p_next_status NOT IN ('investigating','resolved') OR p_next_status IS NULL OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 8 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_incident_events
    WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
    IF past.incident_id IS DISTINCT FROM p_incident_id OR
       past.kind<>'transition' OR
       past.to_status IS DISTINCT FROM p_next_status OR
       past.note IS DISTINCT FROM btrim(p_note) THEN
      RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
    END IF;
    SELECT * INTO inc FROM public.automation_incidents
      WHERE id=p_incident_id AND user_id=p_user_id;
    RETURN jsonb_build_object('ok',true,'replayed',true,
      'incidentId',inc.id,'status',inc.status,'revision',inc.revision);
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=p_incident_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF inc.revision<>p_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_incident');
 END IF;
 IF NOT ((inc.status='open' AND p_next_status='investigating') OR
     (inc.status='investigating' AND p_next_status='resolved') OR
     (inc.status='resolved' AND p_next_status='investigating')) THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_transition');
 END IF;
 SELECT count(*) INTO used FROM public.automation_incident_events
   WHERE incident_id=inc.id;
 IF used>=30 THEN RETURN jsonb_build_object('ok',false,'reason','incident_event_limit'); END IF;
 previous_status:=inc.status;
 UPDATE public.automation_incidents SET status=p_next_status,
   revision=revision+1,updated_at=pg_catalog.statement_timestamp()
   WHERE id=inc.id AND user_id=p_user_id RETURNING * INTO inc;
 INSERT INTO public.automation_incident_events(
   user_id,incident_id,request_key,kind,from_status,to_status,note)
 VALUES(p_user_id,inc.id,p_request_key,'transition',
   previous_status,p_next_status,btrim(p_note));
 RETURN jsonb_build_object('ok',true,'replayed',false,
   'incidentId',inc.id,'status',inc.status,'revision',inc.revision);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_transition_investigation_plan(p_user_id uuid, p_plan_id uuid, p_expected_revision integer, p_next_stage text, p_note text, p_request_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE plan public.automation_investigation_plans%ROWTYPE;
  past public.automation_investigation_events%ROWTYPE;
  inc public.automation_incidents%ROWTYPE;
  checked integer;
BEGIN
 IF p_user_id IS NULL OR p_plan_id IS NULL OR p_request_key IS NULL OR
    p_expected_revision IS NULL OR p_expected_revision NOT BETWEEN 1 AND 2147483646 OR
    p_next_stage IS NULL OR p_next_stage NOT IN ('reviewed','closed') OR
    p_note IS NULL OR char_length(btrim(p_note)) NOT BETWEEN 12 AND 500 THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,pg_catalog.hashtext(p_user_id::text));
 SELECT * INTO past FROM public.automation_investigation_events
   WHERE user_id=p_user_id AND request_key=p_request_key;
 IF FOUND THEN
   IF past.plan_id IS DISTINCT FROM p_plan_id OR
      past.kind IS DISTINCT FROM p_next_stage OR
      past.note IS DISTINCT FROM btrim(p_note) OR
      past.expected_revision IS DISTINCT FROM p_expected_revision THEN
     RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
   END IF;
   SELECT * INTO plan FROM public.automation_investigation_plans
      WHERE id=p_plan_id AND user_id=p_user_id;
   RETURN jsonb_build_object('ok',true,'replayed',true,'planId',p_plan_id,
      'stage',plan.stage,'revision',plan.revision,'noExternalExecution',true);
 END IF;
 SELECT * INTO plan FROM public.automation_investigation_plans
   WHERE id=p_plan_id AND user_id=p_user_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF plan.revision<>p_expected_revision THEN
   RETURN jsonb_build_object('ok',false,'reason','stale_plan');
 END IF;
 SELECT * INTO inc FROM public.automation_incidents
   WHERE user_id=p_user_id AND id=plan.incident_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF p_next_stage='reviewed' THEN
   IF plan.stage<>'draft' OR inc.status<>'investigating' THEN
     RETURN jsonb_build_object('ok',false,'reason','invalid_plan_transition');
   END IF;
   SELECT count(*) INTO checked FROM public.automation_investigation_events
     WHERE user_id=p_user_id AND plan_id=p_plan_id AND kind='step_acknowledged';
   IF checked<>jsonb_array_length(plan.steps) THEN
     RETURN jsonb_build_object('ok',false,'reason','unreviewed_steps');
   END IF;
 ELSE
   IF plan.stage<>'reviewed' OR inc.status<>'resolved' THEN
     RETURN jsonb_build_object('ok',false,'reason','invalid_plan_transition');
   END IF;
 END IF;
 INSERT INTO public.automation_investigation_events(
   user_id,plan_id,request_key,expected_revision,kind,step_kind,note
 ) VALUES(p_user_id,p_plan_id,p_request_key,p_expected_revision,
    p_next_stage,NULL,btrim(p_note));
 UPDATE public.automation_investigation_plans
   SET stage=p_next_stage,revision=revision+1,
       updated_at=pg_catalog.statement_timestamp()
   WHERE user_id=p_user_id AND id=p_plan_id RETURNING * INTO plan;
 RETURN jsonb_build_object('ok',true,'replayed',false,
   'planId',plan.id,'stage',plan.stage,'revision',plan.revision,
   'noExternalExecution',true,'userAttestationOnly',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_webhook_usage(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
  IF p_user_id IS NULL THEN RETURN '[]'::jsonb; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'trigger_id',t.id,
    'executions_24h',(SELECT count(*) FROM public.automation_runs r
      WHERE r.user_id=p_user_id AND r.webhook_trigger_id=t.id
        AND r.created_at>pg_catalog.statement_timestamp()-interval '24 hours'),
    'submissions_24h',(SELECT count(*) FROM public.automation_approval_requests a
      WHERE a.user_id=p_user_id AND a.trigger_id=t.id
        AND a.created_at>pg_catalog.statement_timestamp()-interval '24 hours'),
    'pending',(SELECT count(*) FROM public.automation_approval_requests a
      WHERE a.user_id=p_user_id AND a.trigger_id=t.id AND a.status='pending'
        AND a.expires_at>pg_catalog.statement_timestamp())
  )), '[]'::jsonb) INTO result
  FROM public.automation_webhook_triggers t WHERE t.user_id=p_user_id;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_workflow_policy_status(p_user_id uuid, p_workflow_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE w public.automation_workflows%ROWTYPE;
  p public.automation_workflow_policies%ROWTYPE;
  run_count integer; webhook_count integer; approval_count integer;
  schedule_count integer;scheduler_on boolean;
BEGIN
  IF p_user_id IS NULL OR p_workflow_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  SELECT * INTO w FROM public.automation_workflows
    WHERE id=p_workflow_id AND user_id=p_user_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  SELECT * INTO p FROM public.automation_workflow_policies
    WHERE user_id=p_user_id AND workflow_id=p_workflow_id;
  SELECT count(*) INTO run_count FROM public.automation_runs
    WHERE user_id=p_user_id AND workflow_id=p_workflow_id
      AND created_at>pg_catalog.statement_timestamp()-interval '24 hours';
  SELECT count(*),count(*) FILTER(WHERE approval_required=true)
    INTO webhook_count,approval_count FROM public.automation_webhook_triggers
    WHERE user_id=p_user_id AND workflow_id=p_workflow_id AND enabled=true;
  SELECT count(*) INTO schedule_count FROM public.automation_schedules
    WHERE user_id=p_user_id AND workflow_id=p_workflow_id AND enabled=true;
  SELECT enabled INTO scheduler_on FROM public.automation_scheduler_config
    WHERE singleton_id=1;
  RETURN jsonb_build_object('ok',true,'workflowId',w.id,'revision',w.revision,
    'active',w.active,'maxInputCharacters',COALESCE(p.max_input_characters,12000),
    'maxOutputCharacters',COALESCE(p.max_output_characters,30000),
    'dailyRunLimit',COALESCE(p.daily_run_limit,30),
    'allowWebhook',COALESCE(p.allow_webhook,true),
    'allowSchedule',COALESCE(p.allow_schedule,true),
    'runsLast24h',run_count,
    'enabledWebhookTriggers',webhook_count,'approvalRequiredWebhooks',approval_count,
    'enabledSchedules',schedule_count,'schedulerConfigEnabled',COALESCE(scheduler_on,false),
    'manualReady',w.active AND run_count<COALESCE(p.daily_run_limit,30),
    'webhookPolicyReady',w.active AND COALESCE(p.allow_webhook,true)
       AND webhook_count>0 AND run_count<COALESCE(p.daily_run_limit,30),
    'schedulePolicyReady',w.active AND COALESCE(p.allow_schedule,true)
       AND schedule_count>0 AND COALESCE(scheduler_on,false)
       AND run_count<COALESCE(p.daily_run_limit,30),
    'deploymentVerified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.automation_workflow_preflight(p_user_id uuid, p_workflow_id uuid, p_channel text, p_input_characters integer, p_output_characters integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s jsonb;reason text;
BEGIN
  IF p_channel NOT IN ('manual','webhook','scheduled') OR
    p_user_id IS NULL OR p_workflow_id IS NULL OR
    (p_input_characters IS NOT NULL AND p_input_characters NOT BETWEEN 0 AND 12000) OR
    (p_output_characters IS NOT NULL AND p_output_characters NOT BETWEEN 0 AND 30000) THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  SELECT public.automation_workflow_policy_status(p_user_id,p_workflow_id) INTO s;
  IF s->>'ok' IS DISTINCT FROM 'true' THEN RETURN s; END IF;
  IF (s->>'active')::boolean IS FALSE THEN reason:='workflow_paused';
  ELSIF (s->>'runsLast24h')::integer >= (s->>'dailyRunLimit')::integer
    THEN reason:='policy_daily_limit';
  ELSIF p_input_characters IS NOT NULL AND
    p_input_characters>(s->>'maxInputCharacters')::integer
    THEN reason:='policy_input_limit';
  ELSIF p_output_characters IS NOT NULL AND
    p_output_characters>(s->>'maxOutputCharacters')::integer
    THEN reason:='policy_output_limit';
  ELSIF p_channel='webhook' AND (s->>'allowWebhook')::boolean IS FALSE
    THEN reason:='policy_webhook_disabled';
  ELSIF p_channel='scheduled' AND (s->>'allowSchedule')::boolean IS FALSE
    THEN reason:='policy_schedule_disabled';
  ELSIF p_channel='webhook' AND (s->>'enabledWebhookTriggers')::int=0
    THEN reason:='no_enabled_webhook';
  ELSIF p_channel='scheduled' AND
    ((s->>'enabledSchedules')::integer=0 OR
      (s->>'schedulerConfigEnabled')::boolean=false)
    THEN reason:='schedule_not_ready';
  END IF;
  RETURN jsonb_build_object('ok',true,'allowed',reason IS NULL,
    'reason',reason,'workflowId',p_workflow_id,'channel',p_channel,
    'inputChecked',p_input_characters IS NOT NULL,
    'outputChecked',p_output_characters IS NOT NULL,
    'runsLast24h',s->'runsLast24h',
    'dailyRunLimit',s->'dailyRunLimit','policyIsSnapshot',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.cloud_claim_recovery_rehearsal(p_owner uuid, p_request uuid, p_instance uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j public.cloud_capacity_recovery%ROWTYPE; h public.cloud_capacity_holds%ROWTYPE; t timestamptz;
BEGIN
 IF p_owner IS NULL OR p_request IS NULL OR p_instance IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RETURN jsonb_build_object('ok',false,'reason','unsupported_isolation'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261130,pg_catalog.hashtext(p_owner::text));
 SELECT * INTO j FROM public.cloud_capacity_recovery WHERE owner_id=p_owner AND request_id=p_request AND plan_instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO h FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND request_id=p_request AND plan_instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','plan_retired'); END IF;
 t:=pg_catalog.clock_timestamp();
 IF h.released_at IS NOT NULL OR h.expires_at<=t OR j.expires_at<=t THEN RETURN jsonb_build_object('ok',false,'reason','hold_inactive'); END IF;
 IF j.result IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'reason','finalized'); END IF;
 IF j.lease_until>t THEN RETURN jsonb_build_object('ok',false,'reason','lease_busy'); END IF;
 IF j.fence>=3 THEN RETURN jsonb_build_object('ok',false,'reason','attempt_limit'); END IF;
 UPDATE public.cloud_capacity_recovery SET fence=fence+1,lease_until=least(t+interval '30 seconds',h.expires_at,j.expires_at)
 WHERE owner_id=p_owner AND request_id=p_request RETURNING * INTO j;
 RETURN jsonb_build_object('ok',true,'fence',j.fence,'lease_until',j.lease_until,'execution_authorized',false,'actual_capacity_reserved',false);
END $function$;

CREATE OR REPLACE FUNCTION public.cloud_finish_recovery_rehearsal(p_owner uuid, p_request uuid, p_instance uuid, p_fence integer, p_result text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j public.cloud_capacity_recovery%ROWTYPE; h public.cloud_capacity_holds%ROWTYPE; t timestamptz;
BEGIN
 IF p_owner IS NULL OR p_request IS NULL OR p_instance IS NULL OR p_fence IS NULL OR p_fence NOT BETWEEN 1 AND 3 OR p_result IS NULL OR p_result NOT IN ('verified','needs_review') THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RETURN jsonb_build_object('ok',false,'reason','unsupported_isolation'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261130,pg_catalog.hashtext(p_owner::text));
 SELECT * INTO j FROM public.cloud_capacity_recovery WHERE owner_id=p_owner AND request_id=p_request AND plan_instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF j.fence<>p_fence THEN RETURN jsonb_build_object('ok',false,'reason','stale_fence'); END IF;
 IF j.result IS NOT NULL THEN
  IF j.result<>p_result THEN RETURN jsonb_build_object('ok',false,'reason','finalized'); END IF;
  RETURN jsonb_build_object('ok',true,'reused',true,'result',j.result,'execution_authorized',false,'actual_capacity_reserved',false);
 END IF;
 SELECT * INTO h FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND request_id=p_request AND plan_instance_id=p_instance FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','plan_retired'); END IF;
 t:=pg_catalog.clock_timestamp();
 IF h.released_at IS NOT NULL OR h.expires_at<=t OR j.expires_at<=t THEN RETURN jsonb_build_object('ok',false,'reason','hold_inactive'); END IF;
 IF j.lease_until IS NULL OR j.lease_until<=t THEN RETURN jsonb_build_object('ok',false,'reason','lease_expired'); END IF;
 UPDATE public.cloud_capacity_recovery SET result=p_result,lease_until=NULL WHERE owner_id=p_owner AND request_id=p_request;
 RETURN jsonb_build_object('ok',true,'reused',false,'result',p_result,'execution_authorized',false,'actual_capacity_reserved',false);
END $function$;

CREATE OR REPLACE FUNCTION public.cloud_rehearse_capacity_hold(p_owner uuid, p_slot smallint, p_plan_instance_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE p public.cloud_resource_plans%ROWTYPE; h public.cloud_capacity_holds%ROWTYPE;
 t timestamptz; n integer; cpu integer; mem integer; disk integer; journal public.cloud_capacity_recovery%ROWTYPE;
BEGIN
 IF p_owner IS NULL OR p_slot IS NULL OR p_slot NOT BETWEEN 1 AND 4 OR p_plan_instance_id IS NULL OR p_request_id IS NULL THEN
  RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261130,pg_catalog.hashtext(p_owner::text));
 IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RETURN jsonb_build_object('ok',false,'reason','unsupported_isolation'); END IF;
 t:=pg_catalog.clock_timestamp();
 SELECT * INTO journal FROM public.cloud_capacity_recovery WHERE owner_id=p_owner AND request_id=p_request_id;
 IF FOUND THEN
  IF journal.slot<>p_slot OR journal.plan_instance_id<>p_plan_instance_id THEN RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict'); END IF;
  IF NOT EXISTS(SELECT 1 FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND request_id=p_request_id AND plan_instance_id=p_plan_instance_id) THEN RETURN jsonb_build_object('ok',false,'reason','plan_retired'); END IF;
 END IF;
 SELECT * INTO h FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND request_id=p_request_id;
 IF FOUND THEN
  IF h.slot<>p_slot OR h.plan_instance_id<>p_plan_instance_id THEN RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict'); END IF;
  RETURN jsonb_build_object('ok',true,'reused',true,'request_id',h.request_id,'state',CASE WHEN h.released_at IS NOT NULL THEN 'released' WHEN h.expires_at<=t THEN 'expired' ELSE 'held' END,'expires_at',h.expires_at,'execution_authorized',false,'actual_capacity_reserved',false);
 END IF;
 SELECT * INTO p FROM public.cloud_resource_plans WHERE owner_id=p_owner AND slot=p_slot AND plan_instance_id=p_plan_instance_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF EXISTS(SELECT 1 FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND slot=p_slot) THEN
  RETURN jsonb_build_object('ok',false,'reason','plan_already_consumed'); END IF;
 SELECT count(*),COALESCE(sum(r.cpu_cores),0),COALESCE(sum(r.memory_mib),0),COALESCE(sum(r.storage_gib),0)
 INTO n,cpu,mem,disk FROM public.cloud_capacity_holds c
 JOIN public.cloud_resource_plans r ON (r.owner_id,r.slot,r.plan_instance_id)=(c.owner_id,c.slot,c.plan_instance_id)
 WHERE c.owner_id=p_owner AND c.released_at IS NULL AND c.expires_at>t;
 IF n>=2 OR cpu+p.cpu_cores>4 OR mem+p.memory_mib>4096 OR disk+p.storage_gib>20 THEN
  RETURN jsonb_build_object('ok',false,'reason','rehearsal_quota'); END IF;
 IF (SELECT count(*) FROM public.cloud_capacity_recovery WHERE owner_id=p_owner)>=64 THEN RETURN jsonb_build_object('ok',false,'reason','recovery_history_limit'); END IF;
 INSERT INTO public.cloud_capacity_holds(owner_id,slot,plan_instance_id,request_id,held_at,expires_at)
 VALUES(p_owner,p_slot,p_plan_instance_id,p_request_id,t,t+pg_catalog.make_interval(mins=>p.duration_minutes));
 INSERT INTO public.cloud_capacity_recovery(owner_id,request_id,slot,plan_instance_id,held_at,expires_at) VALUES(p_owner,p_request_id,p_slot,p_plan_instance_id,t,t+pg_catalog.make_interval(mins=>p.duration_minutes));
 RETURN jsonb_build_object('ok',true,'reused',false,'request_id',p_request_id,'state','held','expires_at',t+pg_catalog.make_interval(mins=>p.duration_minutes),'execution_authorized',false,'actual_capacity_reserved',false);
EXCEPTION WHEN foreign_key_violation THEN
 RETURN jsonb_build_object('ok',false,'reason','not_found');
END $function$;

CREATE OR REPLACE FUNCTION public.cloud_release_capacity_hold(p_owner uuid, p_plan_instance_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE h public.cloud_capacity_holds%ROWTYPE; t timestamptz;
BEGIN
 IF p_owner IS NULL OR p_plan_instance_id IS NULL OR p_request_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261130,pg_catalog.hashtext(p_owner::text));
 SELECT * INTO h FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND plan_instance_id=p_plan_instance_id AND request_id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN
  IF EXISTS(SELECT 1 FROM public.cloud_capacity_recovery WHERE owner_id=p_owner AND request_id=p_request_id AND plan_instance_id=p_plan_instance_id) THEN RETURN jsonb_build_object('ok',false,'reason','plan_retired'); END IF;
  RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 t:=pg_catalog.clock_timestamp();
 IF h.released_at IS NOT NULL THEN RETURN jsonb_build_object('ok',true,'reused',true,'state','released','actual_capacity_reserved',false,'execution_authorized',false); END IF;
 IF h.expires_at<=t THEN RETURN jsonb_build_object('ok',true,'reused',true,'state','expired','actual_capacity_reserved',false,'execution_authorized',false); END IF;
 UPDATE public.cloud_capacity_holds SET released_at=t WHERE owner_id=p_owner AND request_id=p_request_id;
 UPDATE public.cloud_capacity_recovery SET released_at=t,lease_until=NULL WHERE owner_id=p_owner AND request_id=p_request_id;
 RETURN jsonb_build_object('ok',true,'reused',false,'state','released','actual_capacity_reserved',false,'execution_authorized',false);
END $function$;

CREATE OR REPLACE FUNCTION public.consume_tool_credits(p_user_id uuid, p_feature_key text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_active_count INTEGER;
  v_plan_id TEXT;
  v_enabled BOOLEAN;
  v_cost INTEGER;
  v_balance INTEGER;
  v_claim public.tool_request_claims%ROWTYPE;
  v_existing public.credit_ledger%ROWTYPE;
  v_transaction_id UUID;
BEGIN
  IF p_user_id IS NULL
     OR p_feature_key IS NULL
     OR p_feature_key !~ '^[a-z0-9][a-z0-9._-]{0,99}$'
     OR p_idempotency_key IS NULL
     OR length(p_idempotency_key) < 1
     OR length(p_idempotency_key) > 200 THEN
    RAISE EXCEPTION 'Invalid entitlement request';
  END IF;

  INSERT INTO public.credit_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_balance
  FROM public.credit_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT * INTO v_claim
  FROM public.tool_request_claims
  WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_claim.feature_key IS DISTINCT FROM p_feature_key THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different operation';
    END IF;
    RETURN jsonb_build_object(
      'allowed', true,
      'already_processed', true,
      'transaction_id', v_claim.transaction_id,
      'credits_charged', v_claim.credits_charged,
      'balance', v_balance
    );
  END IF;

  -- Preserve idempotency for paid spends created before this migration.
  SELECT * INTO v_existing
  FROM public.credit_ledger
  WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.transaction_type <> 'spend'
       OR v_existing.feature_key IS DISTINCT FROM p_feature_key THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different operation';
    END IF;

    INSERT INTO public.tool_request_claims (
      user_id, idempotency_key, feature_key, transaction_id, credits_charged
    ) VALUES (
      p_user_id, p_idempotency_key, p_feature_key,
      v_existing.transaction_id, v_existing.credits
    );

    RETURN jsonb_build_object(
      'allowed', true,
      'already_processed', true,
      'transaction_id', v_existing.transaction_id,
      'credits_charged', v_existing.credits,
      'balance', v_balance
    );
  END IF;

  SELECT count(*), min(plan_id)
  INTO v_active_count, v_plan_id
  FROM public.billing_subscriptions
  WHERE user_id = p_user_id AND status IN ('active', 'trialing');

  IF v_active_count > 1 THEN
    RAISE EXCEPTION 'Multiple active subscriptions require reconciliation';
  ELSIF v_active_count = 0 THEN
    v_plan_id := 'free';
  ELSIF v_plan_id IS NULL OR v_plan_id NOT IN ('premium', 'elite') THEN
    RAISE EXCEPTION 'Active subscription plan is not recognized';
  END IF;

  SELECT enabled, credits_per_use
  INTO v_enabled, v_cost
  FROM public.plan_entitlements
  WHERE plan_id = v_plan_id AND feature_key = p_feature_key;

  IF NOT FOUND OR v_enabled IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Feature is not enabled for the current plan';
  END IF;

  IF v_cost = 0 THEN
    INSERT INTO public.tool_request_claims (
      user_id, idempotency_key, feature_key, transaction_id, credits_charged
    ) VALUES (p_user_id, p_idempotency_key, p_feature_key, NULL, 0);

    RETURN jsonb_build_object(
      'allowed', true,
      'already_processed', false,
      'transaction_id', NULL,
      'credits_charged', 0,
      'balance', v_balance,
      'plan_id', v_plan_id
    );
  END IF;

  IF v_balance < v_cost THEN
    RAISE EXCEPTION 'Insufficient credits';
  END IF;

  UPDATE public.credit_accounts
  SET balance = balance - v_cost, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_ledger (
    user_id, idempotency_key, transaction_type, credits,
    balance_after, feature_key, source_key
  ) VALUES (
    p_user_id, p_idempotency_key, 'spend', v_cost,
    v_balance, p_feature_key, 'tool_usage'
  )
  RETURNING transaction_id INTO v_transaction_id;

  INSERT INTO public.tool_request_claims (
    user_id, idempotency_key, feature_key, transaction_id, credits_charged
  ) VALUES (
    p_user_id, p_idempotency_key, p_feature_key, v_transaction_id, v_cost
  );

  RETURN jsonb_build_object(
    'allowed', true,
    'already_processed', false,
    'transaction_id', v_transaction_id,
    'credits_charged', v_cost,
    'balance', v_balance,
    'plan_id', v_plan_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_claim_verification_attempt(p_user_id uuid, p_mission_id text)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$
  WITH slot AS (
    INSERT INTO public.ctf_verify_rate AS existing (
      user_id, mission_id, window_started_at, attempts, last_attempt_at
    )
    VALUES (p_user_id, p_mission_id, statement_timestamp(), 1, statement_timestamp())
    ON CONFLICT (user_id, mission_id) DO UPDATE SET
      window_started_at = CASE
        WHEN existing.window_started_at <= statement_timestamp() - interval '15 minutes'
          THEN statement_timestamp()
        ELSE existing.window_started_at
      END,
      attempts = CASE
        WHEN existing.window_started_at <= statement_timestamp() - interval '15 minutes'
          THEN 1
        ELSE existing.attempts + 1
      END,
      last_attempt_at = statement_timestamp()
    WHERE existing.window_started_at <= statement_timestamp() - interval '15 minutes'
       OR (
         existing.attempts < 12
         AND existing.last_attempt_at <= statement_timestamp() - interval '3 seconds'
       )
    RETURNING true
  )
  SELECT EXISTS (SELECT 1 FROM slot);
$function$;

CREATE OR REPLACE FUNCTION public.ctf_hosted_reserve_quote(p_owner_id text, p_fence_id uuid, p_session_id uuid, p_quote_nonce text, p_quote_sha256 text, p_reserved_micro_usd bigint, p_quote_expires_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_policy public.ctf_hosted_spend_policy%ROWTYPE;
  v_count bigint;
  v_total bigint;
BEGIN
  -- The trusted host verifies the pinned Ed25519 quote signature BEFORE
  -- calling this SQL function. The database validates the bound receipt and
  -- serialized reservation. A service-role leak remains a serious risk.
  IF p_owner_id IS NULL OR p_owner_id !~ '^[a-z][a-z0-9-]{2,39}$'
     OR p_fence_id IS NULL OR p_session_id IS NULL
     OR p_quote_nonce IS NULL
     OR p_quote_nonce !~ '^[0-9a-f]{32}$'
     OR p_quote_sha256 IS NULL
     OR p_quote_sha256 !~ '^[0-9a-f]{64}$'
     OR p_reserved_micro_usd IS NULL
     OR p_reserved_micro_usd NOT BETWEEN 1 AND 100000000
     OR p_quote_expires_at IS NULL
     OR p_quote_expires_at <= v_now
     OR p_quote_expires_at > v_now + interval '5 minutes'
  THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','invalid_quote'); END IF;

  -- Use the same transaction-level coordinator fence as the existing worker
  -- claim/report path, and a row lock on the singleton spend policy.
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);

  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_worker_lease
    WHERE singleton_id=1 AND owner_id=p_owner_id
      AND fence_id=p_fence_id AND expires_at>v_now
  ) THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','lease_lost'); END IF;

  SELECT * INTO v_policy FROM public.ctf_hosted_spend_policy
    WHERE singleton_id=1 FOR UPDATE;
  IF NOT FOUND OR v_policy.enabled IS DISTINCT FROM true
      OR v_policy.max_single_session_micro_usd=0
      OR v_policy.max_24h_micro_usd=0
      OR v_policy.max_reservations_per_24h=0
  THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','hosted_budget_disabled'); END IF;

  -- Never "reapprove" the same quote/session. A retry cannot be used to
  -- launch multiple paid VMs using one reservation.
  IF EXISTS(SELECT 1 FROM public.ctf_hosted_spend_reservations
            WHERE session_id=p_session_id) THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','duplicate_session');
  END IF;
  IF EXISTS(SELECT 1 FROM public.ctf_hosted_spend_reservations
            WHERE quote_nonce=p_quote_nonce) THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','quote_replayed');
  END IF;

  -- A browser-supplied session UUID is NOT enough; the elected worker must
  -- own a live provisional claim. Lock the session during the reservation.
  PERFORM 1 FROM public.ctf_range_sessions
  WHERE id=p_session_id AND status='provisioning'
    AND worker_fence_id=p_fence_id
    AND expires_at>v_now
  FOR SHARE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('ok',false,'reason','session_not_claimed');
  END IF;

  SELECT count(*),coalesce(sum(reserved_micro_usd),0)
    INTO v_count,v_total
  FROM public.ctf_hosted_spend_reservations
  WHERE reserved_at > v_now - interval '24 hours';

  IF p_reserved_micro_usd>v_policy.max_single_session_micro_usd
     OR v_count >= v_policy.max_reservations_per_24h
     OR v_total+p_reserved_micro_usd>v_policy.max_24h_micro_usd
  THEN RETURN pg_catalog.jsonb_build_object('ok',false,'reason','hosted_budget_exhausted'); END IF;

  INSERT INTO public.ctf_hosted_spend_reservations (
    session_id,quote_nonce,quote_sha256,reserved_micro_usd,
    quote_expires_at,reserved_at,owner_id,worker_fence_id
  ) VALUES (
    p_session_id,p_quote_nonce,p_quote_sha256,p_reserved_micro_usd,
    p_quote_expires_at,v_now,p_owner_id,p_fence_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'ok',true,'reserved_micro_usd',p_reserved_micro_usd,
    'reservationRecorded',true,
    'providerHardLimitVerified',false,
    'cloudProvisioningAllowed',false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_http_read_assessment(p_user uuid, p_session uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT coalesce((SELECT jsonb_build_object('ok',true,'sessionId',r.session_id,
   'correct',r.correct,'total',r.total,'submittedAt',r.submitted_at)
   FROM public.ctf_http_assessment_results r JOIN public.ctf_range_sessions s
   ON s.id=r.session_id AND s.user_id=r.user_id
   WHERE r.user_id=p_user AND r.session_id=p_session),'{"ok":false,"reason":"unavailable"}'::jsonb);
$function$;

CREATE OR REPLACE FUNCTION public.ctf_http_record_fenced_observation(p_user uuid, p_session uuid, p_bundle text, p_transcript text, p_facts jsonb, p_instance text, p_nonce text, p_worker_owner text, p_worker_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE lease public.ctf_range_worker_lease%ROWTYPE;
 s public.ctf_range_sessions%ROWTYPE;
 t timestamptz;
BEGIN
 IF p_user IS NULL OR p_session IS NULL OR p_worker_fence IS NULL
 OR p_worker_owner IS NULL OR p_worker_owner !~ '^[a-z][a-z0-9-]{2,39}$'
 OR p_instance IS DISTINCT FROM ('cr-'||pg_catalog.replace(p_session::text,'-',''))
 THEN RETURN false; END IF;
 -- Same lock order as worker inventory/claims; prevent concurrent takeover.
 PERFORM pg_catalog.pg_advisory_xact_lock(20261122,340);
 SELECT * INTO lease FROM public.ctf_range_worker_lease WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND OR lease.owner_id IS DISTINCT FROM p_worker_owner OR lease.fence_id IS DISTINCT FROM p_worker_fence
 THEN RETURN false; END IF;
 SELECT * INTO s FROM public.ctf_range_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
 IF NOT FOUND OR s.worker_fence_id IS DISTINCT FROM p_worker_fence
 OR s.provider_instance_ref IS DISTINCT FROM p_instance OR s.claimed_at IS NULL
 THEN RETURN false; END IF;
 -- Acquire remaining admission locks before reading the real clock.
 PERFORM 1 FROM public.ctf_http_assessment_policy WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM public.ctf_range_provider WHERE singleton_id=1 FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 t:=pg_catalog.clock_timestamp();
 IF lease.expires_at IS NULL OR lease.expires_at<=t OR s.status<>'running'
 OR s.started_at IS NULL OR s.started_at>t OR s.expires_at<=t THEN RETURN false; END IF;
 RETURN public.ctf_http_record_observation(p_user,p_session,p_bundle,p_transcript,p_facts,p_instance,p_nonce);
END; $function$;

CREATE OR REPLACE FUNCTION public.ctf_http_record_observation(p_user uuid, p_session uuid, p_bundle text, p_transcript text, p_facts jsonb, p_instance text, p_nonce text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s public.ctf_range_sessions%ROWTYPE;
  policy public.ctf_http_assessment_policy%ROWTYPE;
  provider public.ctf_range_provider%ROWTYPE;
  t timestamptz;
BEGIN
  IF p_user IS NULL OR p_session IS NULL OR p_bundle IS NULL OR p_transcript IS NULL
    OR p_instance IS NULL OR p_instance !~ '^[A-Za-z0-9._:-]{1,128}$'
    OR p_nonce IS NULL OR p_nonce !~ '^[a-f0-9]{64}$'
    OR p_bundle !~ '^[a-f0-9]{64}$' OR p_transcript !~ '^[a-f0-9]{64}$'
    OR p_facts IS DISTINCT FROM '{"authorization-denial":403,"unknown-resource":404,"method-restriction":405,"allowed-method":"GET","cache-policy":"no-store","content-sniffing":"nosniff"}'::jsonb
  THEN RETURN false; END IF;
  SELECT * INTO s FROM public.ctf_range_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO policy FROM public.ctf_http_assessment_policy WHERE singleton_id=1 FOR SHARE;
  SELECT * INTO provider FROM public.ctf_range_provider WHERE singleton_id=1 FOR SHARE;
  t:=pg_catalog.clock_timestamp();
  IF s.status<>'running' OR s.started_at IS NULL OR s.started_at>t OR s.expires_at<=t
    OR s.provider_instance_ref IS DISTINCT FROM p_instance OR policy.enabled IS DISTINCT FROM true
    OR policy.reviewed_bundle_sha IS DISTINCT FROM p_bundle
    OR provider.enabled IS DISTINCT FROM true OR provider.ingress_approved IS DISTINCT FROM true
    OR provider.max_active_sessions<1 OR provider.last_heartbeat_at IS NULL
    OR provider.last_heartbeat_at<=t-interval '60 seconds' OR provider.last_heartbeat_at>t+interval '5 seconds'
  THEN RETURN false; END IF;
  INSERT INTO public.ctf_http_assessment_observations(session_id,user_id,bundle_sha,transcript_sha,observed_at,facts,instance_ref,observation_nonce)
    VALUES(p_session,p_user,p_bundle,p_transcript,t,p_facts,p_instance,p_nonce) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END; $function$;

CREATE OR REPLACE FUNCTION public.ctf_http_submit_assessment(p_user uuid, p_session uuid, p_grant_hash text, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE s public.ctf_range_sessions%ROWTYPE;
  policy public.ctf_http_assessment_policy%ROWTYPE;
  provider public.ctf_range_provider%ROWTYPE;
  g public.ctf_range_access_grants%ROWTYPE;
  obs public.ctf_http_assessment_observations%ROWTYPE;
  t timestamptz; score integer; k text; x jsonb;
  deny constant jsonb:='{"ok":false,"reason":"unavailable"}';
BEGIN
  IF p_user IS NULL OR p_session IS NULL OR p_grant_hash IS NULL OR p_grant_hash !~ '^[a-f0-9]{64}$'
    OR p_answers IS NULL OR pg_catalog.jsonb_typeof(p_answers)<>'object'
    OR pg_catalog.octet_length(p_answers::text)>512
  THEN RETURN deny; END IF;
  IF (SELECT count(*) FROM pg_catalog.jsonb_object_keys(p_answers))<>6 THEN RETURN deny; END IF;
  FOR k,x IN SELECT key,value FROM pg_catalog.jsonb_each(p_answers) LOOP
    IF k IN ('authorization-denial','unknown-resource','method-restriction') THEN
      IF x NOT IN ('200'::jsonb,'403'::jsonb,'404'::jsonb,'405'::jsonb) THEN RETURN deny; END IF;
    ELSIF k='allowed-method' THEN
      IF x NOT IN ('"GET"'::jsonb,'"POST"'::jsonb,'"PUT"'::jsonb) THEN RETURN deny; END IF;
    ELSIF k='cache-policy' THEN
      IF x NOT IN ('"no-store"'::jsonb,'"public"'::jsonb,'"max-age=60"'::jsonb) THEN RETURN deny; END IF;
    ELSIF k='content-sniffing' THEN
      IF x NOT IN ('"nosniff"'::jsonb,'"sniff"'::jsonb,'"none"'::jsonb) THEN RETURN deny; END IF;
    ELSE RETURN deny;
    END IF;
  END LOOP;
  SELECT * INTO s FROM public.ctf_range_sessions WHERE id=p_session AND user_id=p_user FOR UPDATE;
  IF NOT FOUND THEN RETURN deny; END IF;
  SELECT * INTO policy FROM public.ctf_http_assessment_policy WHERE singleton_id=1 FOR SHARE;
  SELECT * INTO provider FROM public.ctf_range_provider WHERE singleton_id=1 FOR SHARE;
  SELECT * INTO g FROM public.ctf_range_access_grants
    WHERE session_id=p_session AND user_id=p_user AND token_hash=p_grant_hash FOR SHARE;
  IF NOT FOUND THEN RETURN deny; END IF;
  SELECT * INTO obs FROM public.ctf_http_assessment_observations
    WHERE session_id=p_session AND user_id=p_user;
  IF NOT FOUND THEN RETURN deny; END IF;
  t:=pg_catalog.clock_timestamp();
  IF s.status<>'running' OR s.started_at IS NULL OR s.started_at>t OR s.expires_at<=t
    OR s.provider_instance_ref IS DISTINCT FROM obs.instance_ref OR policy.enabled IS DISTINCT FROM true
    OR policy.reviewed_bundle_sha IS DISTINCT FROM obs.bundle_sha
    OR obs.observed_at<s.started_at OR obs.observed_at>t
    OR provider.enabled IS DISTINCT FROM true OR provider.ingress_approved IS DISTINCT FROM true
    OR provider.max_active_sessions<1 OR provider.last_heartbeat_at IS NULL
    OR provider.last_heartbeat_at<=t-interval '60 seconds' OR provider.last_heartbeat_at>t+interval '5 seconds'
    OR g.revoked_at IS NOT NULL OR g.issued_at>t OR g.expires_at<=t
    OR public.ctf_range_check_access_grant(p_session,p_user,p_grant_hash) IS DISTINCT FROM true
  THEN RETURN deny; END IF;
  SELECT count(*) INTO score FROM pg_catalog.jsonb_each(obs.facts) f WHERE p_answers->f.key=f.value;
  INSERT INTO public.ctf_http_assessment_results(session_id,user_id,correct,submitted_at)
    VALUES(p_session,p_user,score,t) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','already_submitted'); END IF;
  RETURN jsonb_build_object('ok',true,'sessionId',p_session,'correct',score,'total',6,'submittedAt',t);
END; $function$;

CREATE OR REPLACE FUNCTION public.ctf_range_check_access_grant(p_session_id uuid, p_user_id uuid, p_token_hash text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT
    p_session_id IS NOT NULL
    AND p_user_id IS NOT NULL
    AND p_token_hash ~ '^[0-9a-f]{64}$'
    AND EXISTS (
      SELECT 1
      FROM public.ctf_range_access_grants g
      JOIN public.ctf_range_sessions s
        ON s.id = g.session_id AND s.user_id = g.user_id
      JOIN public.ctf_range_provider p ON p.singleton_id = 1
      WHERE g.session_id = p_session_id
        AND g.user_id = p_user_id
        AND g.token_hash = p_token_hash
        AND g.revoked_at IS NULL
        AND g.expires_at > pg_catalog.statement_timestamp()
        AND s.status = 'running'
        AND s.started_at IS NOT NULL
        AND s.provider_instance_ref IS NOT NULL
        AND s.expires_at > pg_catalog.statement_timestamp()
        AND p.enabled = true
        AND p.ingress_approved = true
        AND p.max_active_sessions > 0
        AND p.last_heartbeat_at > pg_catalog.statement_timestamp() - interval '60 seconds'
    );
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_claim_queued_session()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_session public.ctf_range_sessions%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_provider
    WHERE singleton_id = 1 AND enabled = true AND ingress_approved = true
      AND max_active_sessions > 0
      AND last_heartbeat_at > pg_catalog.statement_timestamp() - interval '60 seconds'
  ) THEN RETURN jsonb_build_object('ok', false, 'reason', 'provider_offline'); END IF;

  UPDATE public.ctf_range_sessions s
  SET status = 'provisioning', updated_at = pg_catalog.statement_timestamp()
  WHERE s.id = (
    SELECT q.id FROM public.ctf_range_sessions q
    WHERE q.status = 'queued' AND q.expires_at > pg_catalog.statement_timestamp()
    ORDER BY q.requested_at, q.id
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  RETURNING s.* INTO v_session;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'empty'); END IF;
  RETURN jsonb_build_object('ok', true, 'session_id', v_session.id,
    'challenge_pack', v_session.challenge_pack, 'expires_at', v_session.expires_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_issue_access_grant(p_user_id uuid, p_session_id uuid, p_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_session public.ctf_range_sessions%ROWTYPE;
  v_provider public.ctf_range_provider%ROWTYPE;
  v_recent integer;
  v_active integer;
  v_expires timestamptz;
  v_grant_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL OR p_token_hash IS NULL
      OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 346);
  SELECT * INTO v_session FROM public.ctf_range_sessions
    WHERE id = p_session_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_session.status <> 'running'
      OR v_session.expires_at <= v_now
      OR v_session.started_at IS NULL
      OR v_session.provider_instance_ref IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','session_unavailable');
  END IF;

  SELECT * INTO v_provider FROM public.ctf_range_provider
    WHERE singleton_id = 1;
  IF NOT FOUND OR v_provider.enabled IS DISTINCT FROM true
      OR v_provider.ingress_approved IS DISTINCT FROM true
      OR v_provider.max_active_sessions < 1
      OR v_provider.last_heartbeat_at IS NULL
      OR v_provider.last_heartbeat_at <= v_now - interval '60 seconds' THEN
    RETURN jsonb_build_object('ok',false,'reason','provider_offline');
  END IF;

  SELECT count(*) INTO v_recent FROM public.ctf_range_access_grants
    WHERE user_id = p_user_id AND issued_at > v_now - interval '60 seconds';
  IF v_recent >= 4 THEN
    RETURN jsonb_build_object('ok',false,'reason','rate_limited');
  END IF;

  SELECT count(*) INTO v_active FROM public.ctf_range_access_grants
    WHERE user_id = p_user_id AND session_id = p_session_id
      AND revoked_at IS NULL AND expires_at > v_now;
  IF v_active >= 2 THEN
    RETURN jsonb_build_object('ok',false,'reason','active_limit');
  END IF;

  v_expires := LEAST(v_now + interval '60 seconds', v_session.expires_at);
  IF v_expires <= v_now THEN
    RETURN jsonb_build_object('ok',false,'reason','session_unavailable');
  END IF;

  INSERT INTO public.ctf_range_access_grants(
    session_id, user_id, token_hash, issued_at, expires_at
  ) VALUES (p_session_id, p_user_id, p_token_hash, v_now, v_expires)
  RETURNING id INTO v_grant_id;

  RETURN jsonb_build_object(
    'ok',true,'grant_id',v_grant_id,'session_id',p_session_id,
    'expires_at',v_expires,'duration_seconds',
    EXTRACT(EPOCH FROM (v_expires - v_now))
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_report_session(p_session_id uuid, p_next_state text, p_instance_ref text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_session_id IS NULL OR p_next_state NOT IN ('running','stopped','expired','failed')
    OR p_next_state IS NULL THEN RETURN false; END IF;

  IF p_next_state = 'running'
    AND (p_instance_ref IS NULL OR length(p_instance_ref) > 128
      OR p_instance_ref !~ '^[A-Za-z0-9._:-]+$') THEN RETURN false; END IF;

  UPDATE public.ctf_range_sessions
  SET status = p_next_state,
      provider_instance_ref = CASE WHEN p_next_state = 'running'
        THEN p_instance_ref ELSE provider_instance_ref END,
      started_at = CASE WHEN p_next_state = 'running'
        THEN pg_catalog.statement_timestamp() ELSE started_at END,
      finished_at = CASE WHEN p_next_state IN ('stopped','expired','failed')
        THEN pg_catalog.statement_timestamp() ELSE finished_at END,
      updated_at = pg_catalog.statement_timestamp()
  WHERE id = p_session_id
    AND (
      (status = 'provisioning' AND p_next_state = 'running'
       AND expires_at > pg_catalog.statement_timestamp())
      OR (status IN ('queued','provisioning','running','stopping')
          AND p_next_state IN ('stopped','expired','failed'))
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_request_session(p_user_id uuid, p_challenge_pack text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_provider public.ctf_range_provider%ROWTYPE;
  v_existing public.ctf_range_sessions%ROWTYPE;
  v_new public.ctf_range_sessions%ROWTYPE;
  v_active integer;
  v_daily integer;
BEGIN
  IF p_user_id IS NULL OR p_challenge_pack IS DISTINCT FROM 'http-basics-v1' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;

  -- Every request and stop goes through this transaction-scoped gate.
  -- Concurrent launches cannot exceed the same reserved capacity.
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);

  SELECT * INTO v_provider FROM public.ctf_range_provider WHERE singleton_id = 1;
  IF NOT FOUND OR v_provider.enabled IS DISTINCT FROM true
     OR v_provider.ingress_approved IS DISTINCT FROM true
     OR v_provider.max_active_sessions < 1
     OR v_provider.last_heartbeat_at IS NULL
     OR v_provider.last_heartbeat_at <= pg_catalog.statement_timestamp() - interval '60 seconds' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'provider_offline');
  END IF;

  -- Expired queued jobs cannot block quota. Running/starting jobs become
  -- stopping, but retain their reserved capacity until a worker confirms cleanup.
  UPDATE public.ctf_range_sessions
  SET status = 'expired', updated_at = pg_catalog.statement_timestamp(),
      finished_at = pg_catalog.statement_timestamp()
  WHERE status = 'queued' AND expires_at <= pg_catalog.statement_timestamp();

  UPDATE public.ctf_range_sessions
  SET status = 'stopping', updated_at = pg_catalog.statement_timestamp()
  WHERE status IN ('provisioning','running')
    AND expires_at <= pg_catalog.statement_timestamp();

  SELECT * INTO v_existing FROM public.ctf_range_sessions
  WHERE user_id = p_user_id
    AND status IN ('queued','provisioning','running','stopping')
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'session_id', v_existing.id,
      'status', v_existing.status, 'expires_at', v_existing.expires_at,
      'reused', true);
  END IF;

  SELECT count(*) INTO v_daily FROM public.ctf_range_sessions
  WHERE user_id = p_user_id
    AND requested_at > pg_catalog.statement_timestamp() - interval '24 hours';
  IF v_daily >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'daily_limit');
  END IF;

  SELECT count(*) INTO v_active FROM public.ctf_range_sessions
  WHERE status IN ('queued','provisioning','running','stopping');
  IF v_active >= v_provider.max_active_sessions THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'capacity_full');
  END IF;

  INSERT INTO public.ctf_range_sessions(
    user_id, challenge_pack, requested_at, expires_at
  )
  VALUES (p_user_id, 'http-basics-v1',
    pg_catalog.statement_timestamp(),
    pg_catalog.statement_timestamp() + interval '15 minutes')
  RETURNING * INTO v_new;

  RETURN jsonb_build_object('ok', true, 'session_id', v_new.id,
    'status', v_new.status, 'expires_at', v_new.expires_at,
    'reused', false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_revoke_access_after_stop()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.status = 'running' AND NEW.status IS DISTINCT FROM 'running' THEN
    UPDATE public.ctf_range_access_grants
    SET revoked_at = pg_catalog.statement_timestamp()
    WHERE session_id = NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_stop_session(p_user_id uuid, p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_result public.ctf_range_sessions%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_session_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);
  UPDATE public.ctf_range_sessions
  SET status = CASE WHEN status = 'queued' THEN 'stopped' ELSE 'stopping' END,
      updated_at = pg_catalog.statement_timestamp(),
      finished_at = CASE WHEN status = 'queued'
        THEN pg_catalog.statement_timestamp() ELSE finished_at END
  WHERE id = p_session_id AND user_id = p_user_id
    AND status IN ('queued','provisioning','running')
  RETURNING * INTO v_result;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true,
      'session_id', v_result.id, 'status', v_result.status);
  END IF;
  -- No disclosure whether another user's session exists.
  RETURN jsonb_build_object('ok', false, 'reason', 'not_found_or_closed');
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_worker_acquire(p_owner_id text, p_current_fence uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_row public.ctf_range_worker_lease%ROWTYPE;
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_fence uuid;
BEGIN
  IF p_owner_id IS NULL OR
     p_owner_id !~ '^[a-z][a-z0-9-]{2,39}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_worker');
  END IF;

  SELECT * INTO v_row FROM public.ctf_range_worker_lease
    WHERE singleton_id = 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','unavailable'); END IF;

  IF v_row.expires_at IS NOT NULL AND v_row.expires_at > v_now THEN
    IF v_row.owner_id IS DISTINCT FROM p_owner_id
       OR v_row.fence_id IS DISTINCT FROM p_current_fence THEN
      RETURN jsonb_build_object('ok',false,'reason','lease_busy');
    END IF;
    v_fence := v_row.fence_id;
  ELSE
    v_fence := gen_random_uuid();
  END IF;

  UPDATE public.ctf_range_worker_lease
  SET owner_id = p_owner_id, fence_id = v_fence,
    expires_at = v_now + interval '180 seconds', updated_at = v_now
  WHERE singleton_id = 1;

  -- A heartbeat means the worker IS ALIVE. It does not turn on the provider,
  -- approve ingress, or increase resource budgets.
  UPDATE public.ctf_range_provider
    SET last_heartbeat_at = v_now, updated_at = v_now
  WHERE singleton_id = 1;

  RETURN jsonb_build_object('ok',true,'fence_id',v_fence,
    'expires_at',v_now + interval '180 seconds');
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_worker_claim(p_owner_id text, p_fence_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_limits public.ctf_range_provider%ROWTYPE;
  v_count integer;
  v_row public.ctf_range_sessions%ROWTYPE;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);
  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_worker_lease
    WHERE singleton_id = 1 AND owner_id = p_owner_id
      AND fence_id = p_fence_id AND expires_at > v_now
  ) THEN RETURN jsonb_build_object('ok',false,'reason','lease_lost'); END IF;

  SELECT * INTO v_limits FROM public.ctf_range_provider
  WHERE singleton_id = 1 FOR UPDATE;
  IF NOT FOUND OR v_limits.enabled IS DISTINCT FROM true
     OR v_limits.ingress_approved IS DISTINCT FROM true
     OR v_limits.max_active_sessions < 1
     OR v_limits.last_heartbeat_at IS NULL
     OR v_limits.last_heartbeat_at <= v_now - interval '60 seconds' THEN
    RETURN jsonb_build_object('ok',false,'reason','provider_offline');
  END IF;

  IF v_limits.max_starts_per_24h < 1
     OR v_limits.max_reserved_minutes_per_24h < 15 THEN
    RETURN jsonb_build_object('ok',false,'reason','budget_disabled');
  END IF;

  SELECT count(*) INTO v_count FROM public.ctf_range_sessions
  WHERE claimed_at > v_now - interval '24 hours';
  IF v_count >= v_limits.max_starts_per_24h
    OR (v_count + 1) * 15 > v_limits.max_reserved_minutes_per_24h THEN
    RETURN jsonb_build_object('ok',false,'reason','budget_exhausted');
  END IF;

  UPDATE public.ctf_range_sessions s
  SET status='provisioning', claimed_at=v_now, worker_fence_id=p_fence_id,
    updated_at=v_now
  WHERE s.id = (
    SELECT q.id FROM public.ctf_range_sessions q
    WHERE q.status='queued' AND q.expires_at > v_now
    ORDER BY q.requested_at,q.id
    FOR UPDATE SKIP LOCKED LIMIT 1
  )
  RETURNING s.* INTO v_row;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','empty'); END IF;
  RETURN jsonb_build_object('ok',true,'session_id',v_row.id,
    'challenge_pack',v_row.challenge_pack, 'expires_at',v_row.expires_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_worker_inventory(p_owner_id text, p_fence_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_json jsonb;
  v_now timestamptz := pg_catalog.statement_timestamp();
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);
  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_worker_lease
    WHERE singleton_id = 1 AND owner_id = p_owner_id
      AND fence_id = p_fence_id AND expires_at > v_now
  ) THEN RETURN jsonb_build_object('ok',false,'reason','lease_lost'); END IF;

  -- Adopt ONLY sessions that were already claimed. Queued rows have no
  -- worker yet and are claimed independently through the budget gate.
  UPDATE public.ctf_range_sessions
  SET worker_fence_id = p_fence_id, updated_at = v_now
  WHERE status IN ('provisioning','running','stopping')
    AND claimed_at IS NOT NULL AND worker_fence_id IS DISTINCT FROM p_fence_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id',q.id, 'status',q.status, 'expiresAt',q.expires_at,
      'instanceRef',q.provider_instance_ref
    ) ORDER BY q.requested_at,q.id), '[]'::jsonb)
  INTO v_json
  FROM (
    SELECT id,status,expires_at,provider_instance_ref,requested_at
    FROM public.ctf_range_sessions
    WHERE status IN ('provisioning','running','stopping')
      AND worker_fence_id = p_fence_id
    ORDER BY requested_at,id
    LIMIT 12
  ) q;

  RETURN jsonb_build_object('ok',true,'sessions',v_json);
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_worker_release(p_owner_id text, p_fence_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_count integer;
BEGIN
  UPDATE public.ctf_range_worker_lease
  SET owner_id=NULL, fence_id=NULL, expires_at=NULL, updated_at=now()
  WHERE singleton_id=1 AND owner_id=p_owner_id AND fence_id=p_fence_id;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  RETURN v_count=1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.ctf_range_worker_report(p_owner_id text, p_fence_id uuid, p_session_id uuid, p_next_state text, p_instance_ref text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.statement_timestamp();
  v_count integer;
BEGIN
  IF p_fence_id IS NULL OR p_session_id IS NULL OR
    p_next_state IS NULL OR
    p_next_state NOT IN ('running','stopped','expired','failed') THEN
    RETURN false;
  END IF;
  IF p_next_state = 'running' AND
    p_instance_ref IS DISTINCT FROM
      'cr-' || replace(p_session_id::text, '-', '') THEN RETURN false; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(20261122, 340);
  IF NOT EXISTS (
    SELECT 1 FROM public.ctf_range_worker_lease
    WHERE singleton_id = 1 AND owner_id = p_owner_id
      AND fence_id = p_fence_id AND expires_at > v_now
  ) THEN RETURN false; END IF;

  UPDATE public.ctf_range_sessions
  SET status=p_next_state,
      provider_instance_ref = CASE WHEN p_next_state='running'
        THEN p_instance_ref ELSE provider_instance_ref END,
      started_at = CASE WHEN p_next_state='running' THEN v_now ELSE started_at END,
      finished_at = CASE WHEN p_next_state IN ('stopped','expired','failed')
        THEN v_now ELSE finished_at END,
      updated_at=v_now
  WHERE id=p_session_id AND worker_fence_id=p_fence_id
    AND (
      (status='provisioning' AND p_next_state='running'
        AND expires_at > v_now)
      OR (status IN ('provisioning','running','stopping')
        AND p_next_state IN ('stopped','expired','failed'))
    );
  GET DIAGNOSTICS v_count=ROW_COUNT;
  RETURN v_count=1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_accept_signed_report(p_agent_id uuid, p_signed_at timestamp with time zone, p_nonce_hash text, p_engine_available boolean, p_engine_version text, p_container_count integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_identity public.docker_agent_registrations%ROWTYPE;
  v_previous public.docker_agent_reports%ROWTYPE;
  v_now timestamptz := pg_catalog.statement_timestamp();
BEGIN
  IF p_agent_id IS NULL OR p_signed_at IS NULL OR p_nonce_hash IS NULL
    OR p_nonce_hash !~ '^[0-9a-f]{64}$'
    OR p_engine_available IS NULL OR p_engine_version IS NULL
    OR char_length(p_engine_version)>40
    OR (p_container_count IS NOT NULL AND p_container_count NOT BETWEEN 0 AND 5000)
    OR (NOT p_engine_available AND (p_engine_version<>'' OR p_container_count IS NOT NULL))
    OR (p_engine_available AND p_engine_version !~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,39}$')
  THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  IF p_signed_at < v_now - interval '90 seconds'
    OR p_signed_at > v_now + interval '60 seconds' THEN
    RETURN jsonb_build_object('ok',false,'reason','timestamp_out_of_window');
  END IF;
  SELECT * INTO v_identity FROM public.docker_agent_registrations
    WHERE id=p_agent_id FOR UPDATE;
  IF NOT FOUND OR v_identity.status<>'key_verified'
    OR v_identity.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','identity_unavailable');
  END IF;
  SELECT * INTO v_previous FROM public.docker_agent_reports
    WHERE agent_id=p_agent_id FOR UPDATE;
  IF FOUND THEN
    IF p_signed_at<=v_previous.last_signed_at
      OR p_nonce_hash=v_previous.last_nonce_hash THEN
      RETURN jsonb_build_object('ok',false,'reason','replayed_or_out_of_order');
    END IF;
    IF v_previous.last_received_at > v_now-interval '15 seconds' THEN
      RETURN jsonb_build_object('ok',false,'reason','rate_limited');
    END IF;
    IF v_previous.accepted_count>=2147483647 THEN
      RETURN jsonb_build_object('ok',false,'reason','limit_reached');
    END IF;
  END IF;
  INSERT INTO public.docker_agent_reports(
    agent_id,owner_id,last_signed_at,last_received_at,last_nonce_hash,
    engine_available,engine_version,container_count,accepted_count
  ) VALUES (
    p_agent_id,v_identity.owner_id,p_signed_at,v_now,p_nonce_hash,
    p_engine_available,p_engine_version,p_container_count,1
  ) ON CONFLICT(agent_id) DO UPDATE SET
    last_signed_at=excluded.last_signed_at,
    last_received_at=excluded.last_received_at,
    last_nonce_hash=excluded.last_nonce_hash,
    engine_available=excluded.engine_available,
    engine_version=excluded.engine_version,
    container_count=excluded.container_count,
    accepted_count=public.docker_agent_reports.accepted_count+1;
  INSERT INTO public.docker_agent_report_events(agent_id,owner_id,received_at,engine_available)
    VALUES(p_agent_id,v_identity.owner_id,v_now,p_engine_available);
  DELETE FROM public.docker_agent_report_events
    WHERE agent_id=p_agent_id AND id NOT IN (
      SELECT id FROM public.docker_agent_report_events
      WHERE agent_id=p_agent_id ORDER BY id DESC LIMIT 24
    );
  RETURN jsonb_build_object('ok',true,'agent_id',p_agent_id,
    'received_at',v_now,'reporting_status','signed_report_received');
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_command_authorize(p_agent_id uuid, p_claim_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz:=pg_catalog.statement_timestamp();
  v_claim public.docker_command_claims%ROWTYPE;
  v_request public.docker_control_requests%ROWTYPE;
  v_owner uuid;
BEGIN
  SELECT owner_id INTO v_owner FROM public.docker_agent_registrations
    WHERE id=p_agent_id AND status='key_verified' AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','agent_unavailable'); END IF;
  SELECT * INTO v_claim FROM public.docker_command_claims
    WHERE id=p_claim_id AND agent_id=p_agent_id AND owner_id=v_owner FOR UPDATE;
  IF NOT FOUND OR v_claim.state<>'claimed' OR v_claim.authorized_at IS NOT NULL
    OR v_claim.expires_at<=v_now THEN
    RETURN jsonb_build_object('ok',false,'reason','claim_unavailable');
  END IF;
  SELECT * INTO v_request FROM public.docker_control_requests
    WHERE id=v_claim.request_id AND owner_id=v_owner AND agent_id=p_agent_id FOR UPDATE;
  IF NOT FOUND OR v_request.state<>'approved' OR v_request.expires_at<=v_now
    OR NOT EXISTS(SELECT 1 FROM public.docker_control_policies
                  WHERE owner_id=v_owner AND enabled=true)
    OR NOT EXISTS(SELECT 1 FROM public.docker_agent_reports
      WHERE agent_id=p_agent_id AND owner_id=v_owner AND engine_available=true
        AND last_received_at>v_now-interval '3 minutes') THEN
    RETURN jsonb_build_object('ok',false,'reason','approval_unavailable');
  END IF;
  UPDATE public.docker_command_claims SET authorized_at=v_now WHERE id=p_claim_id;
  RETURN jsonb_build_object('ok',true,
    'agentId',p_agent_id,'claimId',p_claim_id,'requestId',v_request.id,
    'operation',v_request.operation,'containerId',v_request.container_id,
    'issuedAt',v_now,'expiresAt',LEAST(v_claim.expires_at,v_now+interval '15 seconds'));
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_command_claim(p_agent_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz:=pg_catalog.statement_timestamp();
  v_owner uuid; v_request public.docker_control_requests%ROWTYPE; v_claim uuid;
  v_deadline timestamptz;
BEGIN
  SELECT owner_id INTO v_owner FROM public.docker_agent_registrations
    WHERE id=p_agent_id AND status='key_verified' AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','agent_unavailable'); END IF;
  IF NOT EXISTS(SELECT 1 FROM public.docker_control_policies
    WHERE owner_id=v_owner AND enabled=true)
    OR NOT EXISTS(SELECT 1 FROM public.docker_agent_reports
      WHERE agent_id=p_agent_id AND owner_id=v_owner AND engine_available=true
        AND last_received_at>v_now-interval '3 minutes')
    THEN RETURN jsonb_build_object('ok',false,'reason','not_ready'); END IF;
  IF EXISTS(SELECT 1 FROM public.docker_command_claims
    WHERE agent_id=p_agent_id AND state='claimed' AND expires_at>v_now)
    THEN RETURN jsonb_build_object('ok',true,'job',NULL); END IF;
  SELECT r.* INTO v_request FROM public.docker_control_requests AS r
    WHERE r.agent_id=p_agent_id AND r.owner_id=v_owner AND r.state='approved'
      AND r.expires_at>v_now AND r.approved_at IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.docker_command_claims d WHERE d.request_id=r.id)
    ORDER BY r.approved_at,r.id FOR UPDATE OF r SKIP LOCKED LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',true,'job',NULL); END IF;
  v_deadline:=LEAST(v_request.expires_at,v_now+interval '45 seconds');
  INSERT INTO public.docker_command_claims(request_id,agent_id,owner_id,claimed_at,expires_at)
    VALUES(v_request.id,p_agent_id,v_owner,v_now,v_deadline) RETURNING id INTO v_claim;
  RETURN jsonb_build_object('ok',true,'job',jsonb_build_object(
    'claimId',v_claim,'requestId',v_request.id,'agentId',p_agent_id,
    'operation',v_request.operation,'containerId',v_request.container_id,
    'expiresAt',v_deadline));
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_command_consume_nonce(p_agent_id uuid, p_nonce_hash text, p_signed_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_now timestamptz:=pg_catalog.statement_timestamp(); v_owner uuid;
BEGIN
  IF p_agent_id IS NULL OR p_nonce_hash IS NULL
    OR p_nonce_hash !~ '^[0-9a-f]{64}$' OR p_signed_at IS NULL
    OR p_signed_at<v_now-interval '45 seconds'
    OR p_signed_at>v_now+interval '30 seconds' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_or_expired');
  END IF;
  SELECT owner_id INTO v_owner FROM public.docker_agent_registrations
    WHERE id=p_agent_id AND status='key_verified' AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','agent_unavailable'); END IF;
  -- Serialize all signed actions for an agent and fence identical replayed nonces.
  IF (SELECT count(*) FROM public.docker_command_nonces
      WHERE agent_id=p_agent_id AND seen_at>v_now-interval '60 seconds')>=12 THEN
    RETURN jsonb_build_object('ok',false,'reason','rate_limited');
  END IF;
  INSERT INTO public.docker_command_nonces(agent_id,nonce_hash,seen_at)
    VALUES(p_agent_id,p_nonce_hash,v_now) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','replayed'); END IF;
  DELETE FROM public.docker_command_nonces WHERE agent_id=p_agent_id
    AND seen_at<v_now-interval '1 day';
  RETURN jsonb_build_object('ok',true,'owner_id',v_owner);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_command_finish(p_agent_id uuid, p_claim_id uuid, p_outcome text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_owner uuid; v_claim public.docker_command_claims%ROWTYPE;
BEGIN
  IF p_agent_id IS NULL OR p_claim_id IS NULL OR p_outcome IS NULL
    OR p_outcome NOT IN ('completed','failed','guard_denied') THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  SELECT owner_id INTO v_owner FROM public.docker_agent_registrations
    WHERE id=p_agent_id AND status='key_verified' AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','agent_unavailable'); END IF;
  SELECT * INTO v_claim FROM public.docker_command_claims
    WHERE id=p_claim_id AND agent_id=p_agent_id AND owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','claim_unavailable'); END IF;
  IF v_claim.state='reported_'||p_outcome AND v_claim.reported_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok',true,'claim_id',p_claim_id,'state',v_claim.state,'reused',true);
  END IF;
  IF v_claim.state<>'claimed' OR v_claim.authorized_at IS NULL
    OR v_claim.claimed_at<=pg_catalog.statement_timestamp()-interval '5 minutes' THEN
    RETURN jsonb_build_object('ok',false,'reason','claim_unavailable');
  END IF;
  UPDATE public.docker_command_claims SET
    state='reported_'||p_outcome,reported_at=pg_catalog.statement_timestamp()
    WHERE id=p_claim_id AND agent_id=p_agent_id AND owner_id=v_owner
      AND state='claimed' AND authorized_at IS NOT NULL;
  RETURN jsonb_build_object('ok',true,'claim_id',p_claim_id,'state','reported_'||p_outcome,'reused',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_create_control_request(p_owner_id uuid, p_agent_id uuid, p_request_key uuid, p_operation text, p_container_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz:=pg_catalog.statement_timestamp();
  v_policy public.docker_control_policies%ROWTYPE;
  v_old public.docker_control_requests%ROWTYPE;
  v_id uuid;
BEGIN
  IF p_owner_id IS NULL OR p_agent_id IS NULL OR p_request_key IS NULL
    OR p_operation IS NULL OR p_operation NOT IN ('start','stop','restart')
    OR p_container_id IS NULL OR p_container_id !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
  SELECT * INTO v_old FROM public.docker_control_requests
    WHERE owner_id=p_owner_id AND request_key=p_request_key;
  IF FOUND THEN
    IF v_old.agent_id=p_agent_id AND v_old.operation=p_operation
       AND v_old.container_id=p_container_id THEN
      RETURN jsonb_build_object('ok',true,'request_id',v_old.id,
        'state',v_old.state,'expires_at',v_old.expires_at,'reused',true);
    END IF;
    RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
  END IF;
  SELECT * INTO v_policy FROM public.docker_control_policies
    WHERE owner_id=p_owner_id AND enabled=true;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','policy_disabled'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.docker_agent_registrations a
    JOIN public.docker_agent_reports r ON r.agent_id=a.id AND r.owner_id=a.owner_id
    WHERE a.id=p_agent_id AND a.owner_id=p_owner_id AND a.status='key_verified'
      AND a.revoked_at IS NULL AND r.engine_available=true
      AND r.last_received_at>v_now-interval '3 minutes'
  ) THEN RETURN jsonb_build_object('ok',false,'reason','agent_unavailable'); END IF;
  IF (SELECT count(*) FROM public.docker_control_requests
       WHERE owner_id=p_owner_id AND requested_at>v_now-interval '24 hours')>=v_policy.daily_limit
  THEN RETURN jsonb_build_object('ok',false,'reason','daily_limit'); END IF;
  IF (SELECT count(*) FROM public.docker_control_requests
      WHERE owner_id=p_owner_id AND state IN ('pending','approved') AND expires_at>v_now)>=3
  THEN RETURN jsonb_build_object('ok',false,'reason','open_limit'); END IF;
  INSERT INTO public.docker_control_requests(
    owner_id,agent_id,request_key,operation,container_id,expires_at)
    VALUES(p_owner_id,p_agent_id,p_request_key,p_operation,p_container_id,v_now+interval '10 minutes')
    RETURNING id INTO v_id;
  INSERT INTO public.docker_control_events(owner_id,request_id,event_kind)
    VALUES(p_owner_id,v_id,'requested');
  RETURN jsonb_build_object('ok',true,'request_id',v_id,
    'state','pending','expires_at',v_now+interval '10 minutes','reused',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_decide_control_request(p_owner_id uuid, p_request_id uuid, p_decision text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_now timestamptz:=pg_catalog.statement_timestamp();
  v_request public.docker_control_requests%ROWTYPE;
BEGIN
  IF p_owner_id IS NULL OR p_request_id IS NULL
    OR p_decision IS NULL OR p_decision NOT IN ('approve','reject','cancel') THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
  SELECT * INTO v_request FROM public.docker_control_requests
    WHERE id=p_request_id AND owner_id=p_owner_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF v_request.expires_at<=v_now THEN
    RETURN jsonb_build_object('ok',false,'reason','expired');
  END IF;
  IF (p_decision IN ('approve','reject') AND v_request.state<>'pending')
    OR (p_decision='cancel' AND v_request.state NOT IN ('pending','approved')) THEN
    RETURN jsonb_build_object('ok',false,'reason','already_decided');
  END IF;
  IF p_decision='approve' THEN
    IF NOT EXISTS (SELECT 1 FROM public.docker_control_policies
      WHERE owner_id=p_owner_id AND enabled=true) THEN
      RETURN jsonb_build_object('ok',false,'reason','policy_disabled');
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.docker_agent_registrations a
      JOIN public.docker_agent_reports r ON r.agent_id=a.id AND r.owner_id=a.owner_id
      WHERE a.id=v_request.agent_id AND a.owner_id=p_owner_id
        AND a.status='key_verified' AND a.revoked_at IS NULL
        AND r.engine_available=true AND r.last_received_at>v_now-interval '3 minutes'
    ) THEN RETURN jsonb_build_object('ok',false,'reason','agent_unavailable'); END IF;
    UPDATE public.docker_control_requests
      SET state='approved',approved_at=v_now WHERE id=p_request_id AND owner_id=p_owner_id;
  ELSIF p_decision='reject' THEN
    UPDATE public.docker_control_requests
      SET state='rejected',resolved_at=v_now WHERE id=p_request_id AND owner_id=p_owner_id;
  ELSE
    UPDATE public.docker_control_requests
      SET state='cancelled',resolved_at=v_now WHERE id=p_request_id AND owner_id=p_owner_id;
  END IF;
  INSERT INTO public.docker_control_events(owner_id,request_id,event_kind)
    VALUES(p_owner_id,p_request_id,
      CASE p_decision WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected'
           ELSE 'cancelled' END);
  RETURN jsonb_build_object('ok',true,'request_id',p_request_id,
    'state',CASE p_decision WHEN 'approve' THEN 'approved'
      WHEN 'reject' THEN 'rejected' ELSE 'cancelled' END,
    'execution_status','not_executed');
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_identity_begin_enrollment(p_user_id uuid, p_workspace_id uuid, p_name text, p_public_key text, p_nonce_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid; v_expiry timestamptz;
BEGIN
  IF p_user_id IS NULL OR p_workspace_id IS NULL
    OR p_name IS NULL OR char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 1 AND 64
    OR p_public_key IS NULL OR p_public_key !~ '^[A-Za-z0-9_-]{43}$'
    OR p_nonce_hash IS NULL OR p_nonce_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_user_id::text));
  IF NOT EXISTS (SELECT 1 FROM public.docker_identity_workspaces
                 WHERE id=p_workspace_id AND owner_id=p_user_id) THEN
    RETURN jsonb_build_object('ok',false,'reason','workspace_unavailable');
  END IF;
  IF (SELECT count(*) FROM public.docker_agent_registrations
      WHERE owner_id=p_user_id AND created_at > now() - interval '24 hours') >= 15 THEN
    RETURN jsonb_build_object('ok',false,'reason','daily_limit');
  END IF;
  IF (SELECT count(*) FROM public.docker_agent_registrations
      WHERE owner_id=p_user_id AND status <> 'revoked') >= 10 THEN
    RETURN jsonb_build_object('ok',false,'reason','agent_limit');
  END IF;
  IF EXISTS (SELECT 1 FROM public.docker_agent_registrations
             WHERE public_key=p_public_key) THEN
    RETURN jsonb_build_object('ok',false,'reason','key_registered');
  END IF;
  v_expiry := pg_catalog.statement_timestamp() + interval '10 minutes';
  INSERT INTO public.docker_agent_registrations(
    owner_id,workspace_id,display_name,public_key,status,nonce_sha256,challenge_expires_at
  ) VALUES (p_user_id,p_workspace_id,pg_catalog.btrim(p_name),
            p_public_key,'pending',p_nonce_hash,v_expiry)
  RETURNING id INTO v_id;
  INSERT INTO public.docker_agent_enrollment_events(owner_id,agent_id,event_kind)
    VALUES (p_user_id,v_id,'challenge_issued');
  RETURN jsonb_build_object('ok',true,'agent_id',v_id,'expires_at',v_expiry);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_identity_create_workspace(p_user_id uuid, p_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_name IS NULL
    OR char_length(pg_catalog.btrim(p_name)) NOT BETWEEN 1 AND 64 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_user_id::text));
  IF (SELECT count(*) FROM public.docker_identity_workspaces WHERE owner_id=p_user_id) >= 3 THEN
    RETURN jsonb_build_object('ok',false,'reason','workspace_limit');
  END IF;
  INSERT INTO public.docker_identity_workspaces(owner_id,name)
    VALUES(p_user_id,pg_catalog.btrim(p_name)) RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok',true,'workspace_id',v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_identity_finish_enrollment(p_user_id uuid, p_agent_id uuid, p_nonce_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_agent_id IS NULL OR
     p_nonce_hash IS NULL OR p_nonce_hash !~ '^[0-9a-f]{64}$' THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  UPDATE public.docker_agent_registrations
    SET status='key_verified',nonce_sha256=NULL,challenge_expires_at=NULL,
        key_verified_at=pg_catalog.statement_timestamp()
    WHERE id=p_agent_id AND owner_id=p_user_id
      AND status='pending' AND nonce_sha256=p_nonce_hash
      AND challenge_expires_at > pg_catalog.statement_timestamp()
    RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','not_pending_or_expired');
  END IF;
  INSERT INTO public.docker_agent_enrollment_events(owner_id,agent_id,event_kind)
    VALUES(p_user_id,v_id,'key_verified');
  RETURN jsonb_build_object('ok',true,'agent_id',v_id,'status','key_verified');
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_identity_revoke_enrollment(p_user_id uuid, p_agent_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
  IF p_user_id IS NULL OR p_agent_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  UPDATE public.docker_agent_registrations
    SET status='revoked',nonce_sha256=NULL,challenge_expires_at=NULL,
        revoked_at=pg_catalog.statement_timestamp()
    WHERE id=p_agent_id AND owner_id=p_user_id AND status <> 'revoked'
    RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  INSERT INTO public.docker_agent_enrollment_events(owner_id,agent_id,event_kind)
    VALUES(p_user_id,v_id,'revoked');
  RETURN jsonb_build_object('ok',true,'agent_id',v_id,'status','revoked');
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_lab_escalate_incident(p_owner_id uuid, p_incident_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_now timestamptz:=pg_catalog.statement_timestamp();
 v_case public.docker_lab_incidents%ROWTYPE;
 v_cancelled integer:=0;
BEGIN
 IF p_owner_id IS NULL OR p_incident_id IS NULL OR p_note IS NULL
   OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 20 AND 500
   OR p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_case FROM public.docker_lab_incidents
   WHERE id=p_incident_id AND owner_id=p_owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF v_case.status='escalated' THEN
   RETURN jsonb_build_object('ok',true,'incident_id',p_incident_id,
     'status','escalated','incident_hold',true,'reused',true);
 END IF;
 IF (SELECT count(*) FROM public.docker_lab_incident_events
     WHERE incident_id=p_incident_id)>=20 THEN
   RETURN jsonb_build_object('ok',false,'reason','event_limit');
 END IF;
 INSERT INTO public.docker_control_policies(owner_id,enabled,incident_hold,incident_hold_at,updated_at)
   VALUES(p_owner_id,false,true,v_now,v_now)
 ON CONFLICT(owner_id) DO UPDATE
   SET enabled=false,incident_hold=true,incident_hold_at=v_now,updated_at=v_now;
 -- Outstanding plans are cancelled transactionally; previously issued permits
 -- cannot be clawed back and are explicitly NOT represented as cancelled execution.
 WITH cancelled AS (
   UPDATE public.docker_control_requests
     SET state='cancelled',resolved_at=v_now
     WHERE owner_id=p_owner_id AND state IN ('pending','approved')
     RETURNING id
 ), events AS (
   INSERT INTO public.docker_control_events(owner_id,request_id,event_kind)
     SELECT p_owner_id,id,'cancelled' FROM cancelled RETURNING id
 )
 SELECT count(*)::integer INTO v_cancelled FROM cancelled;
 UPDATE public.docker_lab_incidents SET status='escalated',updated_at=v_now
   WHERE id=p_incident_id AND owner_id=p_owner_id;
 INSERT INTO public.docker_lab_incident_events(incident_id,owner_id,action,note,occurred_at)
   VALUES(p_incident_id,p_owner_id,'escalated',pg_catalog.btrim(p_note),v_now);
 RETURN jsonb_build_object('ok',true,'incident_id',p_incident_id,
   'status','escalated','incident_hold',true,'cancelled_plans',v_cancelled,
   'already_issued_permits_revoked',false,'reused',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_lab_open_incident(p_owner_id uuid, p_claim_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_now timestamptz:=pg_catalog.statement_timestamp();
 v_claim public.docker_command_claims%ROWTYPE;
 v_existing public.docker_lab_incidents%ROWTYPE;
 v_reason text;v_id uuid;
BEGIN
 IF p_owner_id IS NULL OR p_claim_id IS NULL OR p_note IS NULL
   OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 12 AND 500
   OR p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_claim FROM public.docker_command_claims
   WHERE id=p_claim_id AND owner_id=p_owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO v_existing FROM public.docker_lab_incidents
   WHERE claim_id=p_claim_id AND owner_id=p_owner_id;
 IF FOUND THEN RETURN jsonb_build_object('ok',true,'incident_id',v_existing.id,
   'status',v_existing.status,'reused',true); END IF;
 IF v_claim.state='reported_failed' THEN v_reason:='reported_failed';
 ELSIF v_claim.state='reported_guard_denied' THEN v_reason:='reported_guard_denied';
 ELSIF v_claim.state='claimed' AND v_claim.claimed_at <= v_now-interval '45 seconds'
   THEN v_reason:='missing_receipt';
 ELSE RETURN jsonb_build_object('ok',false,'reason','not_actionable'); END IF;
 IF (SELECT count(*) FROM public.docker_lab_incidents WHERE owner_id=p_owner_id)>=50
   THEN RETURN jsonb_build_object('ok',false,'reason','case_limit'); END IF;
 IF (SELECT count(*) FROM public.docker_lab_incidents
     WHERE owner_id=p_owner_id AND created_at>v_now-interval '24 hours')>=12
   THEN RETURN jsonb_build_object('ok',false,'reason','daily_limit'); END IF;
 INSERT INTO public.docker_lab_incidents(claim_id,owner_id,reason,status,created_at,updated_at)
   VALUES(p_claim_id,p_owner_id,v_reason,'open',v_now,v_now) RETURNING id INTO v_id;
 INSERT INTO public.docker_lab_incident_events(incident_id,owner_id,action,note,occurred_at)
   VALUES(v_id,p_owner_id,'opened',pg_catalog.btrim(p_note),v_now);
 RETURN jsonb_build_object('ok',true,'incident_id',v_id,
   'reason',v_reason,'status','open','reused',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_lab_release_incident_hold(p_owner_id uuid, p_incident_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_now timestamptz:=pg_catalog.statement_timestamp();
 v_case public.docker_lab_incidents%ROWTYPE;
 v_remaining integer:=0;
BEGIN
 IF p_owner_id IS NULL OR p_incident_id IS NULL OR p_note IS NULL
   OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 20 AND 500
   OR p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_case FROM public.docker_lab_incidents
   WHERE id=p_incident_id AND owner_id=p_owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF v_case.status<>'escalated' THEN
   RETURN jsonb_build_object('ok',false,'reason','not_escalated');
 END IF;
 IF (SELECT count(*) FROM public.docker_lab_incident_events
     WHERE incident_id=p_incident_id)>=20 THEN
   RETURN jsonb_build_object('ok',false,'reason','event_limit');
 END IF;
 UPDATE public.docker_lab_incidents SET status='investigating',updated_at=v_now
   WHERE id=p_incident_id AND owner_id=p_owner_id;
 INSERT INTO public.docker_lab_incident_events(incident_id,owner_id,action,note,occurred_at)
   VALUES(p_incident_id,p_owner_id,'hold_released',pg_catalog.btrim(p_note),v_now);
 SELECT count(*)::integer INTO v_remaining FROM public.docker_lab_incidents
   WHERE owner_id=p_owner_id AND status='escalated';
 IF v_remaining=0 THEN
   UPDATE public.docker_control_policies SET incident_hold=false,
     incident_hold_at=NULL,enabled=false,updated_at=v_now WHERE owner_id=p_owner_id;
 END IF;
 RETURN jsonb_build_object('ok',true,'incident_id',p_incident_id,
   'status','investigating','incident_hold',v_remaining>0,
   'review_policy_reenabled',false,'other_escalations_remaining',v_remaining);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_lab_triage_incident(p_owner_id uuid, p_incident_id uuid, p_status text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_case public.docker_lab_incidents%ROWTYPE;v_now timestamptz:=pg_catalog.statement_timestamp();
BEGIN
 IF p_owner_id IS NULL OR p_incident_id IS NULL OR p_status IS NULL
   OR p_status NOT IN ('investigating','reviewed') OR p_note IS NULL
   OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 12 AND 500
   OR p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_case FROM public.docker_lab_incidents
   WHERE id=p_incident_id AND owner_id=p_owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF v_case.status='escalated' THEN
   RETURN jsonb_build_object('ok',false,'reason','release_required');
 END IF;
 IF v_case.status=p_status THEN RETURN jsonb_build_object('ok',true,
   'incident_id',p_incident_id,'status',p_status,'reused',true); END IF;
 IF (SELECT count(*) FROM public.docker_lab_incident_events
     WHERE incident_id=p_incident_id)>=20 THEN
   RETURN jsonb_build_object('ok',false,'reason','event_limit');
 END IF;
 UPDATE public.docker_lab_incidents SET status=p_status,updated_at=v_now
   WHERE id=p_incident_id AND owner_id=p_owner_id;
 INSERT INTO public.docker_lab_incident_events(incident_id,owner_id,action,note,occurred_at)
   VALUES(p_incident_id,p_owner_id,p_status,pg_catalog.btrim(p_note),v_now);
 RETURN jsonb_build_object('ok',true,'incident_id',p_incident_id,
   'status',p_status,'reused',false,'docker_execution_verified',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_decide_review(p_owner_id uuid, p_review_id uuid, p_next_state text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_case public.docker_release_reviews%ROWTYPE;
 v_now timestamptz:=pg_catalog.statement_timestamp();
BEGIN
 IF p_owner_id IS NULL OR p_review_id IS NULL OR p_next_state IS NULL OR
    p_next_state NOT IN ('in_review','reviewed','blocked') OR
    p_note IS NULL OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 12 AND 500 OR
    p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261124,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_case FROM public.docker_release_reviews
   WHERE owner_id=p_owner_id AND id=p_review_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF v_case.state=p_next_state THEN
   RETURN jsonb_build_object('ok',true,'review_id',p_review_id,
     'state',p_next_state,'reused',true,'deployment_authorized',false);
 END IF;
 IF v_case.state IN ('reviewed','blocked') OR
    (v_case.state='submitted' AND p_next_state='reviewed') THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_transition');
 END IF;
 IF p_next_state='reviewed' AND NOT EXISTS (
   SELECT 1 FROM public.docker_release_reviewer_assignments a
   WHERE a.review_id=p_review_id AND a.owner_id=p_owner_id AND
         a.reviewer_id<>p_owner_id AND
         a.candidate_sha256=v_case.candidate_sha256 AND a.state='accepted'
 ) THEN
   RETURN jsonb_build_object('ok',false,'reason','independent_reviewer_required');
 END IF;
 IF (SELECT count(*) FROM public.docker_release_review_events WHERE review_id=p_review_id)>=12 THEN
   RETURN jsonb_build_object('ok',false,'reason','event_limit');
 END IF;
 UPDATE public.docker_release_reviews
 SET state=p_next_state,updated_at=v_now,
   reviewed_at=CASE WHEN p_next_state IN ('reviewed','blocked') THEN v_now ELSE NULL END
 WHERE id=p_review_id AND owner_id=p_owner_id;
 INSERT INTO public.docker_release_review_events(
   review_id,owner_id,event_kind,note,occurred_at
 ) VALUES(p_review_id,p_owner_id,p_next_state,pg_catalog.btrim(p_note),v_now);
 RETURN jsonb_build_object('ok',true,'review_id',p_review_id,
   'state',p_next_state,'reused',false,'deployment_authorized',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_event_before_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE prev text;
BEGIN
 IF NEW.actor_id IS NULL THEN NEW.actor_id:=NEW.owner_id; END IF;
 SELECT entry_sha256 INTO prev FROM public.docker_release_review_events
 WHERE review_id=NEW.review_id ORDER BY id DESC LIMIT 1;
 NEW.previous_sha256:=COALESCE(prev,repeat('0',64));
 NEW.entry_sha256:=public.docker_release_event_sha256(
  NEW.id,NEW.review_id,NEW.owner_id,NEW.actor_id,
  NEW.event_kind,NEW.note,NEW.occurred_at,NEW.previous_sha256);
 RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_event_prevent_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 RAISE EXCEPTION 'Docker release history events cannot be modified by the application';
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_event_sha256(p_id bigint, p_review_id uuid, p_owner_id uuid, p_actor_id uuid, p_kind text, p_note text, p_at timestamp with time zone, p_previous text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(
   'ETERNYX_DOCKER_RELEASE_EVENT_V1|'||p_id::text||'|'||
   p_review_id::text||'|'||p_owner_id::text||'|'||p_actor_id::text||'|'||
   p_kind||'|'||
   pg_catalog.to_char(p_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')||
   '|'||pg_catalog.encode(pg_catalog.convert_to(p_note,'UTF8'),'hex')||
   '|'||p_previous,'UTF8')),'hex')
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_export_audit(p_owner_id uuid, p_review_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_review public.docker_release_reviews%ROWTYPE;
 v_assignment jsonb;
 v_events jsonb;
 v_count integer;
BEGIN
 IF p_owner_id IS NULL OR p_review_id IS NULL THEN
  RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261124,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_review FROM public.docker_release_reviews
  WHERE id=p_review_id AND owner_id=p_owner_id FOR SHARE;
 IF NOT FOUND THEN
  RETURN jsonb_build_object('ok',false,'reason','not_found');
 END IF;
 SELECT count(*) INTO v_count FROM public.docker_release_review_events
  WHERE review_id=p_review_id AND owner_id=p_owner_id;
 IF v_count<1 OR v_count>32 THEN
  RETURN jsonb_build_object('ok',false,'reason','history_unavailable');
 END IF;
 SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(e) ORDER BY e.id),'[]'::jsonb)
 INTO v_events FROM public.docker_release_review_events e
 WHERE e.review_id=p_review_id AND e.owner_id=p_owner_id;
 IF pg_catalog.jsonb_array_length(v_events)<>v_count THEN
  RETURN jsonb_build_object('ok',false,'reason','history_incomplete');
 END IF;
 SELECT pg_catalog.to_jsonb(a) INTO v_assignment
 FROM public.docker_release_reviewer_assignments a
 WHERE a.review_id=p_review_id AND a.owner_id=p_owner_id;
 RETURN jsonb_build_object(
  'ok',true,'schema','eternyx-docker-release-audit-export-v1',
  'review',pg_catalog.to_jsonb(v_review),'assignment',v_assignment,
  'events',v_events,'eventCount',v_count,
  'fullDatabaseWindow',true,'serverChainAuthenticated',false,
  'independentTailAnchorVerified',false,'productionDeploymentAuthorized',false,
  'dockerExecutionAuthorized',false,'independentSecurityApprovalRequired',true
 );
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_invite_reviewer(p_owner_id uuid, p_review_id uuid, p_reviewer_id uuid, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_review public.docker_release_reviews%ROWTYPE;
 v_assignment public.docker_release_reviewer_assignments%ROWTYPE;
 v_at timestamptz:=pg_catalog.statement_timestamp();
BEGIN
 IF p_owner_id IS NULL OR p_review_id IS NULL OR p_reviewer_id IS NULL OR
    p_owner_id=p_reviewer_id OR
    p_note IS NULL OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 12 AND 500 OR
    p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261124,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_review FROM public.docker_release_reviews
  WHERE id=p_review_id AND owner_id=p_owner_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 IF v_review.state<>'in_review' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_transition');
 END IF;
 SELECT * INTO v_assignment FROM public.docker_release_reviewer_assignments
  WHERE review_id=p_review_id FOR UPDATE;
 IF FOUND THEN
   IF v_assignment.reviewer_id=p_reviewer_id THEN
     RETURN jsonb_build_object('ok',true,'review_id',p_review_id,
      'state',v_assignment.state,'reused',true,'deployment_authorized',false);
   END IF;
   RETURN jsonb_build_object('ok',false,'reason','reviewer_already_assigned');
 END IF;
 INSERT INTO public.docker_release_reviewer_assignments(
  review_id,owner_id,reviewer_id,commit_sha,candidate_sha256,invited_at
 ) VALUES(p_review_id,p_owner_id,p_reviewer_id,
  v_review.commit_sha,v_review.candidate_sha256,v_at);
 INSERT INTO public.docker_release_review_events(
  review_id,owner_id,actor_id,event_kind,note,occurred_at
 ) VALUES(p_review_id,p_owner_id,p_owner_id,
  'reviewer_invited',pg_catalog.btrim(p_note),v_at);
 RETURN jsonb_build_object('ok',true,'review_id',p_review_id,'state','invited',
  'reused',false,'deployment_authorized',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_respond_reviewer(p_reviewer_id uuid, p_review_id uuid, p_candidate_sha256 text, p_decision text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_assignment public.docker_release_reviewer_assignments%ROWTYPE;
 v_review public.docker_release_reviews%ROWTYPE;
 v_at timestamptz:=pg_catalog.statement_timestamp();
 v_next text;
BEGIN
 IF p_reviewer_id IS NULL OR p_review_id IS NULL OR
    p_candidate_sha256 IS NULL OR p_candidate_sha256 !~ '^[a-f0-9]{64}$' OR
    p_decision IS NULL OR p_decision NOT IN ('accept','decline') OR
    p_note IS NULL OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 12 AND 500 OR
    p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 SELECT owner_id INTO v_assignment.owner_id
  FROM public.docker_release_reviewer_assignments
  WHERE review_id=p_review_id AND reviewer_id=p_reviewer_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261124,
   pg_catalog.hashtext(v_assignment.owner_id::text));
 SELECT * INTO v_assignment FROM public.docker_release_reviewer_assignments
  WHERE review_id=p_review_id AND reviewer_id=p_reviewer_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 SELECT * INTO v_review FROM public.docker_release_reviews
  WHERE id=p_review_id AND owner_id=v_assignment.owner_id FOR UPDATE;
 IF NOT FOUND OR v_review.state<>'in_review' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_transition');
 END IF;
 IF v_assignment.reviewer_id=v_assignment.owner_id OR
    v_assignment.candidate_sha256<>p_candidate_sha256 OR
    v_review.candidate_sha256<>p_candidate_sha256 THEN
   RETURN jsonb_build_object('ok',false,'reason','candidate_mismatch');
 END IF;
 v_next:=CASE WHEN p_decision='accept' THEN 'accepted' ELSE 'declined' END;
 IF v_assignment.state=v_next THEN
   RETURN jsonb_build_object('ok',true,'review_id',p_review_id,
    'state',v_next,'reused',true,'deployment_authorized',false);
 END IF;
 IF v_assignment.state<>'invited' THEN
   RETURN jsonb_build_object('ok',false,'reason','reviewer_finalized');
 END IF;
 UPDATE public.docker_release_reviewer_assignments SET state=v_next,
  reviewer_note=pg_catalog.btrim(p_note),responded_at=v_at WHERE review_id=p_review_id;
 INSERT INTO public.docker_release_review_events(
  review_id,owner_id,actor_id,event_kind,note,occurred_at
 ) VALUES(p_review_id,v_assignment.owner_id,p_reviewer_id,
  CASE WHEN v_next='accepted' THEN 'reviewer_accepted' ELSE 'reviewer_declined' END,
  pg_catalog.btrim(p_note),v_at);
 RETURN jsonb_build_object('ok',true,'review_id',p_review_id,'state',v_next,
  'reused',false,'deployment_authorized',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_release_submit_review(p_owner_id uuid, p_request_key uuid, p_commit_sha text, p_candidate_sha256 text, p_source_snapshot_sha256 text, p_manifest_sha256 text, p_staging_ref text, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_existing public.docker_release_reviews%ROWTYPE;
 v_now timestamptz:=pg_catalog.statement_timestamp();
 v_id uuid;
BEGIN
 IF p_owner_id IS NULL OR p_request_key IS NULL OR
    p_commit_sha IS NULL OR p_commit_sha !~ '^[a-f0-9]{40}$' OR
    p_candidate_sha256 IS NULL OR p_candidate_sha256 !~ '^[a-f0-9]{64}$' OR
    p_source_snapshot_sha256 IS NULL OR p_source_snapshot_sha256 !~ '^[a-f0-9]{64}$' OR
    p_manifest_sha256 IS NULL OR p_manifest_sha256 !~ '^[a-f0-9]{64}$' OR
    p_staging_ref IS NULL OR p_staging_ref !~ '^[a-z0-9]{20}$' OR
    p_note IS NULL OR char_length(pg_catalog.btrim(p_note)) NOT BETWEEN 12 AND 500 OR
    p_note ~ '[[:cntrl:]]' THEN
   RETURN jsonb_build_object('ok',false,'reason','invalid_request');
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261124,pg_catalog.hashtext(p_owner_id::text));
 SELECT * INTO v_existing FROM public.docker_release_reviews
   WHERE owner_id=p_owner_id AND request_key=p_request_key FOR UPDATE;
 IF FOUND THEN
   IF v_existing.commit_sha=p_commit_sha AND
      v_existing.candidate_sha256=p_candidate_sha256 AND
      v_existing.source_snapshot_sha256=p_source_snapshot_sha256 AND
      v_existing.manifest_sha256=p_manifest_sha256 AND
      v_existing.staging_ref=p_staging_ref THEN
     RETURN jsonb_build_object('ok',true,'review_id',v_existing.id,
       'state',v_existing.state,'reused',true,'deployment_authorized',false);
   END IF;
   RETURN jsonb_build_object('ok',false,'reason','idempotency_conflict');
 END IF;
 IF (SELECT count(*) FROM public.docker_release_reviews WHERE owner_id=p_owner_id)>=100 THEN
   RETURN jsonb_build_object('ok',false,'reason','case_limit');
 END IF;
 IF (SELECT count(*) FROM public.docker_release_reviews
     WHERE owner_id=p_owner_id AND created_at>=v_now-interval '24 hours')>=20 THEN
   RETURN jsonb_build_object('ok',false,'reason','daily_limit');
 END IF;
 INSERT INTO public.docker_release_reviews(
   owner_id,request_key,commit_sha,candidate_sha256,
   source_snapshot_sha256,manifest_sha256,staging_ref,created_at,updated_at
 ) VALUES (
   p_owner_id,p_request_key,p_commit_sha,p_candidate_sha256,
   p_source_snapshot_sha256,p_manifest_sha256,p_staging_ref,v_now,v_now
 ) RETURNING id INTO v_id;
 INSERT INTO public.docker_release_review_events(
   review_id,owner_id,event_kind,note,occurred_at
 ) VALUES(v_id,p_owner_id,'submitted',pg_catalog.btrim(p_note),v_now);
 RETURN jsonb_build_object('ok',true,'review_id',v_id,'state','submitted',
   'reused',false,'deployment_authorized',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.docker_set_control_policy(p_owner_id uuid, p_enabled boolean, p_daily_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_now timestamptz:=pg_catalog.statement_timestamp();
BEGIN
  IF p_owner_id IS NULL OR p_enabled IS NULL OR p_daily_limit NOT BETWEEN 1 AND 10
     OR p_daily_limit IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid_request');
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(20261123,pg_catalog.hashtext(p_owner_id::text));
  IF p_enabled IS TRUE AND EXISTS (
    SELECT 1 FROM public.docker_control_policies
      WHERE owner_id=p_owner_id AND incident_hold=true
  ) THEN
    RETURN jsonb_build_object('ok',false,'reason','incident_hold');
  END IF;
  INSERT INTO public.docker_control_policies(owner_id,enabled,daily_limit,updated_at)
    VALUES(p_owner_id,p_enabled,p_daily_limit,v_now)
  ON CONFLICT(owner_id) DO UPDATE
    SET enabled=EXCLUDED.enabled,daily_limit=EXCLUDED.daily_limit,updated_at=v_now;
  IF p_enabled IS FALSE THEN
    WITH cancelled AS (
      UPDATE public.docker_control_requests
      SET state='cancelled',resolved_at=v_now
      WHERE owner_id=p_owner_id AND state IN ('pending','approved')
      RETURNING id
    ) INSERT INTO public.docker_control_events(owner_id,request_id,event_kind)
      SELECT p_owner_id,id,'cancelled' FROM cancelled;
  END IF;
  RETURN jsonb_build_object('ok',true,'enabled',p_enabled,'daily_limit',p_daily_limit,'incident_hold',
    COALESCE((SELECT incident_hold FROM public.docker_control_policies WHERE owner_id=p_owner_id),false));
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_admin_enroll_student(p_test_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_test_id IS NULL
    OR NOT EXISTS (SELECT 1 FROM auth.users AS u WHERE u.id = p_user_id)
    OR NOT EXISTS (
      SELECT 1 FROM public.tests AS t
      JOIN public.education_publication_requests AS r ON r.test_id = t.id
      WHERE t.id = p_test_id AND t.is_published IS TRUE AND t.is_active IS TRUE
        AND r.status = 'approved'
        AND NULLIF(pg_catalog.btrim(t.access_password_hash), '') IS NULL
    ) THEN
    RAISE EXCEPTION 'Published approved test and existing student required'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.education_test_enrollments
    (test_id, user_id, enrolled_by)
  VALUES (p_test_id, p_user_id, (SELECT auth.uid()))
  ON CONFLICT (test_id, user_id) DO NOTHING;
  RETURN pg_catalog.jsonb_build_object(
    'test_id', p_test_id, 'user_id', p_user_id, 'status', 'enrolled'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_admin_publication_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_records jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'test_id', q.test_id, 'title', q.title, 'status', q.status,
    'requested_at', q.requested_at, 'teacher_id', q.teacher_id
  )), '[]'::jsonb) INTO v_records
  FROM (
    SELECT r.test_id, t.title, r.status, r.requested_at, r.teacher_id
    FROM public.education_publication_requests AS r
    JOIN public.tests AS t ON t.id = r.test_id
    WHERE r.status = 'pending'
    ORDER BY r.requested_at ASC LIMIT 100
  ) AS q;
  RETURN v_records;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_admin_review_publication(p_test_id uuid, p_approve boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_request public.education_publication_requests%ROWTYPE;
  v_test public.tests%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE = '42501';
  END IF;
  IF p_test_id IS NULL OR p_approve IS NULL THEN
    RAISE EXCEPTION 'Invalid review request' USING ERRCODE = '22023';
  END IF;
  SELECT t.* INTO v_test FROM public.tests AS t
  WHERE t.id = p_test_id FOR UPDATE OF t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Test unavailable' USING ERRCODE = '22023'; END IF;
  SELECT r.* INTO v_request FROM public.education_publication_requests AS r
  WHERE r.test_id = p_test_id AND r.status = 'pending' FOR UPDATE OF r;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending publication request' USING ERRCODE = '22023';
  END IF;
  IF p_approve THEN
    IF NOT public.education_publication_ready(p_test_id)
       OR NOT EXISTS (
         SELECT 1 FROM public.education_instructor_grants AS g
         WHERE g.teacher_id = v_request.teacher_id
       )
       OR v_test.teacher_id IS DISTINCT FROM v_request.teacher_id THEN
      RAISE EXCEPTION 'Draft is not eligible for approval' USING ERRCODE = '22023';
    END IF;
    UPDATE public.tests AS t
    SET is_active = true, is_published = true
    WHERE t.id = p_test_id;
  END IF;
  UPDATE public.education_publication_requests AS r
  SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
      reviewed_at = clock_timestamp(), reviewed_by = (SELECT auth.uid())
  WHERE r.test_id = p_test_id;
  RETURN pg_catalog.jsonb_build_object(
    'test_id', p_test_id,
    'status', CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_admin_revoke_enrollment(p_test_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_rows integer;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admin authorization required' USING ERRCODE = '42501';
  END IF;
  IF p_test_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Enrollment IDs required' USING ERRCODE = '22023';
  END IF;
  -- Serialize with the student's start_cbt_attempt SHARE lock.
  PERFORM 1 FROM public.education_test_enrollments AS e
  WHERE e.test_id = p_test_id AND e.user_id = p_user_id
  FOR UPDATE OF e;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (
    SELECT 1 FROM public.user_attempts AS a
    WHERE a.test_id = p_test_id AND a.user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Enrollment cannot be changed after starting an attempt'
      USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.education_test_enrollments AS e
  WHERE e.test_id = p_test_id AND e.user_id = p_user_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_admin_worker_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE report jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 WITH eligible AS (
 SELECT a.id,a.status,a.start_time,a.end_time,t.duration_minutes,t.id AS test_id,t.teacher_id
 FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests p ON p.test_id=t.id AND p.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE t.is_active IS TRUE AND t.is_published IS TRUE
 AND a.score IS NULL AND a.max_score IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 ), submitted AS (
 SELECT a.id,coalesce(r.quarantined,false) AS quarantined,r.retry_after,
 EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=a.test_id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=a.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points)) AS pending
 FROM eligible a LEFT JOIN public.education_worker_grade_retry r ON r.attempt_id=a.id
 WHERE a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 ), totals AS (
 SELECT count(*) FILTER(WHERE NOT quarantined AND NOT pending AND (retry_after IS NULL OR retry_after<=statement_timestamp())) AS ready,
 count(*) FILTER(WHERE NOT quarantined AND pending) AS pending_review,
 count(*) FILTER(WHERE NOT quarantined AND NOT pending AND retry_after>statement_timestamp()) AS cooling,
 count(*) FILTER(WHERE quarantined) AS quarantined
 FROM submitted
 )
 SELECT jsonb_build_object(
 'schema',1,
 'expired_due',(SELECT count(*) FROM eligible WHERE status='in_progress' AND start_time IS NOT NULL AND end_time IS NULL AND duration_minutes BETWEEN 1 AND 1440 AND start_time+duration_minutes*interval '1 minute'<=statement_timestamp()),
 'ready',ready,'pending_review',pending_review,'cooling',cooling,'quarantined',quarantined,
 'quarantined_total',(SELECT count(*) FROM public.education_worker_grade_retry WHERE quarantined),
 'requeue_receipts',(SELECT count(*) FROM public.education_worker_requeue_receipts),
 'empty_execution_gate',ready=0 AND NOT EXISTS(SELECT 1 FROM eligible WHERE status='in_progress' AND start_time IS NOT NULL AND end_time IS NULL AND duration_minutes BETWEEN 1 AND 1440 AND start_time+duration_minutes*interval '1 minute'<=statement_timestamp())
 ) INTO report FROM totals;
 RETURN report;
END $function$;

CREATE OR REPLACE FUNCTION public.education_admin_worker_quarantine(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid queue limit' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('attempt_id',x.attempt_id,'quarantined_at',x.updated_at,'requeue_available',x.available) ORDER BY x.available DESC,x.updated_at,x.attempt_id),'[]'::jsonb) INTO result
 FROM (SELECT r.attempt_id,r.updated_at,NOT EXISTS(SELECT 1 FROM public.education_worker_requeue_receipts h WHERE h.attempt_id=r.attempt_id) AS available
 FROM public.education_worker_grade_retry r
 WHERE r.quarantined ORDER BY available DESC,r.updated_at,r.attempt_id LIMIT p_limit) x;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.education_admin_worker_requeue(p_attempt uuid, p_quarantined_at timestamp with time zone, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor uuid:=auth.uid(); a public.user_attempts%ROWTYPE; r public.education_worker_grade_retry%ROWTYPE;
BEGIN
 IF actor IS NULL OR public.is_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF p_attempt IS NULL OR p_quarantined_at IS NULL OR p_reason IS NULL OR p_reason NOT IN ('source_reconciled','transient_failure_reviewed') THEN RAISE EXCEPTION 'Exact quarantine review required' USING ERRCODE='22023'; END IF;
 -- Match the finalizer/worker lock order, and fail fast during active processing.
 SELECT * INTO a FROM public.user_attempts WHERE id=p_attempt FOR UPDATE NOWAIT;
 IF NOT FOUND OR a.status NOT IN ('submitted','auto_submitted') OR a.end_time IS NULL OR a.score IS NOT NULL OR a.max_score IS NOT NULL
 OR EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=p_attempt)
 OR NOT EXISTS(SELECT 1 FROM public.tests t JOIN public.education_publication_requests p ON p.test_id=t.id AND p.status='approved' JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id WHERE t.id=a.test_id AND t.is_active IS TRUE AND t.is_published IS TRUE)
 THEN RAISE EXCEPTION 'Attempt not eligible for recovery' USING ERRCODE='22023'; END IF;
 SELECT * INTO r FROM public.education_worker_grade_retry WHERE attempt_id=p_attempt FOR UPDATE;
 IF NOT FOUND OR r.quarantined IS DISTINCT FROM true OR r.failure_count<>5 OR r.updated_at IS DISTINCT FROM p_quarantined_at
 OR EXISTS(SELECT 1 FROM public.education_worker_requeue_receipts h WHERE h.attempt_id=p_attempt)
 THEN RAISE EXCEPTION 'Quarantine changed or recovery already used' USING ERRCODE='PT409'; END IF;
 INSERT INTO public.education_worker_requeue_receipts(attempt_id,operator_id,quarantined_at,reason) VALUES(p_attempt,actor,p_quarantined_at,p_reason);
 UPDATE public.education_worker_grade_retry SET failure_count=4,quarantined=false,retry_after=clock_timestamp(),updated_at=clock_timestamp() WHERE attempt_id=p_attempt;
 RETURN jsonb_build_object('status','requeued','attempt_id',p_attempt,'remaining_failure_budget',1);
END $function$;

CREATE OR REPLACE FUNCTION public.education_block_final_grade_bulk_erasure()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (SELECT 1 FROM public.education_final_grades) THEN
    RAISE EXCEPTION 'Final-grade retention review required before bulk erasure'
      USING ERRCODE = '22023';
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_block_final_grade_ledger_rewrite()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Official final-grade ledger is append-only'
    USING ERRCODE = '22023';
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_block_finalized_answer_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_attempt_id uuid;
BEGIN
  v_attempt_id := CASE WHEN TG_OP = 'DELETE'
    THEN OLD.attempt_id ELSE NEW.attempt_id END;
  -- Always lock the parent before deciding. If a grader currently holds the
  -- parent lock, this reader waits until the ledger is committed.
  PERFORM 1 FROM public.user_attempts AS a
    WHERE a.id = v_attempt_id FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Education answer must reference an existing attempt'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.education_final_grades AS f
             WHERE f.attempt_id = v_attempt_id) THEN
    RAISE EXCEPTION 'Finalized Education answer cannot be modified'
      USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' AND
      (NEW.attempt_id IS DISTINCT FROM OLD.attempt_id
       OR NEW.id IS DISTINCT FROM OLD.id) THEN
    RAISE EXCEPTION 'Education answer ownership cannot be reassigned'
      USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_block_finalized_attempt_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_attempt_id uuid;
BEGIN
  v_attempt_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  IF EXISTS (SELECT 1 FROM public.education_final_grades AS f
             WHERE f.attempt_id = v_attempt_id) THEN
    RAISE EXCEPTION 'Finalized Education attempt cannot be modified'
      USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Education attempt identity cannot be reassigned'
      USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_finalize_cbt_grade(p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_attempt public.user_attempts%ROWTYPE;
  v_test public.tests%ROWTYPE;
  v_existing public.education_final_grades%ROWTYPE;
  v_question record;
  v_answer public.user_answers%ROWTYPE;
  v_option_correct boolean;
  v_has_option boolean;
  v_review_points integer;
  v_has_review boolean;
  v_points integer;
  v_correct boolean;
  v_question_count integer := 0;
  v_max_score integer := 0;
  v_score integer := 0;
  v_missing_review integer := 0;
  v_updates jsonb := '[]'::jsonb;
  v_update jsonb;
  v_updated integer;
BEGIN
  IF p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Attempt ID required' USING ERRCODE = '22023';
  END IF;
  SELECT a.* INTO v_attempt FROM public.user_attempts AS a
  WHERE a.id = p_attempt_id FOR UPDATE OF a;
  IF NOT FOUND OR v_attempt.status NOT IN ('submitted','auto_submitted')
     OR v_attempt.end_time IS NULL THEN
    RAISE EXCEPTION 'Only completed submitted attempts can be graded'
      USING ERRCODE = '22023';
  END IF;

  SELECT f.* INTO v_existing FROM public.education_final_grades AS f
  WHERE f.attempt_id = p_attempt_id;
  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'status','already_finalized','attempt_id',p_attempt_id,
      'score',v_existing.score,'max_score',v_existing.max_score,
      'pending_manual_review',0
    );
  END IF;

  -- Fail closed if an older non-atomic grading service wrote partial grades.
  -- The trusted staging rollout must reconcile these attempts first; do not
  -- silently overwrite them or claim this script migrated historical grades.
  IF v_attempt.score IS NOT NULL OR v_attempt.max_score IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy grading record must be reconciled'
      USING ERRCODE = '22023';
  END IF;
  SELECT t.* INTO v_test FROM public.tests AS t
  JOIN public.education_publication_requests AS r
    ON r.test_id = t.id AND r.status = 'approved'
  WHERE t.id = v_attempt.test_id AND t.is_published IS TRUE
    AND t.is_active IS TRUE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.education_test_enrollments AS e
    WHERE e.test_id = v_attempt.test_id AND e.user_id = v_attempt.user_id
  ) THEN
    RAISE EXCEPTION 'Reviewed enrolled published test required'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_answers AS a
    LEFT JOIN public.questions AS q ON q.id = a.question_id
    WHERE a.attempt_id = p_attempt_id
      AND (q.id IS NULL OR q.test_id IS DISTINCT FROM v_attempt.test_id)
  ) THEN
    RAISE EXCEPTION 'Cross-test answer detected' USING ERRCODE = '22023';
  END IF;

  FOR v_question IN
    SELECT q.id, q.question_type, q.points
    FROM public.questions AS q WHERE q.test_id = v_attempt.test_id
    ORDER BY q.order_index, q.id
  LOOP
    v_question_count := v_question_count + 1;
    IF v_question_count > 100
       OR v_question.points IS NULL
       OR v_question.points NOT BETWEEN 1 AND 1000
       OR v_question.question_type NOT IN ('multiple_choice','true_false','short_answer') THEN
      RAISE EXCEPTION 'Invalid assessment question' USING ERRCODE = '22023';
    END IF;
    v_max_score := v_max_score + v_question.points;
    v_correct := NULL;
    v_points := 0;
    SELECT a.* INTO v_answer FROM public.user_answers AS a
    WHERE a.attempt_id = p_attempt_id AND a.question_id = v_question.id;
    IF NOT FOUND THEN CONTINUE; END IF;

    IF v_question.question_type = 'short_answer' THEN
      IF v_answer.selected_option_id IS NOT NULL THEN
        RAISE EXCEPTION 'Written response has an objective option'
          USING ERRCODE = '22023';
      END IF;
      IF pg_catalog.char_length(pg_catalog.btrim(
        COALESCE(v_answer.short_answer_text,''))) > 0 THEN
        SELECT r.points_awarded INTO v_review_points
        FROM public.education_written_reviews AS r
        JOIN public.education_instructor_grants AS g
          ON g.user_id = r.reviewer_user_id
         AND g.teacher_id = v_test.teacher_id
        JOIN public.teachers AS t
          ON t.id = g.teacher_id AND t.user_id = g.user_id
        WHERE r.answer_id = v_answer.id;
        v_has_review := FOUND;
        IF NOT v_has_review THEN
          v_missing_review := v_missing_review + 1;
          CONTINUE;
        END IF;
        IF v_review_points IS NULL
           OR v_review_points NOT BETWEEN 0 AND v_question.points THEN
          RAISE EXCEPTION 'Invalid reviewed written-answer points'
            USING ERRCODE = '22023';
        END IF;
        v_points := v_review_points;
      END IF;
    ELSE
      IF COALESCE(pg_catalog.btrim(v_answer.short_answer_text),'') <> '' THEN
        RAISE EXCEPTION 'Objective answer contains written response'
          USING ERRCODE = '22023';
      END IF;
      IF v_answer.selected_option_id IS NOT NULL THEN
        SELECT o.is_correct INTO v_option_correct FROM public.options AS o
        WHERE o.id = v_answer.selected_option_id AND o.question_id = v_question.id;
        v_has_option := FOUND;
        IF NOT v_has_option OR v_option_correct IS NULL THEN
          RAISE EXCEPTION 'Objective answer option invalid'
            USING ERRCODE = '22023';
        END IF;
        v_correct := v_option_correct;
        IF v_correct THEN v_points := v_question.points; END IF;
      END IF;
    END IF;
    v_score := v_score + v_points;
    v_updates := v_updates || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('answer_id',v_answer.id,
        'is_correct',v_correct,'points_awarded',v_points)
    );
  END LOOP;
  IF v_question_count < 1 THEN
    RAISE EXCEPTION 'Assessment has no questions' USING ERRCODE = '22023';
  END IF;
  IF v_missing_review > 0 THEN
    -- No table/score mutations, even to objective answers.
    RETURN pg_catalog.jsonb_build_object(
      'status','pending_review','attempt_id',p_attempt_id,
      'score',NULL,'max_score',NULL,
      'pending_manual_review',v_missing_review
    );
  END IF;
  IF v_score > v_max_score THEN
    RAISE EXCEPTION 'Score exceeds maximum' USING ERRCODE = '22023';
  END IF;
  FOR v_update IN SELECT value FROM pg_catalog.jsonb_array_elements(v_updates) LOOP
    UPDATE public.user_answers AS a
    SET is_correct = (v_update->>'is_correct')::boolean,
        points_awarded = (v_update->>'points_awarded')::integer
    WHERE a.id = (v_update->>'answer_id')::uuid AND a.attempt_id = p_attempt_id;
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    IF v_updated <> 1 THEN
      RAISE EXCEPTION 'Answer changed during grading' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  UPDATE public.user_attempts AS a
  SET score = v_score, max_score = v_max_score
  WHERE a.id = p_attempt_id;
  INSERT INTO public.education_final_grades (attempt_id,score,max_score)
  VALUES (p_attempt_id,v_score,v_max_score);
  RETURN pg_catalog.jsonb_build_object(
    'status','finalized','attempt_id',p_attempt_id,
    'score',v_score,'max_score',v_max_score,
    'pending_manual_review',0
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_instructor_access()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign-in required' USING ERRCODE = '42501';
  END IF;
  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  RETURN pg_catalog.jsonb_build_object('approved', v_teacher_id IS NOT NULL);
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_instructor_create_draft(p_bank jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
  v_test_id uuid;
  v_question_id uuid;
  v_questions jsonb;
  v_question jsonb;
  v_options jsonb;
  v_option jsonb;
  v_title text;
  v_description text;
  v_text text;
  v_type text;
  v_duration integer;
  v_points integer;
  v_index integer := 0;
  v_choice_index integer;
  v_correct_count integer;
  v_choice_text text;
  v_ids text[] := ARRAY[]::text[];
  v_choice_ids text[];
  v_q_id text;
  v_option_id text;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign-in required' USING ERRCODE = '42501';
  END IF;
  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'Verified instructor access required' USING ERRCODE = '42501';
  END IF;

  IF p_bank IS NULL OR pg_catalog.jsonb_typeof(p_bank) <> 'object'
     OR pg_catalog.octet_length(p_bank::text) > 256000
     OR p_bank->>'version' IS DISTINCT FROM '1'
     OR COALESCE(pg_catalog.jsonb_typeof(p_bank->'questions'), '') <> 'array' THEN
    RAISE EXCEPTION 'Unsupported question-bank format' USING ERRCODE = '22023';
  END IF;
  v_title := pg_catalog.btrim(p_bank->>'title');
  v_description := COALESCE(p_bank->>'description', '');
  IF v_title IS NULL OR pg_catalog.char_length(v_title) NOT BETWEEN 3 AND 160
     OR pg_catalog.char_length(v_description) > 1500
     OR COALESCE(p_bank->>'duration_minutes', '') !~ '^[0-9]{1,4}$' THEN
    RAISE EXCEPTION 'Invalid question-bank metadata' USING ERRCODE = '22023';
  END IF;
  v_duration := (p_bank->>'duration_minutes')::integer;
  IF v_duration NOT BETWEEN 1 AND 1440 THEN
    RAISE EXCEPTION 'Invalid question-bank duration' USING ERRCODE = '22023';
  END IF;
  v_questions := p_bank->'questions';
  IF pg_catalog.jsonb_array_length(v_questions) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Question count must be between 1 and 100' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.tests
    (title, description, duration_minutes, teacher_id, is_active, is_published)
  VALUES (v_title, v_description, v_duration, v_teacher_id, false, false)
  RETURNING id INTO v_test_id;

  FOR v_question IN SELECT value FROM pg_catalog.jsonb_array_elements(v_questions) LOOP
    v_index := v_index + 1;
    v_q_id := v_question->>'id';
    v_type := v_question->>'type';
    v_text := pg_catalog.btrim(v_question->>'text');
    IF pg_catalog.jsonb_typeof(v_question) <> 'object'
       OR v_q_id IS NULL OR v_q_id !~ '^[A-Za-z0-9_-]{1,64}$'
       OR v_q_id = ANY(v_ids)
       OR COALESCE(v_type, '') NOT IN ('multiple_choice','true_false','short_answer')
       OR v_text IS NULL OR pg_catalog.char_length(v_text) NOT BETWEEN 3 AND 2000
       OR COALESCE(v_question->>'points', '') !~ '^[0-9]{1,4}$'
       OR COALESCE(pg_catalog.jsonb_typeof(v_question->'options'), '') <> 'array' THEN
      RAISE EXCEPTION 'Invalid question %', v_index USING ERRCODE = '22023';
    END IF;
    v_ids := pg_catalog.array_append(v_ids, v_q_id);
    v_points := (v_question->>'points')::integer;
    IF v_points NOT BETWEEN 1 AND 1000 THEN
      RAISE EXCEPTION 'Invalid question points' USING ERRCODE = '22023';
    END IF;
    v_options := v_question->'options';
    IF (v_type = 'short_answer' AND pg_catalog.jsonb_array_length(v_options) <> 0)
      OR (v_type = 'true_false' AND pg_catalog.jsonb_array_length(v_options) <> 2)
      OR (v_type = 'multiple_choice' AND pg_catalog.jsonb_array_length(v_options) NOT BETWEEN 2 AND 8) THEN
      RAISE EXCEPTION 'Invalid choices for question %', v_index USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.questions (test_id, question_text, question_type, points, order_index)
    VALUES (v_test_id, v_text, v_type, v_points, v_index)
    RETURNING id INTO v_question_id;

    v_choice_ids := ARRAY[]::text[];
    v_correct_count := 0;
    v_choice_index := 0;
    FOR v_option IN SELECT value FROM pg_catalog.jsonb_array_elements(v_options) LOOP
      v_choice_index := v_choice_index + 1;
      v_option_id := v_option->>'id';
      v_choice_text := pg_catalog.btrim(v_option->>'text');
      IF pg_catalog.jsonb_typeof(v_option) <> 'object'
         OR v_option_id IS NULL OR v_option_id !~ '^[A-Za-z0-9_-]{1,64}$'
         OR v_option_id = ANY(v_choice_ids)
         OR v_choice_text IS NULL
         OR pg_catalog.char_length(v_choice_text) NOT BETWEEN 1 AND 500
         OR pg_catalog.jsonb_typeof(v_option->'correct') <> 'boolean' THEN
        RAISE EXCEPTION 'Invalid choice for question %', v_index USING ERRCODE = '22023';
      END IF;
      IF v_type = 'true_false' AND (
         (v_choice_index = 1 AND pg_catalog.lower(v_choice_text) <> 'true') OR
         (v_choice_index = 2 AND pg_catalog.lower(v_choice_text) <> 'false')
      ) THEN
        RAISE EXCEPTION 'True/False choice order is invalid' USING ERRCODE = '22023';
      END IF;
      v_choice_ids := pg_catalog.array_append(v_choice_ids, v_option_id);
      IF v_option->>'correct' = 'true' THEN
        v_correct_count := v_correct_count + 1;
      END IF;
      INSERT INTO public.options (question_id, option_text, is_correct)
      VALUES (v_question_id, v_choice_text, (v_option->>'correct')::boolean);
    END LOOP;
    IF v_type <> 'short_answer' AND v_correct_count <> 1 THEN
      RAISE EXCEPTION 'Exactly one correct choice is required for question %', v_index
      USING ERRCODE = '22023';
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_test_id, 'status', 'private_draft', 'question_count', v_index
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_instructor_list_drafts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
  v_result jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign-in required' USING ERRCODE = '42501';
  END IF;
  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'Verified instructor access required' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id', d.id, 'title', d.title, 'duration_minutes', d.duration_minutes,
      'created_at', d.created_at, 'status', 'private_draft'
    )), '[]'::jsonb)
  INTO v_result FROM (
    SELECT id, title, duration_minutes, created_at FROM public.tests
    WHERE teacher_id = v_teacher_id AND is_published IS FALSE AND is_active IS FALSE
    ORDER BY created_at DESC LIMIT 50
  ) AS d;
  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_instructor_load_draft(p_test_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
  v_test public.tests%ROWTYPE;
  v_question record;
  v_option record;
  v_options jsonb;
  v_questions jsonb := '[]'::jsonb;
  v_bank jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_test_id IS NULL THEN
    RAISE EXCEPTION 'Sign-in and draft ID required' USING ERRCODE = '42501';
  END IF;

  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'Verified instructor access required' USING ERRCODE = '42501';
  END IF;

  SELECT test.* INTO v_test
  FROM public.tests AS test
  WHERE test.id = p_test_id AND test.teacher_id = v_teacher_id
    AND test.is_active IS FALSE AND test.is_published IS FALSE
    AND NOT EXISTS (
      SELECT 1 FROM public.user_attempts AS a WHERE a.test_id = test.id
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Private draft not accessible' USING ERRCODE = '42501';
  END IF;

  FOR v_question IN
    SELECT q.id, q.question_text, q.question_type, q.points
    FROM public.questions AS q
    WHERE q.test_id = p_test_id
    ORDER BY q.order_index ASC, q.id ASC
  LOOP
    v_options := '[]'::jsonb;
    FOR v_option IN
      SELECT o.id, o.option_text, o.is_correct
      FROM public.options AS o
      WHERE o.question_id = v_question.id
      -- True/False must preserve fixed option order for the local editor.
      -- Legacy MCQ options have no order_index, so stable UUID ordering is used.
      ORDER BY
        CASE
          WHEN v_question.question_type = 'true_false'
            AND pg_catalog.lower(o.option_text) = 'true' THEN 0
          WHEN v_question.question_type = 'true_false'
            AND pg_catalog.lower(o.option_text) = 'false' THEN 1
          ELSE 2
        END, o.id ASC
    LOOP
      v_options := v_options || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'id', v_option.id::text,
          'text', v_option.option_text,
          'correct', v_option.is_correct
        )
      );
    END LOOP;

    v_questions := v_questions || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'id', v_question.id::text,
        'text', v_question.question_text,
        'type', v_question.question_type,
        'points', v_question.points,
        'options', v_options
      )
    );
  END LOOP;

  IF pg_catalog.jsonb_array_length(v_questions) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Private draft contains an invalid question count' USING ERRCODE = '22023';
  END IF;
  v_bank := pg_catalog.jsonb_build_object(
    'version', 1,
    'title', v_test.title,
    'description', COALESCE(v_test.description, ''),
    'duration_minutes', v_test.duration_minutes,
    'questions', v_questions
  );
  IF pg_catalog.octet_length(v_bank::text) > 256000 THEN
    RAISE EXCEPTION 'Private draft is too large for the authoring editor' USING ERRCODE = '22023';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_test.id,
    'status', 'private_draft',
    'bank', v_bank
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_instructor_review_written_answer(p_answer_id uuid, p_points integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
  v_attempt public.user_attempts%ROWTYPE;
  v_answer public.user_answers%ROWTYPE;
  v_possible integer;
  v_test uuid;
  v_record public.education_written_reviews%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign-in required' USING ERRCODE = '42501';
  END IF;
  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'Verified instructor access required' USING ERRCODE = '42501';
  END IF;
  IF p_answer_id IS NULL OR p_points IS NULL OR p_points < 0 OR p_points > 1000 THEN
    RAISE EXCEPTION 'A valid answer and points are required' USING ERRCODE = '22023';
  END IF;
  -- Obtain and lock the parent attempt before considering its answers.
  -- Do not grade an in-progress or foreign exam even with a guessed UUID.
  SELECT ua.* INTO v_attempt FROM public.user_attempts AS ua
  JOIN public.user_answers AS a ON a.attempt_id = ua.id
  JOIN public.tests AS t
    ON t.id = ua.test_id AND t.teacher_id = v_teacher_id
  JOIN public.education_publication_requests AS p
    ON p.test_id = t.id AND p.status = 'approved'
  WHERE a.id = p_answer_id
    AND t.is_published IS TRUE
    AND ua.status IN ('submitted','auto_submitted')
  FOR UPDATE OF ua;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Completed answer unavailable' USING ERRCODE = '42501';
  END IF;
  SELECT a.* INTO v_answer
  FROM public.user_answers AS a
  WHERE a.id = p_answer_id AND a.attempt_id = v_attempt.id
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Answer unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT q.points, t.id INTO v_possible, v_test
  FROM public.questions AS q
  JOIN public.tests AS t ON t.id = q.test_id AND t.id = v_attempt.test_id
  JOIN public.education_publication_requests AS p
    ON p.test_id = t.id AND p.status = 'approved'
  WHERE q.id = v_answer.question_id AND q.question_type = 'short_answer'
    AND t.teacher_id = v_teacher_id AND t.is_published IS TRUE;
  IF v_possible IS NULL
     OR v_possible NOT BETWEEN 1 AND 1000
     OR p_points > v_possible
     OR pg_catalog.char_length(pg_catalog.btrim(COALESCE(v_answer.short_answer_text,''))) = 0 THEN
    RAISE EXCEPTION 'Owned completed written answer and valid points required'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.education_written_reviews AS mr
    (answer_id, points_awarded, reviewer_user_id, reviewed_at)
  VALUES (p_answer_id, p_points, (SELECT auth.uid()), clock_timestamp())
  ON CONFLICT (answer_id) DO UPDATE SET
    points_awarded = EXCLUDED.points_awarded,
    reviewer_user_id = EXCLUDED.reviewer_user_id,
    reviewed_at = EXCLUDED.reviewed_at
    WHERE mr.points_awarded IS DISTINCT FROM EXCLUDED.points_awarded
       OR mr.reviewer_user_id IS DISTINCT FROM EXCLUDED.reviewer_user_id
  RETURNING * INTO v_record;
  IF NOT FOUND THEN
    SELECT mr.* INTO v_record FROM public.education_written_reviews AS mr
    WHERE mr.answer_id = p_answer_id;
  END IF;
  -- Review evidence is stored separately. A staged trusted aggregation/worker
  -- integration MUST precede showing an official score; never set user grade
  -- fields via browser or use a provisional manual mark as final result.
  RETURN pg_catalog.jsonb_build_object(
    'answer_id', p_answer_id, 'test_id', v_test,
    'points_awarded', v_record.points_awarded,
    'status', 'review_recorded', 'official_score_updated', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_instructor_written_review_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
  v_rows jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign-in required' USING ERRCODE = '42501';
  END IF;
  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t
    ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'Verified instructor access required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'answer_id', r.answer_id,
    'attempt_id', r.attempt_id,
    'test_id', r.test_id,
    'test_title', r.test_title,
    'question_text', r.question_text,
    'response_text', r.response_text,
    'points_possible', r.points_possible,
    'reviewed_points', r.reviewed_points,
    'reviewed_at', r.reviewed_at
  )), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT a.id AS answer_id, ua.id AS attempt_id, t.id AS test_id,
      t.title AS test_title, q.question_text, a.short_answer_text AS response_text,
      q.points AS points_possible, mr.points_awarded AS reviewed_points,
      mr.reviewed_at
    FROM public.user_answers AS a
    JOIN public.user_attempts AS ua ON ua.id = a.attempt_id
    JOIN public.questions AS q ON q.id = a.question_id AND q.test_id = ua.test_id
    JOIN public.tests AS t ON t.id = ua.test_id
    JOIN public.education_publication_requests AS p
      ON p.test_id = t.id AND p.status = 'approved'
    LEFT JOIN public.education_written_reviews AS mr ON mr.answer_id = a.id
    WHERE t.teacher_id = v_teacher_id AND t.is_published IS TRUE
      AND ua.status IN ('submitted','auto_submitted')
      AND q.question_type = 'short_answer'
      AND pg_catalog.char_length(pg_catalog.btrim(COALESCE(a.short_answer_text,''))) > 0
    ORDER BY (mr.answer_id IS NOT NULL) ASC, ua.end_time ASC, a.id ASC
    LIMIT 100
  ) AS r;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_lms_admin_enrollment(p_course uuid, p_student uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF p_student IS NULL OR NOT EXISTS(SELECT 1 FROM public.education_lms_courses WHERE id=p_course AND state='published') THEN RAISE EXCEPTION 'Published course and learner ID required' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('course_id',p_course,'student_id',p_student,'state',CASE WHEN e.active THEN 'active' ELSE 'revoked' END,'completed_count',(SELECT count(*) FROM public.education_lms_progress p WHERE p.course_id=p_course AND p.user_id=p_student))
 INTO result FROM public.education_lms_enrollments e WHERE e.course_id=p_course AND e.user_id=p_student;
 RETURN COALESCE(result,jsonb_build_object('course_id',p_course,'student_id',p_student,'state','not_enrolled','completed_count',0));
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_admin_published(p_after uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons)) ORDER BY c.id)
 FROM (SELECT id,title,description,lessons FROM public.education_lms_courses WHERE state='published' AND (p_after IS NULL OR id>p_after) ORDER BY id LIMIT 50) c),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons),'completed_count',(SELECT count(*) FROM public.education_lms_progress p WHERE p.course_id=c.id AND p.user_id=auth.uid())) ORDER BY c.created_at DESC,c.id) FROM (SELECT c.* FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id WHERE e.user_id=auth.uid() AND e.active AND c.state='published' ORDER BY c.created_at DESC,c.id LIMIT 100) c),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_complete(p_course uuid, p_lesson integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE n integer; learner uuid:=auth.uid();
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF learner IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 -- Row lock serializes completion with revocation; progress survives reenrollment.
 PERFORM 1 FROM public.education_lms_enrollments WHERE course_id=p_course AND user_id=learner AND active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Active enrollment required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_array_length(lessons) INTO n FROM public.education_lms_courses WHERE id=p_course AND state='published';
 IF n IS NULL OR p_lesson IS NULL OR p_lesson NOT BETWEEN 1 AND n THEN RAISE EXCEPTION 'Invalid lesson' USING ERRCODE='22023'; END IF;
 INSERT INTO public.education_lms_progress(course_id,user_id,lesson_number) VALUES(p_course,learner,p_lesson) ON CONFLICT DO NOTHING;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_create(p_title text, p_description text, p_lessons jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher(); new_id uuid;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 PERFORM public.education_lms_validate_content(p_title,p_description,p_lessons);
 -- Serialize per-instructor creation to bound draft/course accumulation.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(teacher::text,73193));
 IF (SELECT count(*) FROM public.education_lms_courses WHERE teacher_id=teacher)>=100 THEN RAISE EXCEPTION 'Course limit' USING ERRCODE='22023'; END IF;
 INSERT INTO public.education_lms_courses(teacher_id,title,description,lessons) VALUES(teacher,btrim(p_title),p_description,p_lessons) RETURNING id INTO new_id;
 RETURN new_id;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_enroll(p_course uuid, p_student uuid, p_active boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF p_active IS NULL OR p_student IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=p_student)
 OR NOT EXISTS(SELECT 1 FROM public.education_lms_courses WHERE id=p_course AND state='published') THEN RAISE EXCEPTION 'Published course and learner required' USING ERRCODE='22023'; END IF;
 IF p_active THEN
  INSERT INTO public.education_lms_enrollments(course_id,user_id,active) VALUES(p_course,p_student,true) ON CONFLICT(course_id,user_id) DO UPDATE SET active=true;
 ELSE
  UPDATE public.education_lms_enrollments SET active=false WHERE course_id=p_course AND user_id=p_student;
  IF NOT FOUND THEN RETURN false; END IF;
 END IF;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_entitlement()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE caller uuid:=auth.uid(); active_count bigint; provider text; plan text; expiry timestamptz; grant_enabled boolean; cost integer;
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 SELECT count(*),min(s.provider),min(s.plan_id),min(s.current_period_end)
 INTO active_count,provider,plan,expiry
 FROM (
  SELECT 'stripe'::text AS provider,plan_id,current_period_end FROM public.billing_subscriptions WHERE user_id=caller AND status IN ('active','trialing')
  UNION ALL
  SELECT 'polar'::text AS provider,plan_id,current_period_end FROM public.polar_billing_subscriptions WHERE user_id=caller AND status IN ('active','trialing')
 ) s;
 IF active_count>1 THEN RETURN 'unavailable'; END IF;
 IF active_count=0 THEN plan:='free';
 ELSIF provider='polar' THEN RETURN 'sandbox_only';
 ELSIF plan IS NULL OR plan NOT IN ('premium','elite') OR expiry IS NULL OR expiry<=statement_timestamp() THEN RETURN 'unavailable';
 END IF;
 SELECT enabled,credits_per_use INTO grant_enabled,cost FROM public.plan_entitlements WHERE plan_id=plan AND feature_key='education.lms';
 IF NOT FOUND OR grant_enabled IS DISTINCT FROM true THEN RETURN 'not_entitled'; END IF;
 IF cost IS DISTINCT FROM 0 THEN RETURN 'unavailable'; END IF;
 RETURN 'allowed';
EXCEPTION WHEN undefined_table OR undefined_column OR insufficient_privilege THEN RETURN 'unavailable';
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_instructor_analytics(p_course uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher(); total integer; cohort bigint; finished bigint; done bigint;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_array_length(c.lessons) INTO total FROM public.education_lms_courses c
 WHERE c.id=p_course AND c.teacher_id=teacher AND c.state='published';
 IF total IS NULL THEN RAISE EXCEPTION 'Owned published course required' USING ERRCODE='42501'; END IF;
 WITH per_learner AS (
  SELECT e.user_id,count(p.lesson_number) AS completed FROM public.education_lms_enrollments e
  LEFT JOIN public.education_lms_progress p ON p.course_id=e.course_id AND p.user_id=e.user_id
  WHERE e.course_id=p_course AND e.active GROUP BY e.user_id
 )
 SELECT count(*),count(*) FILTER (WHERE completed=total),COALESCE(sum(completed),0)
 INTO cohort,finished,done FROM per_learner;
 -- Fixed cohort only, no filters or per-person breakdown; small groups withhold progress.
 RETURN jsonb_build_object('course_id',p_course,'lesson_count',total,'active_learners',cohort,
 'completed_learners',CASE WHEN cohort>=5 THEN finished ELSE NULL END,
 'completed_lessons',CASE WHEN cohort>=5 THEN done ELSE NULL END);
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_learner_analytics()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE learner uuid:=auth.uid(); today date:=(statement_timestamp() AT TIME ZONE 'UTC')::date; result jsonb;
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF learner IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 WITH active AS (
  SELECT c.id,jsonb_array_length(c.lessons) AS total
  FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id
  WHERE e.user_id=learner AND e.active AND c.state='published'
 ), completions AS (
  SELECT p.course_id,p.completed_at FROM public.education_lms_progress p JOIN active a ON a.id=p.course_id WHERE p.user_id=learner
 ), per_course AS (
  SELECT a.id,a.total,count(p.course_id) AS done FROM active a LEFT JOIN completions p ON p.course_id=a.id GROUP BY a.id,a.total
 ), recent AS (
  SELECT (completed_at AT TIME ZONE 'UTC')::date AS day,count(*) AS done FROM completions
  WHERE completed_at >= ((today-29)::timestamp AT TIME ZONE 'UTC')
    AND completed_at < ((today+1)::timestamp AT TIME ZONE 'UTC') GROUP BY 1
 )
 SELECT jsonb_build_object(
  'active_courses',(SELECT count(*) FROM per_course),
  'completed_courses',(SELECT count(*) FROM per_course WHERE done=total),
  'total_lessons',(SELECT COALESCE(sum(total),0) FROM per_course),
  'completed_lessons',(SELECT COALESCE(sum(done),0) FROM per_course),
  'through_utc',today,
  'daily',(SELECT jsonb_agg(jsonb_build_object('day',today-i,'completed',COALESCE(r.done,0)) ORDER BY i DESC)
    FROM generate_series(0,29) i LEFT JOIN recent r ON r.day=today-i)
 ) INTO result;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_load_draft(p_course uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher(); result jsonb;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',id,'title',title,'description',description,'lessons',lessons,'revision',revision,'state',state)
 INTO result FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state IN ('draft','rejected');
 IF result IS NULL THEN RAISE EXCEPTION 'Owned private course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_open(p_course uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 PERFORM public.education_lms_require_entitlement();
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign-in required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lessons',c.lessons,'completed',COALESCE((SELECT jsonb_agg(p.lesson_number ORDER BY p.lesson_number) FROM public.education_lms_progress p WHERE p.course_id=c.id AND p.user_id=auth.uid()),'[]'::jsonb)) INTO result
 FROM public.education_lms_courses c JOIN public.education_lms_enrollments e ON e.course_id=c.id WHERE c.id=p_course AND c.state='published' AND e.user_id=auth.uid() AND e.active;
 IF result IS NULL THEN RAISE EXCEPTION 'Enrolled course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_owned()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher();
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'state',c.state,'lesson_count',jsonb_array_length(c.lessons)) ORDER BY c.created_at DESC,c.id) FROM public.education_lms_courses c WHERE c.teacher_id=teacher),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_request_revision(p_course uuid, p_revision integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher(); current_revision integer;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT revision INTO current_revision FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned editable draft required' USING ERRCODE='42501'; END IF;
 IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE='PT409'; END IF;
 UPDATE public.education_lms_courses SET state='pending',reviewed_by=NULL,reviewed_at=NULL WHERE id=p_course;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_request(p_course uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher();
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 UPDATE public.education_lms_courses SET state='pending',reviewed_by=NULL,reviewed_at=NULL WHERE id=p_course AND teacher_id=teacher AND state='draft';
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned draft required' USING ERRCODE='42501'; END IF;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_require_entitlement()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF public.education_lms_entitlement() IS DISTINCT FROM 'allowed' THEN RAISE EXCEPTION 'Current learning entitlement required' USING ERRCODE='42501'; END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_review_content(p_course uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('id',id,'title',title,'description',description,'lessons',lessons) INTO result FROM public.education_lms_courses WHERE id=p_course AND state='pending';
 IF result IS NULL THEN RAISE EXCEPTION 'Pending course required' USING ERRCODE='42501'; END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_review_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'description',c.description,'lesson_count',jsonb_array_length(c.lessons)) ORDER BY c.created_at,c.id) FROM (SELECT * FROM public.education_lms_courses WHERE state='pending' ORDER BY created_at,id LIMIT 100) c),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_review(p_course uuid, p_approve boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Admin required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL THEN RAISE EXCEPTION 'Decision required' USING ERRCODE='22023'; END IF;
 UPDATE public.education_lms_courses c SET state=CASE WHEN p_approve THEN 'published' ELSE 'rejected' END,reviewed_by=auth.uid(),reviewed_at=clock_timestamp()
 WHERE c.id=p_course AND c.state='pending' AND EXISTS(SELECT 1 FROM public.education_instructor_grants g WHERE g.teacher_id=c.teacher_id AND g.user_id<>auth.uid());
 IF NOT FOUND THEN RAISE EXCEPTION 'Independent pending review required' USING ERRCODE='42501'; END IF;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_save_draft(p_course uuid, p_revision integer, p_title text, p_description text, p_lessons jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE teacher uuid:=public.education_lms_teacher(); current_revision integer; next_revision integer;
BEGIN
 IF teacher IS NULL THEN RAISE EXCEPTION 'Instructor required' USING ERRCODE='42501'; END IF;
 SELECT revision INTO current_revision FROM public.education_lms_courses WHERE id=p_course AND teacher_id=teacher AND state='draft' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owned editable draft required' USING ERRCODE='42501'; END IF;
 IF p_revision IS DISTINCT FROM current_revision THEN RAISE EXCEPTION 'Draft revision conflict' USING ERRCODE='PT409'; END IF;
 PERFORM public.education_lms_validate_content(p_title,p_description,p_lessons);
 UPDATE public.education_lms_courses SET title=btrim(p_title),description=p_description,lessons=p_lessons,revision=revision+1 WHERE id=p_course RETURNING revision INTO next_revision;
 RETURN next_revision;
END $function$;

CREATE OR REPLACE FUNCTION public.education_lms_teacher()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT g.teacher_id FROM public.education_instructor_grants g JOIN public.teachers t ON t.id=g.teacher_id AND t.user_id=g.user_id WHERE g.user_id=(SELECT auth.uid()) $function$;

CREATE OR REPLACE FUNCTION public.education_lms_validate_content(p_title text, p_description text, p_lessons jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE lesson jsonb;
BEGIN
 IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 3 AND 160 OR p_description IS NULL OR char_length(p_description)>1500
 OR p_lessons IS NULL OR jsonb_typeof(p_lessons)<>'array' OR octet_length(p_lessons::text)>200000 THEN
 RAISE EXCEPTION 'Invalid course' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_lessons) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Invalid lesson count' USING ERRCODE='22023'; END IF;
 FOR lesson IN SELECT value FROM jsonb_array_elements(p_lessons) LOOP
  IF jsonb_typeof(lesson)<>'object' THEN RAISE EXCEPTION 'Invalid lesson' USING ERRCODE='22023'; END IF;
  IF (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(lesson) k) IS DISTINCT FROM ARRAY['body','minutes','title']::text[]
   OR jsonb_typeof(lesson->'title') IS DISTINCT FROM 'string' OR char_length(btrim(lesson->>'title')) NOT BETWEEN 1 AND 160
   OR jsonb_typeof(lesson->'body') IS DISTINCT FROM 'string' OR char_length(btrim(lesson->>'body')) NOT BETWEEN 1 AND 10000
   OR jsonb_typeof(lesson->'minutes') IS DISTINCT FROM 'number' OR COALESCE(lesson->>'minutes','') !~ '^[0-9]{1,3}$' THEN
    RAISE EXCEPTION 'Invalid lesson fields' USING ERRCODE='22023';
  END IF;
  IF (lesson->>'minutes')::int NOT BETWEEN 1 AND 180 THEN RAISE EXCEPTION 'Invalid duration' USING ERRCODE='22023'; END IF;
 END LOOP;

END $function$;

CREATE OR REPLACE FUNCTION public.education_publication_ready(p_test_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF p_test_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.tests AS t
    WHERE t.id = p_test_id AND t.teacher_id IS NOT NULL
      AND t.is_active IS FALSE AND t.is_published IS FALSE
      AND t.duration_minutes BETWEEN 1 AND 1440
      AND pg_catalog.char_length(pg_catalog.btrim(t.title)) BETWEEN 3 AND 160
      AND NULLIF(pg_catalog.btrim(t.access_password_hash), '') IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.user_attempts AS a WHERE a.test_id = t.id)
  ) THEN RETURN false; END IF;

  SELECT pg_catalog.count(*) INTO v_count
  FROM public.questions AS q WHERE q.test_id = p_test_id;
  IF v_count NOT BETWEEN 1 AND 100 THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM public.questions AS q
    WHERE q.test_id = p_test_id
      AND (q.question_type NOT IN ('multiple_choice','true_false','short_answer')
        OR q.question_type IS NULL OR q.points IS NULL OR q.points NOT BETWEEN 1 AND 1000
        OR pg_catalog.char_length(pg_catalog.btrim(q.question_text)) NOT BETWEEN 3 AND 2000
        OR (q.question_type = 'short_answer' AND EXISTS (
          SELECT 1 FROM public.options AS o WHERE o.question_id = q.id
        ))
        OR (q.question_type IN ('multiple_choice','true_false') AND (
          (SELECT pg_catalog.count(*) FROM public.options AS o
           WHERE o.question_id = q.id) NOT BETWEEN 2 AND 8
          OR (SELECT pg_catalog.count(*) FROM public.options AS o
              WHERE o.question_id = q.id AND o.is_correct IS TRUE) <> 1
          OR EXISTS (
            SELECT 1 FROM public.options AS o WHERE o.question_id = q.id
              AND (o.is_correct IS NULL OR
                   pg_catalog.char_length(pg_catalog.btrim(o.option_text)) NOT BETWEEN 1 AND 500)
          )
        ))
      )
  ) THEN RETURN false; END IF;

  IF EXISTS (
    SELECT 1 FROM public.questions AS q
    WHERE q.test_id = p_test_id AND q.question_type = 'true_false'
      AND (
        (SELECT pg_catalog.count(*) FROM public.options AS o
         WHERE o.question_id = q.id) <> 2
        OR NOT EXISTS (SELECT 1 FROM public.options AS o WHERE o.question_id = q.id
          AND pg_catalog.lower(pg_catalog.btrim(o.option_text)) = 'true')
        OR NOT EXISTS (SELECT 1 FROM public.options AS o WHERE o.question_id = q.id
          AND pg_catalog.lower(pg_catalog.btrim(o.option_text)) = 'false')
      )
  ) THEN RETURN false; END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_reject_finalized_review_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_attempt_id uuid;
BEGIN
  SELECT a.attempt_id INTO v_attempt_id FROM public.user_answers AS a
  WHERE a.id = CASE WHEN TG_OP = 'DELETE' THEN OLD.answer_id ELSE NEW.answer_id END;
  IF v_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Review answer unavailable' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.user_attempts AS a WHERE a.id = v_attempt_id FOR UPDATE OF a;
  IF EXISTS (
    SELECT 1 FROM public.education_final_grades AS f
    WHERE f.attempt_id = v_attempt_id
  ) THEN
    RAISE EXCEPTION 'Official final grade is locked' USING ERRCODE = '22023';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_request_publication(p_test_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_teacher_id uuid;
  v_test public.tests%ROWTYPE;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR p_test_id IS NULL THEN
    RAISE EXCEPTION 'Sign-in and test ID required' USING ERRCODE = '42501';
  END IF;
  SELECT g.teacher_id INTO v_teacher_id
  FROM public.education_instructor_grants AS g
  JOIN public.teachers AS t ON t.id = g.teacher_id AND t.user_id = g.user_id
  WHERE g.user_id = (SELECT auth.uid());
  IF v_teacher_id IS NULL THEN
    RAISE EXCEPTION 'Approved instructor required' USING ERRCODE = '42501';
  END IF;
  SELECT t.* INTO v_test FROM public.tests AS t
  WHERE t.id = p_test_id AND t.teacher_id = v_teacher_id
  FOR UPDATE OF t;
  IF NOT FOUND OR NOT public.education_publication_ready(p_test_id) THEN
    RAISE EXCEPTION 'Only your complete private unstarted draft may be requested'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.education_publication_requests
    (test_id, teacher_id, status, requested_at, reviewed_at, reviewed_by)
  VALUES (p_test_id, v_teacher_id, 'pending', clock_timestamp(), NULL, NULL)
  ON CONFLICT (test_id) DO UPDATE
    SET status = 'pending', requested_at = clock_timestamp(),
        reviewed_at = NULL, reviewed_by = NULL
    WHERE education_publication_requests.status IN ('rejected','pending');
  RETURN pg_catalog.jsonb_build_object('test_id', p_test_id, 'status', 'pending');
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_student_can_read_questions(p_test_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT (SELECT auth.uid()) IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.education_test_enrollments AS e
    JOIN public.tests AS t ON t.id = e.test_id
    WHERE e.test_id = p_test_id AND e.user_id = (SELECT auth.uid())
      AND t.is_active IS TRUE AND t.is_published IS TRUE
  );
$function$;

CREATE OR REPLACE FUNCTION public.education_student_enrolled_catalog()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_rows jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign-in required' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', s.id, 'title', s.title, 'description', s.description,
    'duration_minutes', s.duration_minutes, 'created_at', s.created_at,
    'is_active', true
  )), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT t.id, t.title, t.description, t.duration_minutes, t.created_at
    FROM public.tests AS t
    JOIN public.education_test_enrollments AS e ON e.test_id = t.id
    WHERE e.user_id = (SELECT auth.uid())
      AND t.is_published IS TRUE AND t.is_active IS TRUE
      AND NULLIF(pg_catalog.btrim(t.access_password_hash), '') IS NULL
    ORDER BY t.created_at DESC LIMIT 100
  ) AS s;
  RETURN v_rows;
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_student_verified_result(p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_attempt public.user_attempts%ROWTYPE;
  v_grade public.education_final_grades%ROWTYPE;
BEGIN
  IF v_user IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated attempt ID required'
      USING ERRCODE = '42501';
  END IF;
  SELECT a.* INTO v_attempt
  FROM public.user_attempts AS a
  WHERE a.id = p_attempt_id AND a.user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt unavailable to this account'
      USING ERRCODE = '42501';
  END IF;
  -- Never report a score for an in-progress, cheated or unknown state.
  IF v_attempt.status NOT IN ('submitted','auto_submitted')
     OR v_attempt.end_time IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'attempt_id',p_attempt_id,'grade_status','in_progress',
      'score',NULL,'max_score',NULL,'finalized_at',NULL
    );
  END IF;

  SELECT f.* INTO v_grade
  FROM public.education_final_grades AS f
  WHERE f.attempt_id = p_attempt_id;
  IF NOT FOUND THEN
    -- A non-null legacy or partial attempt score is deliberately ignored.
    -- Only an authentic, consistent atomic finalization ledger can certify it.
    RETURN pg_catalog.jsonb_build_object(
      'attempt_id',p_attempt_id,'grade_status','pending_review',
      'score',NULL,'max_score',NULL,'finalized_at',NULL
    );
  END IF;
  IF v_grade.score IS NULL OR v_grade.max_score IS NULL
     OR v_grade.finalized_at IS NULL
     OR v_grade.score < 0 OR v_grade.max_score < 1
     OR v_grade.score > v_grade.max_score
     OR v_attempt.score IS DISTINCT FROM v_grade.score
     OR v_attempt.max_score IS DISTINCT FROM v_grade.max_score THEN
    RAISE EXCEPTION 'Verified result does not match official grading ledger'
      USING ERRCODE = '22023';
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'attempt_id',p_attempt_id,'grade_status','finalized',
    'score',v_grade.score,'max_score',v_grade.max_score,
    'finalized_at',v_grade.finalized_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.education_worker_expire(p_limit integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE n integer;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 WITH due AS (
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE a.status='in_progress' AND a.start_time IS NOT NULL AND a.end_time IS NULL
 AND a.score IS NULL AND a.max_score IS NULL
 AND t.is_active IS TRUE AND t.is_published IS TRUE AND t.duration_minutes BETWEEN 1 AND 1440
 AND a.start_time+t.duration_minutes*interval '1 minute'<=statement_timestamp()
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 ORDER BY a.start_time+t.duration_minutes*interval '1 minute',a.id
 LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.user_attempts a SET status='auto_submitted',end_time=clock_timestamp()
 FROM due WHERE a.id=due.id AND a.status='in_progress';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.education_worker_grade_batch(p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE candidate record; state public.education_worker_grade_retry%ROWTYPE;
 receipt jsonb; failures integer; processed integer:=0; graded integer:=0;
 pending integer:=0; failed integer:=0; quarantined_count integer:=0;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 FOR candidate IN
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 LEFT JOIN public.education_worker_grade_retry retry ON retry.attempt_id=a.id
 WHERE coalesce(retry.quarantined,false)=false AND (retry.retry_after IS NULL OR retry.retry_after<=statement_timestamp())
 AND a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 AND a.score IS NULL AND a.max_score IS NULL AND t.is_active IS TRUE AND t.is_published IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=t.id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=t.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points))

 ORDER BY a.end_time,a.id LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 LOOP
  -- Read current retry state again after acquiring the parent lock.
  SELECT * INTO state FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
  IF FOUND AND (state.quarantined OR state.retry_after>clock_timestamp()) THEN CONTINUE; END IF;
  failures:=coalesce(state.failure_count,0);
  processed:=processed+1;
  BEGIN
   receipt:=public.education_finalize_cbt_grade(candidate.id);
   IF receipt->>'attempt_id' IS DISTINCT FROM candidate.id::text THEN RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
   IF receipt->>'status' IN ('finalized','already_finalized') AND (receipt->>'pending_manual_review')::integer=0
     AND (receipt->>'score')::integer BETWEEN 0 AND (receipt->>'max_score')::integer
     AND (receipt->>'max_score')::integer BETWEEN 0 AND 100000 THEN
    DELETE FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
    graded:=graded+1;
   ELSIF receipt->>'status'='pending_review' AND receipt->'score'='null'::jsonb AND receipt->'max_score'='null'::jsonb
     AND (receipt->>'pending_manual_review')::integer>0 THEN
    INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
    VALUES(candidate.id,failures,clock_timestamp()+interval '1 minute',false)
    ON CONFLICT(attempt_id) DO UPDATE SET retry_after=excluded.retry_after,updated_at=clock_timestamp();
    pending:=pending+1;
   ELSE RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
  EXCEPTION WHEN OTHERS THEN
   -- The per-attempt subtransaction undoes any partial grade before recording
   -- a retry. Five failures quarantine for separately approved reconciliation.
   failures:=least(failures+1,5);
   INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
   VALUES(candidate.id,failures,CASE WHEN failures=5 THEN NULL ELSE clock_timestamp()+interval '1 minute'*(1 << (failures-1)) END,failures=5)
   ON CONFLICT(attempt_id) DO UPDATE SET failure_count=excluded.failure_count,retry_after=excluded.retry_after,quarantined=excluded.quarantined,updated_at=clock_timestamp();
   failed:=failed+1;
   IF failures=5 THEN quarantined_count:=quarantined_count+1; END IF;
  END;
 END LOOP;
 RETURN jsonb_build_object('processed',processed,'graded',graded,'pending',pending,'failed',failed,'quarantined',quarantined_count);
END $function$;

CREATE OR REPLACE FUNCTION public.education_worker_grade_candidates(p_limit integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(x.id ORDER BY x.end_time,x.id),'[]'::jsonb) INTO result FROM (
 SELECT a.id,a.end_time FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 AND a.score IS NULL AND a.max_score IS NULL AND t.is_active IS TRUE AND t.is_published IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=t.id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=t.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points))
 ORDER BY a.end_time,a.id LIMIT p_limit
 ) x;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.get_credit_snapshot(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_active_count INTEGER;
  v_plan_id TEXT;
  v_balance INTEGER;
  v_features JSONB;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Invalid credit snapshot request';
  END IF;

  SELECT count(*), min(plan_id)
  INTO v_active_count, v_plan_id
  FROM public.billing_subscriptions
  WHERE user_id = p_user_id
    AND status IN ('active', 'trialing');

  IF v_active_count > 1 THEN
    RAISE EXCEPTION 'Multiple active subscriptions require reconciliation';
  ELSIF v_active_count = 0 THEN
    v_plan_id := 'free';
  ELSIF v_plan_id IS NULL OR v_plan_id NOT IN ('premium', 'elite') THEN
    RAISE EXCEPTION 'Active subscription plan is not recognized';
  END IF;

  SELECT balance
  INTO v_balance
  FROM public.credit_accounts
  WHERE user_id = p_user_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'feature_key', feature_key,
        'credits_per_use', credits_per_use
      )
      ORDER BY feature_key
    ),
    '[]'::jsonb
  )
  INTO v_features
  FROM public.plan_entitlements
  WHERE plan_id = v_plan_id
    AND enabled = true;

  RETURN jsonb_build_object(
    'plan_id', v_plan_id,
    'balance', COALESCE(v_balance, 0),
    'features', v_features
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.grant_tool_credits(p_user_id uuid, p_credits integer, p_idempotency_key text, p_source_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_balance INTEGER;
  v_existing public.credit_ledger%ROWTYPE;
  v_transaction_id UUID;
BEGIN
  IF p_user_id IS NULL OR p_credits IS NULL OR p_credits < 1 OR p_credits > 100000000
     OR p_idempotency_key IS NULL OR length(p_idempotency_key) < 1
     OR length(p_idempotency_key) > 200
     OR p_source_key IS NULL OR length(p_source_key) < 1 OR length(p_source_key) > 100 THEN
    RAISE EXCEPTION 'Invalid credit grant';
  END IF;

  INSERT INTO public.credit_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_balance
  FROM public.credit_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT * INTO v_existing
  FROM public.credit_ledger
  WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.transaction_type <> 'grant' OR v_existing.credits <> p_credits THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different operation';
    END IF;
    RETURN jsonb_build_object(
      'already_processed', true,
      'transaction_id', v_existing.transaction_id,
      'balance', v_balance
    );
  END IF;

  IF v_balance > 2147483647 - p_credits THEN
    RAISE EXCEPTION 'Credit balance limit exceeded';
  END IF;

  UPDATE public.credit_accounts
  SET balance = balance + p_credits, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_ledger (
    user_id, idempotency_key, transaction_type, credits,
    balance_after, source_key
  ) VALUES (
    p_user_id, p_idempotency_key, 'grant', p_credits,
    v_balance, p_source_key
  )
  RETURNING transaction_id INTO v_transaction_id;

  RETURN jsonb_build_object(
    'already_processed', false,
    'transaction_id', v_transaction_id,
    'credits_granted', p_credits,
    'balance', v_balance
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.refund_tool_credits(p_user_id uuid, p_spend_transaction_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_spend public.credit_ledger%ROWTYPE;
  v_existing public.credit_ledger%ROWTYPE;
  v_balance INTEGER;
  v_refund_id UUID;
  v_refund_key TEXT;
BEGIN
  IF p_user_id IS NULL OR p_spend_transaction_id IS NULL THEN
    RAISE EXCEPTION 'Invalid credit refund';
  END IF;

  INSERT INTO public.credit_accounts (user_id, balance)
  VALUES (p_user_id, 0)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT balance INTO v_balance
  FROM public.credit_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  SELECT * INTO v_spend
  FROM public.credit_ledger
  WHERE transaction_id = p_spend_transaction_id
    AND user_id = p_user_id
    AND transaction_type = 'spend';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original spend transaction was not found';
  END IF;

  SELECT * INTO v_existing
  FROM public.credit_ledger
  WHERE original_transaction_id = p_spend_transaction_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'already_refunded', true,
      'transaction_id', v_existing.transaction_id,
      'balance', v_balance
    );
  END IF;

  IF v_balance > 2147483647 - v_spend.credits THEN
    RAISE EXCEPTION 'Credit balance limit exceeded';
  END IF;

  v_refund_key := 'refund:' || p_spend_transaction_id::TEXT;

  UPDATE public.credit_accounts
  SET balance = balance + v_spend.credits, updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_balance;

  INSERT INTO public.credit_ledger (
    user_id, idempotency_key, transaction_type, credits,
    balance_after, feature_key, source_key, original_transaction_id
  ) VALUES (
    p_user_id, v_refund_key, 'refund', v_spend.credits,
    v_balance, v_spend.feature_key, 'failed_tool_job', p_spend_transaction_id
  )
  RETURNING transaction_id INTO v_refund_id;

  RETURN jsonb_build_object(
    'already_refunded', false,
    'transaction_id', v_refund_id,
    'credits_refunded', v_spend.credits,
    'balance', v_balance
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_cbt_answer(p_attempt_id uuid, p_question_id uuid, p_selected_option_id uuid DEFAULT NULL::uuid, p_short_answer_text text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_attempt public.user_attempts%ROWTYPE;
  v_minutes integer;
  v_type text;
  v_now timestamptz;
BEGIN
  IF v_user IS NULL OR p_attempt_id IS NULL OR p_question_id IS NULL THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT a.* INTO v_attempt
  FROM public.user_attempts AS a
  WHERE a.id = p_attempt_id AND a.user_id = v_user
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt unavailable' USING ERRCODE = '42501';
  END IF;
  v_now := clock_timestamp();
  IF v_attempt.status IS DISTINCT FROM 'in_progress' THEN
    RETURN pg_catalog.jsonb_build_object('status', 'already_submitted');
  END IF;
  SELECT t.duration_minutes INTO v_minutes
  FROM public.tests AS t WHERE t.id = v_attempt.test_id;
  IF v_minutes IS NULL OR v_minutes NOT BETWEEN 1 AND 1440 THEN
    RAISE EXCEPTION 'Invalid assessment duration' USING ERRCODE = '22023';
  END IF;
  IF (v_attempt.start_time IS NULL OR v_now >= v_attempt.start_time + v_minutes * INTERVAL '1 minute') THEN
    UPDATE public.user_attempts AS a
    SET status = 'auto_submitted', end_time = v_now
    WHERE a.id = p_attempt_id;
    RETURN pg_catalog.jsonb_build_object('status', 'expired');
  END IF;
  SELECT q.question_type INTO v_type
  FROM public.questions AS q
  WHERE q.id = p_question_id AND q.test_id = v_attempt.test_id;
  IF v_type IS NULL THEN
    RAISE EXCEPTION 'Question does not belong to attempt' USING ERRCODE = '22023';
  END IF;
  IF v_type = 'short_answer' THEN
    IF p_selected_option_id IS NOT NULL OR
       pg_catalog.char_length(COALESCE(p_short_answer_text, '')) > 5000 THEN
      RAISE EXCEPTION 'Invalid written answer' USING ERRCODE = '22023';
    END IF;
  ELSIF v_type IN ('multiple_choice', 'true_false') THEN
    IF COALESCE(pg_catalog.btrim(p_short_answer_text), '') <> '' OR
       (p_selected_option_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.options AS o
         WHERE o.id = p_selected_option_id AND o.question_id = p_question_id
       )) THEN
      RAISE EXCEPTION 'Invalid selected answer' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported question type' USING ERRCODE = '22023';
  END IF;

  IF p_selected_option_id IS NULL AND
     COALESCE(pg_catalog.btrim(p_short_answer_text), '') = '' THEN
    DELETE FROM public.user_answers AS a
    WHERE a.attempt_id = p_attempt_id AND a.question_id = p_question_id;
    RETURN pg_catalog.jsonb_build_object('status', 'cleared');
  END IF;

  INSERT INTO public.user_answers (
    attempt_id, question_id, selected_option_id, short_answer_text,
    is_correct, points_awarded
  ) VALUES (
    p_attempt_id, p_question_id, p_selected_option_id,
    CASE WHEN v_type = 'short_answer' THEN p_short_answer_text ELSE NULL END,
    NULL, NULL
  )
  ON CONFLICT (attempt_id, question_id)
  DO UPDATE SET
    selected_option_id = EXCLUDED.selected_option_id,
    short_answer_text = EXCLUDED.short_answer_text,
    is_correct = NULL,
    points_awarded = NULL;
  RETURN pg_catalog.jsonb_build_object('status', 'saved');
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_case_guard_asset_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM (SELECT auth.uid())
    OR NOT EXISTS (
      SELECT 1 FROM public.pentest_engagements e
      WHERE e.id = NEW.engagement_id AND e.owner_id = NEW.owner_id
        AND e.authorization_attested = true
        AND e.authorization_attested_at IS NOT NULL
        AND e.status IN ('authorized','in_progress','on_hold','completed')
        AND NEW.target = ANY(e.scope_targets)
        AND NOT (NEW.target = ANY(e.excluded_targets))
    )
  THEN
    RAISE EXCEPTION 'Security asset is not within a currently attested owned engagement scope'
      USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_case_guard_finding_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM (SELECT auth.uid())
    OR NOT EXISTS (
      SELECT 1 FROM public.security_case_assets a
      JOIN public.pentest_engagements e
        ON e.owner_id = a.owner_id AND e.id = a.engagement_id
      WHERE a.id = NEW.asset_id
        AND a.owner_id = NEW.owner_id
        AND a.engagement_id = NEW.engagement_id
        AND e.authorization_attested = true
        AND e.authorization_attested_at IS NOT NULL
        AND e.status IN ('authorized','in_progress','on_hold','completed')
        AND a.target = ANY(e.scope_targets)
        AND NOT (a.target = ANY(e.excluded_targets))
    )
  THEN
    RAISE EXCEPTION 'Finding cannot be written outside a currently attested owned asset scope'
      USING ERRCODE = '42501';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_case_record_evidence_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  INSERT INTO public.security_case_finding_history
    (owner_id, engagement_id, finding_id, actor_id, event_type,
     changed_fields, evidence_link_id)
  VALUES (NEW.owner_id, NEW.engagement_id, NEW.finding_id, auth.uid(),
          'evidence_linked', ARRAY['evidence_id'], NEW.id);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_case_record_finding_history()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_fields text[] := '{}'::text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_fields := ARRAY['title','severity','status'];
    INSERT INTO public.security_case_finding_history
      (owner_id, engagement_id, finding_id, actor_id, event_type, new_status, changed_fields)
    VALUES (NEW.owner_id, NEW.engagement_id, NEW.id, auth.uid(), 'created', NEW.status, v_fields);
    RETURN NEW;
  END IF;

  v_fields := array_remove(ARRAY[
    CASE WHEN OLD.title IS DISTINCT FROM NEW.title THEN 'title'::text END,
    CASE WHEN OLD.severity IS DISTINCT FROM NEW.severity THEN 'severity'::text END,
    CASE WHEN OLD.evidence IS DISTINCT FROM NEW.evidence THEN 'evidence'::text END,
    CASE WHEN OLD.recommendation IS DISTINCT FROM NEW.recommendation THEN 'recommendation'::text END,
    CASE WHEN OLD.remediation_owner IS DISTINCT FROM NEW.remediation_owner THEN 'remediation_owner'::text END,
    CASE WHEN OLD.status IS DISTINCT FROM NEW.status THEN 'status'::text END,
    CASE WHEN OLD.due_date IS DISTINCT FROM NEW.due_date THEN 'due_date'::text END,
    CASE WHEN OLD.retest_note IS DISTINCT FROM NEW.retest_note THEN 'retest_note'::text END,
    CASE WHEN OLD.risk_acceptance_note IS DISTINCT FROM NEW.risk_acceptance_note THEN 'risk_acceptance_note'::text END
  ], NULL);

  IF cardinality(v_fields) > 0 THEN
    INSERT INTO public.security_case_finding_history
      (owner_id, engagement_id, finding_id, actor_id, event_type,
       previous_status, new_status, changed_fields)
    VALUES (NEW.owner_id, NEW.engagement_id, NEW.id, auth.uid(), 'updated',
            OLD.status, NEW.status, v_fields);
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_evidence_gateway_reserve_v2(p_owner uuid, p_request uuid, p_bytes bigint)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
 v_minute timestamptz := date_trunc('minute',statement_timestamp());
 v_decision text;
 v_rows integer;
BEGIN
 BEGIN
  v_decision := public.security_evidence_gateway_reserve(p_owner,p_request,p_bytes);
  IF v_decision IS DISTINCT FROM 'reserved' THEN RETURN v_decision; END IF;
  INSERT INTO public.security_evidence_gateway_global_budget AS g(singleton,day_utc,minute_utc,daily_bytes,daily_requests,minute_requests)
  VALUES(true,v_day,v_minute,p_bytes,1,1)
  ON CONFLICT(singleton) DO UPDATE SET
   day_utc=v_day,minute_utc=v_minute,
   daily_bytes=CASE WHEN g.day_utc=v_day THEN g.daily_bytes+p_bytes ELSE p_bytes END,
   daily_requests=CASE WHEN g.day_utc=v_day THEN g.daily_requests+1 ELSE 1 END,
   minute_requests=CASE WHEN g.minute_utc=v_minute THEN g.minute_requests+1 ELSE 1 END
  WHERE g.day_utc<=v_day AND g.minute_utc<=v_minute
    AND (g.day_utc<>v_day OR (g.daily_bytes+p_bytes<=1073741824 AND g.daily_requests<1024))
    AND (g.minute_utc<>v_minute OR g.minute_requests<60);
  GET DIAGNOSTICS v_rows=ROW_COUNT;
  IF v_rows=0 THEN RAISE EXCEPTION USING ERRCODE='P2401',MESSAGE='global evidence quota'; END IF;
  RETURN 'reserved';
 EXCEPTION WHEN SQLSTATE 'P2401' THEN
  RETURN 'quota';
 END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_evidence_gateway_reserve(p_owner uuid, p_request uuid, p_bytes bigint)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 v_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
 v_minute timestamptz := date_trunc('minute',statement_timestamp());
 v_rows integer;
BEGIN
 IF p_owner IS NULL OR p_request IS NULL OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 20971520 THEN
  RETURN 'invalid';
 END IF;
 INSERT INTO public.security_evidence_gateway_receipts(owner_id,request_id) VALUES(p_owner,p_request)
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS v_rows=ROW_COUNT;
 IF v_rows=0 THEN RETURN 'replay'; END IF;
 INSERT INTO public.security_evidence_gateway_budget AS b(owner_id,day_utc,minute_utc,daily_bytes,daily_requests,minute_requests)
 VALUES(p_owner,v_day,v_minute,p_bytes,1,1)
 ON CONFLICT(owner_id) DO UPDATE SET
 day_utc=v_day,minute_utc=v_minute,
 daily_bytes=CASE WHEN b.day_utc=v_day THEN b.daily_bytes+p_bytes ELSE p_bytes END,
 daily_requests=CASE WHEN b.day_utc=v_day THEN b.daily_requests+1 ELSE 1 END,
 minute_requests=CASE WHEN b.minute_utc=v_minute THEN b.minute_requests+1 ELSE 1 END
 WHERE b.day_utc<=v_day AND b.minute_utc<=v_minute
 AND (b.day_utc<>v_day OR (b.daily_bytes+p_bytes<=268435456 AND b.daily_requests<256))
 AND (b.minute_utc<>v_minute OR b.minute_requests<20);
 GET DIAGNOSTICS v_rows=ROW_COUNT;
 IF v_rows=0 THEN
  DELETE FROM public.security_evidence_gateway_receipts WHERE owner_id=p_owner AND request_id=p_request;
  RETURN 'quota';
 END IF;
 RETURN 'reserved';
END;
$function$;

CREATE OR REPLACE FUNCTION public.security_scanner_admit(p_owner uuid, p_session uuid)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 d date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
 m timestamptz := date_trunc('minute',statement_timestamp());
 k text; day_cap integer; minute_cap integer; n integer;
BEGIN
 IF p_owner IS NULL OR p_session IS NULL OR NOT cybersecurity_session_private.scanner_session_exists(p_owner,p_session) THEN RETURN 'revoked'; END IF;
 BEGIN
  FOREACH k IN ARRAY ARRAY['owner:'||p_owner::text,'global'] LOOP
   day_cap := CASE WHEN k='global' THEN 300 ELSE 30 END;
   minute_cap := CASE WHEN k='global' THEN 15 ELSE 3 END;
   INSERT INTO public.security_scanner_budget AS b(budget_key,day_utc,minute_utc,daily_requests,minute_requests)
    VALUES(k,d,m,1,1)
   ON CONFLICT(budget_key) DO UPDATE SET
    day_utc=d,minute_utc=m,
    daily_requests=CASE WHEN b.day_utc=d THEN b.daily_requests+1 ELSE 1 END,
    minute_requests=CASE WHEN b.minute_utc=m THEN b.minute_requests+1 ELSE 1 END
   WHERE b.day_utc<=d AND b.minute_utc<=m
    AND (b.day_utc<>d OR b.daily_requests<day_cap)
    AND (b.minute_utc<>m OR b.minute_requests<minute_cap);
   GET DIAGNOSTICS n=ROW_COUNT;
   IF n<>1 THEN RAISE EXCEPTION USING ERRCODE='P3001',MESSAGE='scanner quota'; END IF;
  END LOOP;
  IF NOT cybersecurity_session_private.scanner_session_exists(p_owner,p_session) THEN
   RAISE EXCEPTION USING ERRCODE='P3002',MESSAGE='scanner session revoked';
  END IF;
  RETURN 'admitted';
 EXCEPTION WHEN SQLSTATE 'P3001' THEN RETURN 'quota';
 WHEN SQLSTATE 'P3002' THEN RETURN 'revoked';
 END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.start_cbt_attempt(p_test_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_attempt public.user_attempts%ROWTYPE;
  v_minutes integer;
  v_now timestamptz;
BEGIN
  IF v_user IS NULL OR p_test_id IS NULL THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  -- Share-lock enrollment before creating the attempt. Revocation takes an
  -- UPDATE lock on the same row, eliminating the revoke-vs-start race.
  PERFORM 1 FROM public.education_test_enrollments AS e
  JOIN public.education_publication_requests AS r ON r.test_id = e.test_id
  WHERE e.test_id = p_test_id AND e.user_id = v_user
    AND r.status = 'approved'
  FOR SHARE OF e;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student is not enrolled in an approved test'
      USING ERRCODE = '42501';
  END IF;
  SELECT t.duration_minutes INTO v_minutes
  FROM public.tests AS t
  WHERE t.id = p_test_id AND t.is_active IS TRUE
    AND t.is_published IS TRUE
    -- Do not bypass instructor access passwords. A separately verified
    -- enrollment/password service is needed before these exams can open.
    AND NULLIF(pg_catalog.btrim(t.access_password_hash), '') IS NULL
    -- Enforced only with coordinated reviewed publication/enrollment staging.
    AND EXISTS (
      SELECT 1 FROM public.education_test_enrollments AS e
      JOIN public.education_publication_requests AS r ON r.test_id = e.test_id
      WHERE e.test_id = t.id AND e.user_id = v_user AND r.status = 'approved'
    );
  IF v_minutes IS NULL OR v_minutes NOT BETWEEN 1 AND 1440 OR
     NOT EXISTS (SELECT 1 FROM public.questions AS q WHERE q.test_id = p_test_id) THEN
    RAISE EXCEPTION 'Assessment unavailable' USING ERRCODE = '22023';
  END IF;
  SELECT a.* INTO v_attempt
  FROM public.user_attempts AS a
  WHERE a.user_id = v_user AND a.test_id = p_test_id
  FOR UPDATE OF a;
  IF FOUND THEN
    -- Compute after acquiring the lock, never before waiting for it.
    v_now := clock_timestamp();
    IF v_attempt.status IS DISTINCT FROM 'in_progress' OR
       (v_attempt.start_time IS NULL OR v_now >= v_attempt.start_time + v_minutes * INTERVAL '1 minute') THEN
      RAISE EXCEPTION 'Attempt already completed or expired' USING ERRCODE = '22023';
    END IF;
  ELSE
    -- Two simultaneous starts can both observe no existing attempt.
    -- Preserve the first committed attempt; never let the loser create a
    -- second attempt or surface a raw unique-constraint exception.
    INSERT INTO public.user_attempts (user_id, test_id, status)
    VALUES (v_user, p_test_id, 'in_progress')
    ON CONFLICT (user_id, test_id) DO NOTHING
    RETURNING * INTO v_attempt;
    IF NOT FOUND THEN
      -- READ COMMITTED obtains a fresh snapshot after ON CONFLICT waits for
      -- the competing transaction. Lock the committed winner before checking
      -- status and deadline: a completed/expired attempt cannot restart.
      SELECT a.* INTO v_attempt FROM public.user_attempts AS a
      WHERE a.user_id = v_user AND a.test_id = p_test_id
      FOR UPDATE OF a;
      v_now := clock_timestamp();
      IF NOT FOUND OR v_attempt.status IS DISTINCT FROM 'in_progress'
         OR v_attempt.start_time IS NULL
         OR v_now >= v_attempt.start_time + v_minutes * INTERVAL '1 minute' THEN
        RAISE EXCEPTION 'Attempt already completed or expired'
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'id', v_attempt.id, 'start_time', v_attempt.start_time, 'status', v_attempt.status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_cbt_attempt(p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := (SELECT auth.uid());
  v_attempt public.user_attempts%ROWTYPE;
  v_minutes integer;
  v_now timestamptz;
  v_status text;
BEGIN
  IF v_user IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT a.* INTO v_attempt
  FROM public.user_attempts AS a
  WHERE a.id = p_attempt_id AND a.user_id = v_user
  FOR UPDATE OF a;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt unavailable' USING ERRCODE = '42501';
  END IF;
  v_now := clock_timestamp();
  IF v_attempt.status IS DISTINCT FROM 'in_progress' THEN
    RETURN pg_catalog.jsonb_build_object(
      'id', v_attempt.id, 'status', v_attempt.status
    );
  END IF;
  SELECT t.duration_minutes INTO v_minutes
  FROM public.tests AS t WHERE t.id = v_attempt.test_id;
  IF v_minutes IS NULL OR v_minutes NOT BETWEEN 1 AND 1440 OR
     v_attempt.start_time IS NULL THEN
    RAISE EXCEPTION 'Invalid assessment timing' USING ERRCODE = '22023';
  END IF;
  v_status := CASE WHEN v_now >= v_attempt.start_time +
    v_minutes * INTERVAL '1 minute' THEN 'auto_submitted' ELSE 'submitted' END;
  UPDATE public.user_attempts AS a
  SET status = v_status, end_time = v_now
  WHERE a.id = p_attempt_id;
  RETURN pg_catalog.jsonb_build_object('id', p_attempt_id, 'status', v_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_check_step_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF NEW.owner_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Checklist owner does not match signed-in account' USING ERRCODE='42501';
  END IF;
  -- Serialize even concurrent browser tabs: never exceed 30 steps per task.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.task_id::text, 20261125));
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_tasks t
      JOIN public.workspace_projects p ON p.id=t.project_id AND p.owner_id=t.owner_id
    WHERE t.id=NEW.task_id AND t.owner_id=NEW.owner_id AND p.status='active'
  ) THEN
    RAISE EXCEPTION 'Checklist task is not editable by this account' USING ERRCODE='42501';
  END IF;
  SELECT count(*) INTO v_count FROM public.workspace_task_steps s
    WHERE s.task_id=NEW.task_id;
  IF v_count >= 30 THEN
    RAISE EXCEPTION 'A task supports a maximum of 30 checklist steps' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_delete_archived_project(p_project_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_status text;
  v_prefix text;
BEGIN
  IF v_owner IS NULL OR p_project_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to remove an archived Workspace project'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.status INTO v_status
  FROM public.workspace_projects p
  WHERE p.id = p_project_id AND p.owner_id = v_owner
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Workspace project not found or not owned by this account'
      USING ERRCODE = '42501';
  END IF;
  IF v_status <> 'archived' THEN
    RAISE EXCEPTION 'Archive the project before permanently deleting it'
      USING ERRCODE = '23514';
  END IF;

  -- Do not even touch task or note rows if *any* registered file or physical
  -- Storage object remains. This catches orphan/unregistered uploads too.
  v_prefix := v_owner::text || '/' || p_project_id::text || '/';
  IF EXISTS (
    SELECT 1 FROM public.workspace_items i
    WHERE i.project_id = p_project_id AND i.owner_id = v_owner
      AND i.kind = 'file'
  ) OR EXISTS (
    SELECT 1 FROM storage.objects o
    WHERE o.bucket_id = 'workspace-private'
      AND pg_catalog.left(o.name, pg_catalog.length(v_prefix)) = v_prefix
  ) THEN
    RAISE EXCEPTION
      'Project still contains private files. Restore it, remove private files through Storage, archive again and retry'
      USING ERRCODE = '23514';
  END IF;

  -- One PostgreSQL transaction. Note/link revisions cascade from items.
  -- Activity triggers record deletions; remove those and the existing ledger
  -- only when the project can be safely removed.
  DELETE FROM public.workspace_items i
    WHERE i.project_id = p_project_id AND i.owner_id = v_owner;
  DELETE FROM public.workspace_tasks t
    WHERE t.project_id = p_project_id AND t.owner_id = v_owner;
  DELETE FROM public.workspace_activity a
    WHERE a.project_id = p_project_id AND a.owner_id = v_owner;
  DELETE FROM public.workspace_projects p
    WHERE p.id = p_project_id AND p.owner_id = v_owner;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_enforce_owner_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count bigint;
  v_bytes bigint;
BEGIN
  -- Reject forged owner IDs before looking at another account's counts.
  -- Do not leak quota state across tenants through SECURITY DEFINER errors.
  IF NEW.owner_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'Workspace owner does not match authenticated user'
      USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(NEW.owner_id::text, 20261124)
  );

  IF TG_TABLE_NAME = 'workspace_projects' THEN
    SELECT count(*) INTO v_count FROM public.workspace_projects
    WHERE owner_id = NEW.owner_id;
    IF v_count >= 100 THEN
      RAISE EXCEPTION 'Workspace project limit reached (100 per account)'
        USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'workspace_tasks' THEN
    SELECT count(*) INTO v_count FROM public.workspace_tasks
    WHERE owner_id = NEW.owner_id;
    IF v_count >= 5000 THEN
      RAISE EXCEPTION 'Workspace task limit reached (5000 per account)'
        USING ERRCODE = '23514';
    END IF;
  ELSIF TG_TABLE_NAME = 'workspace_items' THEN
    SELECT count(*) INTO v_count FROM public.workspace_items
    WHERE owner_id = NEW.owner_id;
    IF v_count >= 5000 THEN
      RAISE EXCEPTION 'Workspace saved-item limit reached (5000 per account)'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.kind = 'file' THEN
      SELECT coalesce(sum(file_size), 0) INTO v_bytes
      FROM public.workspace_items
      WHERE owner_id = NEW.owner_id AND kind = 'file';
      IF v_bytes + NEW.file_size > 104857600 THEN
        RAISE EXCEPTION 'Registered Workspace file limit reached (100 MiB per account)'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    RAISE EXCEPTION 'Unsupported Workspace limit target' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_advance_checkpoint()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_session uuid;
BEGIN
  -- Batch rows have no registered field; branch before evaluating fields.
  IF TG_TABLE_NAME='workspace_import_files' THEN
    IF TG_OP <> 'UPDATE' THEN RETURN NULL; END IF;
    IF NEW.registered IS DISTINCT FROM true
      OR OLD.registered IS DISTINCT FROM false THEN
      RETURN NULL;
    END IF;
  END IF;
  v_session := NEW.session_id;
  UPDATE public.workspace_import_sessions s
  SET baseline_signature=public.workspace_import_project_signature(s.project_id),
      checkpoint_at=now()
  WHERE s.id=v_session;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_apply_batch(p_session_id uuid, p_phase text, p_batch_index integer, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_old public.workspace_import_batches%ROWTYPE;
  v_expected_index integer;
  v_digest text;
  v_total integer;
  v_steps integer := 0;
  v_result jsonb;
  v_row jsonb;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions
  WHERE id=p_session_id AND owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  PERFORM public.workspace_import_assert_clean(p_session_id,v_owner);
  IF p_phase NOT IN ('tasks','items') OR p_batch_index IS NULL
    OR p_batch_index NOT BETWEEN 0 AND 1000
    OR pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_payload) NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Invalid Workspace import batch' USING ERRCODE='23514';
  END IF;
  v_total := pg_catalog.jsonb_array_length(p_payload);
  v_digest := pg_catalog.md5(p_payload::text);
  SELECT * INTO v_old FROM public.workspace_import_batches
  WHERE session_id=p_session_id AND phase=p_phase AND batch_index=p_batch_index;
  IF FOUND THEN
    IF v_old.payload_md5 <> v_digest OR v_old.row_count <> v_total THEN
      RAISE EXCEPTION 'Import batch was previously committed with different contents'
        USING ERRCODE='23514';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'replayed',true,'rows',v_old.row_count,'steps',v_old.step_count);
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'This import was already completed' USING ERRCODE='23514';
  END IF;
  SELECT count(*) INTO v_expected_index FROM public.workspace_import_batches
    WHERE session_id=p_session_id AND phase=p_phase;
  IF p_batch_index <> v_expected_index THEN
    RAISE EXCEPTION 'Import batch out of order; resume from the last committed batch'
      USING ERRCODE='23514';
  END IF;
  IF p_phase='items' AND (SELECT coalesce(sum(row_count),0)
    FROM public.workspace_import_batches
    WHERE session_id=p_session_id AND phase='tasks') <> v_session.expected_tasks THEN
    RAISE EXCEPTION 'Restore tasks before saved items' USING ERRCODE='23514';
  END IF;
  IF p_phase='tasks' THEN
    IF (SELECT coalesce(sum(row_count),0) FROM public.workspace_import_batches
      WHERE session_id=p_session_id AND phase='tasks') + v_total > v_session.expected_tasks THEN
      RAISE EXCEPTION 'Task batch exceeds import manifest' USING ERRCODE='23514';
    END IF;
    v_result := public.workspace_restore_task_batch(v_session.project_id,p_payload);
    v_steps := (v_result->>'steps')::integer;
    IF (SELECT coalesce(sum(step_count),0) FROM public.workspace_import_batches
      WHERE session_id=p_session_id AND phase='tasks') + v_steps > v_session.expected_steps THEN
      RAISE EXCEPTION 'Checklist batch exceeds import manifest' USING ERRCODE='23514';
    END IF;
  ELSE
    IF (SELECT coalesce(sum(row_count),0) FROM public.workspace_import_batches
      WHERE session_id=p_session_id AND phase='items') + v_total > v_session.expected_items THEN
      RAISE EXCEPTION 'Saved-item batch exceeds import manifest' USING ERRCODE='23514';
    END IF;
    FOR v_row IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload) LOOP
      IF pg_catalog.jsonb_typeof(v_row) <> 'object'
        OR (v_row->>'kind') NOT IN ('note','link')
        OR pg_catalog.jsonb_typeof(v_row->'title') <> 'string'
        OR ((v_row->>'kind')='note' AND pg_catalog.jsonb_typeof(v_row->'note_text') <> 'string')
        OR ((v_row->>'kind')='link' AND pg_catalog.jsonb_typeof(v_row->'target_url') <> 'string') THEN
        RAISE EXCEPTION 'Import contains malformed saved item' USING ERRCODE='23514';
      END IF;
      INSERT INTO public.workspace_items(owner_id,project_id,kind,title,note_text,target_url)
      VALUES(v_owner,v_session.project_id,v_row->>'kind',
        v_row->>'title',v_row->>'note_text',v_row->>'target_url');
    END LOOP;
  END IF;
  INSERT INTO public.workspace_import_batches(
    session_id,phase,batch_index,payload_md5,row_count,step_count)
  VALUES(p_session_id,p_phase,p_batch_index,v_digest,v_total,v_steps);
  UPDATE public.workspace_import_sessions SET updated_at=now() WHERE id=p_session_id;
  RETURN pg_catalog.jsonb_build_object('replayed',false,'rows',v_total,'steps',v_steps);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_assert_clean(p_session_id uuid, p_owner_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_session public.workspace_import_sessions%ROWTYPE;
BEGIN
  IF p_owner_id IS NULL OR p_owner_id IS DISTINCT FROM (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'No signed-in owner for Workspace import' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_session FROM public.workspace_import_sessions s
    WHERE s.id=p_session_id AND s.owner_id=p_owner_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import not found or not owned' USING ERRCODE='42501';
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'This import is protected, sealed or completed; review it before resuming'
      USING ERRCODE='23514';
  END IF;
  IF v_session.baseline_signature IS NULL OR
    v_session.baseline_signature IS DISTINCT FROM
      public.workspace_import_project_signature(v_session.project_id) THEN
    RAISE EXCEPTION
      'Import content has changed since its last server checkpoint. Preserve and inspect existing work before resuming'
      USING ERRCODE='23514';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_begin(p_source_sha256 text, p_source_version integer, p_project_name text, p_description text, p_expected_tasks integer, p_expected_steps integer, p_expected_items integer, p_expected_files integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_project_id uuid;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Sign in to resume a private Workspace import' USING ERRCODE='42501';
  END IF;
  IF p_source_sha256 IS NULL OR p_source_sha256 !~ '^[0-9a-f]{64}$'
    OR p_source_version NOT IN (1,2,3)
    OR p_project_name IS NULL OR char_length(btrim(p_project_name)) NOT BETWEEN 1 AND 120
    OR p_description IS NULL OR char_length(p_description) > 2000
    OR p_expected_tasks IS NULL OR p_expected_tasks NOT BETWEEN 0 AND 1000
    OR p_expected_steps IS NULL OR p_expected_steps NOT BETWEEN 0 AND 30000
    OR p_expected_items IS NULL OR p_expected_items NOT BETWEEN 0 AND 1000
    OR p_expected_files IS NULL OR p_expected_files NOT BETWEEN 0 AND 8
    OR (p_source_version < 3 AND p_expected_steps <> 0)
    OR (p_source_version = 1 AND p_expected_files <> 0) THEN
    RAISE EXCEPTION 'Invalid Workspace import manifest' USING ERRCODE='23514';
  END IF;
  -- Two tabs with same archive cannot create two projects concurrently.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner::text || ':' || p_source_sha256, 20261129));
  SELECT * INTO v_session FROM public.workspace_import_sessions
  WHERE owner_id=v_owner AND source_sha256=p_source_sha256 FOR UPDATE;
  IF FOUND THEN
    IF v_session.source_version <> p_source_version
      OR v_session.expected_tasks <> p_expected_tasks
      OR v_session.expected_steps <> p_expected_steps
      OR v_session.expected_items <> p_expected_items
      OR v_session.expected_files <> p_expected_files THEN
      RAISE EXCEPTION 'This archive fingerprint already has a different restore manifest'
        USING ERRCODE='23514';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'session_id',v_session.id,'project_id',v_session.project_id,
      'status',v_session.status,'reused',true);
  END IF;

  INSERT INTO public.workspace_projects(owner_id,name,description)
    VALUES(v_owner,btrim(p_project_name),p_description) RETURNING id INTO v_project_id;
  INSERT INTO public.workspace_import_sessions(
    owner_id, project_id, source_sha256, source_version,
    expected_tasks,expected_steps,expected_items,expected_files
  ) VALUES (
    v_owner,v_project_id,p_source_sha256,p_source_version,
    p_expected_tasks,p_expected_steps,p_expected_items,p_expected_files
  ) RETURNING * INTO v_session;
  RETURN pg_catalog.jsonb_build_object(
    'session_id',v_session.id,'project_id',v_session.project_id,
    'status',v_session.status,'reused',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_cancel_discard(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions s
    WHERE s.id=p_session_id AND s.owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  IF v_session.status='active' THEN RETURN true; END IF;
  IF v_session.status<>'discarding' THEN
    RAISE EXCEPTION 'Completed imports cannot be unsealed' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM public.workspace_projects p
    WHERE p.id=v_session.project_id AND p.owner_id=v_owner
      AND p.status='archived' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The sealed import project is not archived; inspect it manually'
      USING ERRCODE='23514';
  END IF;
  UPDATE public.workspace_projects SET status='active'
    WHERE id=v_session.project_id AND owner_id=v_owner;
  UPDATE public.workspace_import_sessions SET status='active',updated_at=now()
    WHERE id=p_session_id;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_claim_file(p_session_id uuid, p_file_index integer, p_title text, p_size_bytes bigint, p_mime_type text, p_sha256 text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_file public.workspace_import_files%ROWTYPE;
  v_path text;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions
  WHERE id=p_session_id AND owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  PERFORM public.workspace_import_assert_clean(p_session_id,v_owner);
  IF p_file_index IS NULL OR p_file_index NOT BETWEEN 0 AND 7
    OR p_file_index >= v_session.expected_files OR p_title IS NULL
    OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 160
    OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 5242880
    OR p_mime_type NOT IN (
      'application/pdf','image/png','image/jpeg','image/webp',
      'text/plain','text/csv','application/json')
    OR p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid private import file manifest' USING ERRCODE='23514';
  END IF;
  SELECT * INTO v_file FROM public.workspace_import_files
    WHERE session_id=p_session_id AND file_index=p_file_index;
  IF FOUND THEN
    IF v_file.title <> p_title OR v_file.size_bytes <> p_size_bytes
      OR v_file.mime_type <> p_mime_type OR v_file.sha256 <> p_sha256 THEN
      RAISE EXCEPTION 'Previously claimed file has a different manifest' USING ERRCODE='23514';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'storage_path',v_file.storage_path,'registered',v_file.registered);
  END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Completed imports cannot claim new files' USING ERRCODE='23514';
  END IF;
  IF (SELECT coalesce(sum(row_count),0) FROM public.workspace_import_batches
    WHERE session_id=p_session_id AND phase='tasks') <> v_session.expected_tasks
    OR (SELECT coalesce(sum(row_count),0) FROM public.workspace_import_batches
    WHERE session_id=p_session_id AND phase='items') <> v_session.expected_items THEN
    RAISE EXCEPTION 'Restore tasks and saved items before files' USING ERRCODE='23514';
  END IF;
  v_path := v_owner::text || '/' || v_session.project_id::text || '/' ||
    v_session.id::text || '-import-' || p_file_index::text || '-' ||
    pg_catalog.left(pg_catalog.regexp_replace(
      p_title, '[^A-Za-z0-9._-]', '_', 'g'), 70);
  INSERT INTO public.workspace_import_files(
    session_id,file_index,title,size_bytes,mime_type,sha256,storage_path)
  VALUES(p_session_id,p_file_index,p_title,p_size_bytes,p_mime_type,p_sha256,v_path);
  RETURN pg_catalog.jsonb_build_object(
    'storage_path',v_path,'registered',false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_finalize_discard(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_prefix text;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions s
    WHERE s.id=p_session_id AND s.owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  IF v_session.status<>'discarding' THEN
    RAISE EXCEPTION 'Prepare empty import disposal first' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM public.workspace_projects p
    WHERE p.id=v_session.project_id AND p.owner_id=v_owner AND p.status='archived'
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Discard project is no longer safely archived' USING ERRCODE='23514';
  END IF;
  v_prefix := v_owner::text || '/' || v_session.project_id::text || '/';
  IF EXISTS(SELECT 1 FROM public.workspace_tasks t
      WHERE t.owner_id=v_owner AND t.project_id=v_session.project_id)
    OR EXISTS(SELECT 1 FROM public.workspace_items i
      WHERE i.owner_id=v_owner AND i.project_id=v_session.project_id)
    OR EXISTS(SELECT 1 FROM storage.objects o
      WHERE o.bucket_id='workspace-private'
        AND pg_catalog.left(o.name,pg_catalog.length(v_prefix))=v_prefix) THEN
    RAISE EXCEPTION 'Discard refused: the private project contains work or Storage objects'
      USING ERRCODE='23514';
  END IF;
  IF public.workspace_delete_archived_project(v_session.project_id)
    IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Project deletion could not be confirmed' USING ERRCODE='23514';
  END IF;
  -- The session + batch/file receipts cascade from the deleted project.
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_finish(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_tasks bigint;
  v_steps bigint;
  v_items bigint;
  v_files bigint;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions
    WHERE id=p_session_id AND owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  IF v_session.status='complete' THEN RETURN true; END IF;
  PERFORM public.workspace_import_assert_clean(p_session_id,v_owner);
  SELECT coalesce(sum(row_count),0),coalesce(sum(step_count),0) INTO v_tasks,v_steps
    FROM public.workspace_import_batches WHERE session_id=p_session_id AND phase='tasks';
  SELECT coalesce(sum(row_count),0) INTO v_items
    FROM public.workspace_import_batches WHERE session_id=p_session_id AND phase='items';
  SELECT count(*) INTO v_files FROM public.workspace_import_files
    WHERE session_id=p_session_id AND registered;
  IF v_tasks <> v_session.expected_tasks OR v_steps <> v_session.expected_steps
    OR v_items <> v_session.expected_items OR v_files <> v_session.expected_files THEN
    RAISE EXCEPTION 'Import is incomplete; resume remaining batches and files'
      USING ERRCODE='23514';
  END IF;
  UPDATE public.workspace_import_sessions SET status='complete',updated_at=now()
    WHERE id=p_session_id;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_inspect(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_project public.workspace_projects%ROWTYPE;
  v_prefix text;
  v_reported_tasks bigint;
  v_reported_steps bigint;
  v_reported_items bigint;
  v_registered bigint;
  v_actual_tasks bigint;
  v_actual_steps bigint;
  v_actual_items bigint;
  v_storage_objects bigint;
  v_claims bigint;
  v_unregistered_uploads bigint;
  v_missing_registered bigint;
  v_unclaimed_objects bigint;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions s
  WHERE s.id=p_session_id AND s.owner_id=v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned by this account'
      USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_project FROM public.workspace_projects p
    WHERE p.id=v_session.project_id AND p.owner_id=v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Owned import project is unavailable' USING ERRCODE='42501';
  END IF;

  v_prefix := v_owner::text || '/' || v_session.project_id::text || '/';
  SELECT coalesce(sum(b.row_count),0),coalesce(sum(b.step_count),0)
    INTO v_reported_tasks,v_reported_steps FROM public.workspace_import_batches b
    WHERE b.session_id=p_session_id AND b.phase='tasks';
  SELECT coalesce(sum(b.row_count),0) INTO v_reported_items
    FROM public.workspace_import_batches b
    WHERE b.session_id=p_session_id AND b.phase='items';
  SELECT count(*) INTO v_registered FROM public.workspace_import_files f
    WHERE f.session_id=p_session_id AND f.registered;
  SELECT count(*) INTO v_actual_tasks FROM public.workspace_tasks t
    WHERE t.owner_id=v_owner AND t.project_id=v_session.project_id;
  SELECT count(*) INTO v_actual_steps FROM public.workspace_task_steps s
    JOIN public.workspace_tasks t ON t.id=s.task_id
    WHERE t.owner_id=v_owner AND t.project_id=v_session.project_id;
  SELECT count(*) INTO v_actual_items FROM public.workspace_items i
    WHERE i.owner_id=v_owner AND i.project_id=v_session.project_id;
  SELECT count(*) INTO v_storage_objects FROM storage.objects o
    WHERE o.bucket_id='workspace-private'
      AND pg_catalog.left(o.name,pg_catalog.length(v_prefix))=v_prefix;
  SELECT count(*) INTO v_claims FROM public.workspace_import_files f
    WHERE f.session_id=p_session_id;
  SELECT count(*) INTO v_unregistered_uploads FROM public.workspace_import_files f
    JOIN storage.objects o ON o.bucket_id='workspace-private' AND o.name=f.storage_path
    WHERE f.session_id=p_session_id AND NOT f.registered;
  SELECT count(*) INTO v_missing_registered FROM public.workspace_import_files f
    WHERE f.session_id=p_session_id AND f.registered
    AND NOT EXISTS(
      SELECT 1 FROM storage.objects o WHERE o.bucket_id='workspace-private'
        AND o.name=f.storage_path
    );
  SELECT count(*) INTO v_unclaimed_objects FROM storage.objects o
    WHERE o.bucket_id='workspace-private'
      AND pg_catalog.left(o.name,pg_catalog.length(v_prefix))=v_prefix
      AND NOT EXISTS (
        SELECT 1 FROM public.workspace_import_files f
        WHERE f.session_id=p_session_id AND f.storage_path=o.name
      );

  RETURN pg_catalog.jsonb_build_object(
    'session_id',v_session.id,'project_id',v_session.project_id,
    'project_name',v_project.name,'project_status',v_project.status,
    'status',v_session.status,'source_version',v_session.source_version,
    'expected_tasks',v_session.expected_tasks,'expected_steps',v_session.expected_steps,
    'expected_items',v_session.expected_items,'expected_files',v_session.expected_files,
    'committed_tasks',v_reported_tasks,'committed_steps',v_reported_steps,
    'committed_items',v_reported_items,'committed_files',v_registered,
    'actual_tasks',v_actual_tasks,'actual_steps',v_actual_steps,
    'actual_items',v_actual_items,'stored_objects',v_storage_objects,
    'file_claims',v_claims,'pending_uploads',v_unregistered_uploads,
    'missing_registered_files',v_missing_registered,'unclaimed_objects',v_unclaimed_objects,
    'receipt_counts_match',
      (v_actual_tasks=v_reported_tasks
        AND v_actual_steps=v_reported_steps
        AND v_actual_items=v_reported_items+v_registered),
    'can_prepare_discard',
      (v_session.status='active' AND v_project.status='active'
        AND v_actual_tasks=0 AND v_actual_steps=0 AND v_actual_items=0
        AND v_storage_objects=0 AND v_claims=0),
    'can_finalize_discard',
      (v_session.status='discarding' AND v_project.status='archived'
        AND v_actual_tasks=0 AND v_actual_steps=0 AND v_actual_items=0
        AND v_storage_objects=0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_integrity(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions s
    WHERE s.id=p_session_id AND s.owner_id=v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recovery session not found or not owned' USING ERRCODE='42501';
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'session_id',v_session.id,'status',v_session.status,
    'project_id',v_session.project_id,'held_at',v_session.held_at,
    'hold_reason',v_session.hold_reason,
    'checkpoint_at',v_session.checkpoint_at,
    'baseline_known',v_session.baseline_signature IS NOT NULL,
    'content_matches',v_session.baseline_signature IS NOT NULL AND
      v_session.baseline_signature=
        public.workspace_import_project_signature(v_session.project_id)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_prepare_discard(p_session_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_prefix text;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions s
    WHERE s.id=p_session_id AND s.owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  IF v_session.status='discarding' THEN RETURN true; END IF;
  IF v_session.status<>'active' THEN
    RAISE EXCEPTION 'Only unfinished imports may be discarded' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM public.workspace_projects p
    WHERE p.id=v_session.project_id AND p.owner_id=v_owner AND p.status='active'
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restore the owned project before preparing disposal' USING ERRCODE='23514';
  END IF;

  v_prefix := v_owner::text || '/' || v_session.project_id::text || '/';
  IF EXISTS(SELECT 1 FROM public.workspace_tasks t
      WHERE t.owner_id=v_owner AND t.project_id=v_session.project_id)
    OR EXISTS(SELECT 1 FROM public.workspace_items i
      WHERE i.owner_id=v_owner AND i.project_id=v_session.project_id)
    OR EXISTS(SELECT 1 FROM public.workspace_import_files f
      WHERE f.session_id=p_session_id)
    OR EXISTS(SELECT 1 FROM storage.objects o
      WHERE o.bucket_id='workspace-private'
        AND pg_catalog.left(o.name,pg_catalog.length(v_prefix))=v_prefix) THEN
    RAISE EXCEPTION
      'Import project has data or file claims. Recover it or manually clear ALL data/files before discarding'
      USING ERRCODE='23514';
  END IF;

  UPDATE public.workspace_projects SET status='archived'
    WHERE id=v_session.project_id AND owner_id=v_owner;
  UPDATE public.workspace_import_sessions SET status='discarding',updated_at=now()
    WHERE id=p_session_id;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_project_signature(p_project_id uuid)
 RETURNS text
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.md5(
    COALESCE((
      SELECT pg_catalog.jsonb_build_array(
        p.name,p.description,p.status,p.pinned
      )::text FROM public.workspace_projects p WHERE p.id=p_project_id
    ),'[]')
    || E'\n' || COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_array(
          t.id,t.title,t.details,t.status,t.priority,t.due_on,
          t.completed_at,t.updated_at
        ) ORDER BY t.id
      )::text FROM public.workspace_tasks t WHERE t.project_id=p_project_id
    ),'[]')
    || E'\n' || COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_array(
          s.id,s.task_id,s.title,s.done,s.updated_at
        ) ORDER BY s.id
      )::text FROM public.workspace_task_steps s
        JOIN public.workspace_tasks t ON t.id=s.task_id
        WHERE t.project_id=p_project_id
    ),'[]')
    || E'\n' || COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_array(
          i.id,i.kind,i.title,i.note_text,i.target_url,i.storage_path,
          i.file_size,i.mime_type,i.revision,i.updated_at
        ) ORDER BY i.id
      )::text FROM public.workspace_items i WHERE i.project_id=p_project_id
    ),'[]')
  );
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_register_file(p_session_id uuid, p_file_index integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_file public.workspace_import_files%ROWTYPE;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions
    WHERE id=p_session_id AND owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  PERFORM public.workspace_import_assert_clean(p_session_id,v_owner);
  SELECT * INTO v_file FROM public.workspace_import_files
    WHERE session_id=p_session_id AND file_index=p_file_index;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Private import file was not claimed' USING ERRCODE='23514';
  END IF;
  IF v_file.registered THEN RETURN true; END IF;
  IF v_session.status <> 'active' THEN
    RAISE EXCEPTION 'Cannot register file in completed import' USING ERRCODE='23514';
  END IF;
  -- The existing workspace_verify_file_upload trigger checks actual Storage
  -- metadata size and MIME. A missing file fails without altering the claim.
  INSERT INTO public.workspace_items(
    owner_id,project_id,kind,title,file_size,mime_type,storage_path
  ) VALUES(
    v_owner,v_session.project_id,'file',v_file.title,
    v_file.size_bytes,v_file.mime_type,v_file.storage_path
  );
  UPDATE public.workspace_import_files SET registered=true
    WHERE session_id=p_session_id AND file_index=p_file_index;
  UPDATE public.workspace_import_sessions SET updated_at=now() WHERE id=p_session_id;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_set_hold(p_session_id uuid, p_hold boolean, p_reason text DEFAULT ''::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions s
    WHERE s.id=p_session_id AND s.owner_id=v_owner FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recovery session not found or not owned' USING ERRCODE='42501';
  END IF;
  IF p_hold IS NULL OR p_reason IS NULL OR char_length(p_reason)>300 THEN
    RAISE EXCEPTION 'Invalid protected recovery operation' USING ERRCODE='23514';
  END IF;
  IF v_session.status NOT IN('active','held') THEN
    RAISE EXCEPTION 'Only unfinished, unsealed imports support a recovery hold'
      USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM public.workspace_projects p
    WHERE p.id=v_session.project_id AND p.owner_id=v_owner AND p.status='active'
    FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recovery project is not editable by this account'
      USING ERRCODE='42501';
  END IF;
  IF p_hold THEN
    UPDATE public.workspace_import_sessions
    SET status='held',held_at=COALESCE(held_at,now()),
        hold_reason=pg_catalog.left(pg_catalog.btrim(p_reason),300),
        updated_at=now()
    WHERE id=p_session_id;
  ELSE
    IF v_session.baseline_signature IS NULL OR
      v_session.baseline_signature IS DISTINCT FROM
        public.workspace_import_project_signature(v_session.project_id) THEN
      RAISE EXCEPTION
        'Project work changed during recovery hold; keep it protected and export a checkpoint before attempting another restore'
        USING ERRCODE='23514';
    END IF;
    UPDATE public.workspace_import_sessions
    SET status='active',held_at=NULL,hold_reason='',updated_at=now()
    WHERE id=p_session_id;
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_set_initial_checkpoint()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  UPDATE public.workspace_import_sessions s
  SET baseline_signature=public.workspace_import_project_signature(NEW.project_id),
      checkpoint_at=now()
  WHERE s.id=NEW.id;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_status_transition_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF (OLD.status='discarding' AND NEW.status NOT IN('discarding','active'))
    OR (OLD.status='complete' AND NEW.status<>'complete')
    OR (OLD.status='held' AND NEW.status NOT IN('held','active'))
    OR (OLD.status='active' AND NEW.status NOT IN('active','held','discarding','complete')) THEN
    RAISE EXCEPTION 'Invalid Workspace import recovery status transition'
      USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_import_status(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_session public.workspace_import_sessions%ROWTYPE;
  v_tasks bigint;
  v_steps bigint;
  v_items bigint;
  v_files bigint;
BEGIN
  SELECT * INTO v_session FROM public.workspace_import_sessions
  WHERE id=p_session_id AND owner_id=v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Import session not found or not owned' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(sum(row_count),0),coalesce(sum(step_count),0) INTO v_tasks,v_steps
    FROM public.workspace_import_batches WHERE session_id=p_session_id AND phase='tasks';
  SELECT coalesce(sum(row_count),0) INTO v_items
    FROM public.workspace_import_batches WHERE session_id=p_session_id AND phase='items';
  SELECT count(*) INTO v_files FROM public.workspace_import_files
    WHERE session_id=p_session_id AND registered;
  RETURN pg_catalog.jsonb_build_object(
    'session_id',v_session.id,'project_id',v_session.project_id,
    'status',v_session.status,'tasks',v_tasks,'steps',v_steps,
    'items',v_items,'files',v_files,
    'expected_tasks',v_session.expected_tasks,'expected_steps',v_session.expected_steps,
    'expected_items',v_session.expected_items,'expected_files',v_session.expected_files);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_project_archive_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.status = 'archived' AND (
    NEW.name IS DISTINCT FROM OLD.name
    OR NEW.description IS DISTINCT FROM OLD.description
  ) THEN
    RAISE EXCEPTION 'Restore an archived project before editing its details'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_reconciliation_record(p_source_session_id uuid, p_source_sha256 text, p_snapshot_sha256 text, p_archive_sha256 text, p_payload_sha256 text, p_source_tasks integer, p_current_tasks integer, p_source_items integer, p_current_items integer, p_checklist_steps integer, p_excluded_files integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_source public.workspace_import_sessions%ROWTYPE;
  v_existing public.workspace_reconciliation_receipts%ROWTYPE;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Sign in to prepare private reconciliation history'
      USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_source FROM public.workspace_import_sessions s
    WHERE s.id=p_source_session_id AND s.owner_id=v_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original import session not found or not owned'
      USING ERRCODE='42501';
  END IF;
  IF p_source_sha256 IS NULL OR p_source_sha256 <> v_source.source_sha256
    OR p_snapshot_sha256 IS NULL OR p_snapshot_sha256 !~ '^[a-f0-9]{64}$'
    OR p_archive_sha256 IS NULL OR p_archive_sha256 !~ '^[a-f0-9]{64}$'
    OR p_payload_sha256 IS NULL OR p_payload_sha256 !~ '^[a-f0-9]{64}$'
    OR p_source_tasks IS NULL OR p_source_tasks NOT BETWEEN 0 AND 1000
    OR p_current_tasks IS NULL OR p_current_tasks NOT BETWEEN 0 AND 1000
    OR p_source_items IS NULL OR p_source_items NOT BETWEEN 0 AND 1000
    OR p_current_items IS NULL OR p_current_items NOT BETWEEN 0 AND 1000
    OR p_checklist_steps IS NULL OR p_checklist_steps NOT BETWEEN 0 AND 30000
    OR p_excluded_files IS NULL OR p_excluded_files NOT BETWEEN 0 AND 2000
    OR p_source_tasks+p_current_tasks > 1000
    OR p_source_items+p_current_items > 1000
    OR p_source_tasks+p_current_tasks+p_source_items+p_current_items < 1
    OR p_checklist_steps > (p_source_tasks+p_current_tasks)*30 THEN
    RAISE EXCEPTION 'Reconciliation receipt contains invalid or unowned metadata'
      USING ERRCODE='23514';
  END IF;
  -- Serialize same archive hash across tabs and cap journal growth per owner.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner::text||':'||p_archive_sha256,20261123));
  SELECT * INTO v_existing FROM public.workspace_reconciliation_receipts
    WHERE owner_id=v_owner AND archive_sha256=p_archive_sha256 FOR UPDATE;
  IF FOUND THEN
    IF v_existing.source_session_id<>p_source_session_id
      OR v_existing.source_sha256<>p_source_sha256
      OR v_existing.snapshot_sha256<>p_snapshot_sha256
      OR v_existing.payload_sha256<>p_payload_sha256
      OR v_existing.source_tasks<>p_source_tasks
      OR v_existing.current_tasks<>p_current_tasks
      OR v_existing.source_items<>p_source_items
      OR v_existing.current_items<>p_current_items
      OR v_existing.checklist_steps<>p_checklist_steps
      OR v_existing.excluded_files<>p_excluded_files THEN
      RAISE EXCEPTION 'The same archive fingerprint has conflicting preparation metadata'
        USING ERRCODE='23514';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'receipt_id',v_existing.id,'project_id',v_existing.source_project_id,
      'reused',true,'event_type',v_existing.event_type);
  END IF;
  IF (SELECT count(*) FROM public.workspace_reconciliation_receipts
      WHERE owner_id=v_owner) >= 1000 THEN
    RAISE EXCEPTION 'Private recovery history is full (1,000 preparation receipts)'
      USING ERRCODE='23514';
  END IF;
  INSERT INTO public.workspace_reconciliation_receipts(
    owner_id,source_session_id,source_project_id,source_sha256,
    snapshot_sha256,archive_sha256,payload_sha256,
    source_tasks,current_tasks,source_items,current_items,
    checklist_steps,excluded_files
  ) VALUES (
    v_owner,p_source_session_id,v_source.project_id,p_source_sha256,
    p_snapshot_sha256,p_archive_sha256,p_payload_sha256,
    p_source_tasks,p_current_tasks,p_source_items,p_current_items,
    p_checklist_steps,p_excluded_files
  ) RETURNING * INTO v_existing;
  RETURN pg_catalog.jsonb_build_object(
    'receipt_id',v_existing.id,'project_id',v_existing.source_project_id,
    'reused',false,'event_type',v_existing.event_type);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_record_activity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_action text;
  v_owner uuid;
  v_project uuid;
  v_entity uuid;
BEGIN
  v_action := CASE
    WHEN TG_TABLE_NAME = 'workspace_projects' THEN 'project_'
    WHEN TG_TABLE_NAME = 'workspace_tasks' THEN 'task_'
    ELSE 'item_'
  END || CASE WHEN TG_OP = 'INSERT' THEN 'created'
    WHEN TG_OP = 'UPDATE' THEN 'updated' ELSE 'deleted' END;
  v_owner := CASE WHEN TG_OP = 'DELETE' THEN OLD.owner_id ELSE NEW.owner_id END;
  v_entity := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  -- Project rows have no project_id column. Separate branches so PL/pgSQL
  -- never attempts to resolve a missing record field on project INSERT/UPDATE.
  IF TG_TABLE_NAME = 'workspace_projects' THEN
    v_project := v_entity;
  ELSIF TG_OP = 'DELETE' THEN
    v_project := OLD.project_id;
  ELSE
    v_project := NEW.project_id;
  END IF;
  INSERT INTO public.workspace_activity(owner_id, project_id, entity_id, event_type)
    VALUES (v_owner, v_project, v_entity, v_action);
  -- AFTER triggers ignore the return value.
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_restore_task_batch(p_project_id uuid, p_tasks jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_owner uuid := (SELECT auth.uid());
  v_task jsonb;
  v_step jsonb;
  v_task_id uuid;
  v_count integer := 0;
  v_steps integer := 0;
  v_due date;
BEGIN
  IF v_owner IS NULL OR p_project_id IS NULL THEN
    RAISE EXCEPTION 'Sign in and choose a private Workspace project'
      USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.jsonb_typeof(p_tasks) IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_tasks) NOT BETWEEN 1 AND 25 THEN
    RAISE EXCEPTION 'Restore batches must contain 1 to 25 tasks'
      USING ERRCODE = '23514';
  END IF;

  -- Lock the owned, active project against concurrent archiving/deletion.
  -- Never trust owner, task ID, project ID or Storage paths supplied by JSON.
  PERFORM 1 FROM public.workspace_projects p
    WHERE p.id = p_project_id AND p.owner_id = v_owner
      AND p.status = 'active' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Restore requires an owned, active Workspace project'
      USING ERRCODE = '42501';
  END IF;

  FOR v_task IN SELECT value FROM pg_catalog.jsonb_array_elements(p_tasks)
  LOOP
    IF pg_catalog.jsonb_typeof(v_task) IS DISTINCT FROM 'object'
      OR pg_catalog.jsonb_typeof(v_task->'title') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(v_task->'status') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(v_task->'priority') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(v_task->'details') IS DISTINCT FROM 'string'
      OR (v_task ? 'due_on' AND v_task->'due_on' <> 'null'::jsonb
        AND pg_catalog.jsonb_typeof(v_task->'due_on') IS DISTINCT FROM 'string')
      OR pg_catalog.jsonb_typeof(v_task->'checklist') IS DISTINCT FROM 'array'
      OR pg_catalog.jsonb_array_length(v_task->'checklist') > 30 THEN
      RAISE EXCEPTION 'Restore contains invalid task fields or checklist count'
        USING ERRCODE = '23514';
    END IF;

    v_due := NULLIF(v_task->>'due_on', '')::date;
    INSERT INTO public.workspace_tasks(
      project_id, owner_id, title, details, status, priority, due_on
    ) VALUES (
      p_project_id, v_owner, v_task->>'title', v_task->>'details',
      v_task->>'status', v_task->>'priority', v_due
    ) RETURNING id INTO v_task_id;
    v_count := v_count + 1;

    FOR v_step IN SELECT value FROM pg_catalog.jsonb_array_elements(v_task->'checklist')
    LOOP
      IF pg_catalog.jsonb_typeof(v_step) IS DISTINCT FROM 'object'
        OR pg_catalog.jsonb_typeof(v_step->'title') IS DISTINCT FROM 'string'
        OR pg_catalog.jsonb_typeof(v_step->'done') IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION 'Restore checklist step has an invalid title or completion state'
          USING ERRCODE = '23514';
      END IF;
      INSERT INTO public.workspace_task_steps(
        task_id, owner_id, title, done
      ) VALUES (
        v_task_id, v_owner, v_step->>'title', (v_step->>'done')::boolean
      );
      v_steps := v_steps + 1;
    END LOOP;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('tasks', v_count, 'steps', v_steps);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_save_item_revision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF OLD.kind NOT IN ('note', 'link') OR NEW.kind IS DISTINCT FROM OLD.kind
    OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
    OR NEW.project_id IS DISTINCT FROM OLD.project_id
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.storage_path IS DISTINCT FROM OLD.storage_path
    OR NEW.file_size IS DISTINCT FROM OLD.file_size
    OR NEW.mime_type IS DISTINCT FROM OLD.mime_type THEN
    RAISE EXCEPTION 'Only owned note and link content may be revised' USING ERRCODE = '42501';
  END IF;

  IF ROW(NEW.title, NEW.note_text, NEW.target_url)
    IS NOT DISTINCT FROM ROW(OLD.title, OLD.note_text, OLD.target_url) THEN
    RETURN NULL; -- no-op: no new revision or synthetic audit event
  END IF;

  INSERT INTO public.workspace_item_revisions (
    item_id, owner_id, project_id, revision, kind, title, note_text, target_url
  ) VALUES (
    OLD.id, OLD.owner_id, OLD.project_id, OLD.revision,
    OLD.kind, OLD.title, OLD.note_text, OLD.target_url
  );
  NEW.revision := OLD.revision + 1;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_task_completion_clock()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() ELSE NULL END;
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.completed_at := CASE WHEN NEW.status = 'done' THEN now() ELSE NULL END;
  ELSE
    NEW.completed_at := OLD.completed_at;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_accept_invite(p_token text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=(SELECT auth.uid());
  v_invite public.workspace_team_invites%ROWTYPE;
  v_space public.workspace_team_spaces%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to accept a team invitation' USING ERRCODE='42501';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid team invitation token' USING ERRCODE='23514';
  END IF;
  SELECT * INTO v_invite FROM public.workspace_team_invites
    WHERE token_hash=pg_catalog.md5(p_token) FOR UPDATE;
  IF NOT FOUND OR v_invite.revoked_at IS NOT NULL
    OR v_invite.expires_at<=now()
    OR (v_invite.consumed_by IS NOT NULL AND v_invite.consumed_by<>v_actor) THEN
    RAISE EXCEPTION 'Invitation expired, revoked, used or invalid'
      USING ERRCODE='23514';
  END IF;
  -- Lock the team row to serialize member caps against removal/inviting.
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=v_invite.space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'The invited team is no longer active'
      USING ERRCODE='23514';
  END IF;
  IF v_invite.consumed_by=v_actor THEN
    IF NOT EXISTS(SELECT 1 FROM public.workspace_team_members
      WHERE space_id=v_space.id AND user_id=v_actor) THEN
      RAISE EXCEPTION 'Your team membership was removed' USING ERRCODE='23514';
    END IF;
    RETURN v_space.id;
  END IF;
  IF EXISTS(SELECT 1 FROM public.workspace_team_members
    WHERE space_id=v_space.id AND user_id=v_actor) THEN
    RAISE EXCEPTION 'Already a member; invitation was not consumed'
      USING ERRCODE='23514';
  END IF;
  IF (SELECT count(*) FROM public.workspace_team_members
      WHERE space_id=v_space.id)>=20 THEN
    RAISE EXCEPTION 'Maximum 20 members per team' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.workspace_team_members(space_id,user_id,role)
    VALUES(v_space.id,v_actor,v_invite.role);
  UPDATE public.workspace_team_invites
    SET consumed_by=v_actor,consumed_at=now() WHERE id=v_invite.id;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(v_space.id,v_actor,v_actor,'member_joined');
  RETURN v_space.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_add_step(p_space_id uuid, p_task_id uuid, p_title text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_space public.workspace_team_spaces%ROWTYPE; v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in to edit team steps' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Team is archived or missing' USING ERRCODE='23514';
  END IF;
  IF COALESCE(public.workspace_team_role(p_space_id),'') NOT IN('owner','editor') THEN
    RAISE EXCEPTION 'Only team editors can add checklist steps' USING ERRCODE='42501';
  END IF;
  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 180
    OR NOT EXISTS(SELECT 1 FROM public.workspace_team_tasks t
      WHERE id=p_task_id AND t.space_id=p_space_id) THEN
    RAISE EXCEPTION 'Invalid checklist step or team task' USING ERRCODE='23514';
  END IF;
  IF (SELECT count(*) FROM public.workspace_team_task_steps WHERE task_id=p_task_id)>=30 THEN
    RAISE EXCEPTION 'Maximum 30 checklist steps per task' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.workspace_team_task_steps(space_id,task_id,created_by,title)
    VALUES(p_space_id,p_task_id,v_actor,btrim(p_title)) RETURNING id INTO v_id;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,p_task_id,'step_added');
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_assignment_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid());
BEGIN
  IF NEW.assignee_id IS DISTINCT FROM OLD.assignee_id AND v_actor IS NOT NULL THEN
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(NEW.space_id,v_actor,NEW.id,
      CASE WHEN NEW.assignee_id IS NULL THEN 'task_unassigned'
           ELSE 'task_assigned' END);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_check_step(p_space_id uuid, p_step_id uuid, p_done boolean, p_expected_updated_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_space public.workspace_team_spaces%ROWTYPE;
  v_step public.workspace_team_task_steps%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in to complete steps' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Team is archived or missing' USING ERRCODE='23514';
  END IF;
  IF COALESCE(public.workspace_team_role(p_space_id),'') NOT IN('owner','editor') THEN
    RAISE EXCEPTION 'Only team editors can complete steps' USING ERRCODE='42501';
  END IF;
  IF p_done IS NULL OR p_expected_updated_at IS NULL THEN
    RAISE EXCEPTION 'Step update needs an expected version and explicit state' USING ERRCODE='23514';
  END IF;
  SELECT * INTO v_step FROM public.workspace_team_task_steps
    WHERE id=p_step_id AND space_id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_step.updated_at<>p_expected_updated_at THEN
    RAISE EXCEPTION 'Step changed since review; reload before editing' USING ERRCODE='23514';
  END IF;
  IF v_step.done IS DISTINCT FROM p_done THEN
    UPDATE public.workspace_team_task_steps
      SET done=p_done,done_by=CASE WHEN p_done THEN v_actor ELSE NULL END,
        completed_at=CASE WHEN p_done THEN now() ELSE NULL END,
        updated_at=now()
      WHERE id=p_step_id;
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
      VALUES(p_space_id,v_actor,v_step.task_id,
        CASE WHEN p_done THEN 'step_checked' ELSE 'step_unchecked' END);
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_create(p_name text, p_description text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_owner uuid:=(SELECT auth.uid()); v_id uuid;
BEGIN
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Sign in to create a team space' USING ERRCODE='42501';
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) NOT BETWEEN 1 AND 120
    OR p_description IS NULL OR char_length(p_description)>2000 THEN
    RAISE EXCEPTION 'Invalid team-space name or description' USING ERRCODE='23514';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_owner::text,20261117));
  IF (SELECT count(*) FROM public.workspace_team_spaces
      WHERE owner_id=v_owner)>=10 THEN
    RAISE EXCEPTION 'Maximum 10 owned team spaces per account'
      USING ERRCODE='23514';
  END IF;
  INSERT INTO public.workspace_team_spaces(owner_id,name,description)
    VALUES(v_owner,btrim(p_name),p_description) RETURNING id INTO v_id;
  INSERT INTO public.workspace_team_members(space_id,user_id,role)
    VALUES(v_id,v_owner,'owner');
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(v_id,v_owner,v_id,'space_created');
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_delete_task(p_space_id uuid, p_task_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_space public.workspace_team_spaces%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR COALESCE(public.workspace_team_role(p_space_id),'') NOT IN('owner','editor') THEN
    RAISE EXCEPTION 'Only team editors can delete tasks' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Archived teams are read-only' USING ERRCODE='23514';
  END IF;
  DELETE FROM public.workspace_team_tasks
    WHERE id=p_task_id AND space_id=p_space_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task no longer exists' USING ERRCODE='23514'; END IF;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,p_task_id,'task_deleted');
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_invite(p_space_id uuid, p_role text DEFAULT 'editor'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=(SELECT auth.uid());
  v_space public.workspace_team_spaces%ROWTYPE;
  v_token text;
  v_id uuid;
  v_expiry timestamptz:=now()+interval '7 days';
BEGIN
  IF v_actor IS NULL OR COALESCE(public.workspace_team_role(p_space_id),'')<>'owner' THEN
    RAISE EXCEPTION 'Only the team owner can create invitations' USING ERRCODE='42501';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('editor','viewer') THEN
    RAISE EXCEPTION 'Invitation role must be editor or viewer' USING ERRCODE='23514';
  END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=p_space_id AND owner_id=v_actor FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'An archived team cannot accept invitations' USING ERRCODE='23514';
  END IF;
  IF (SELECT count(*) FROM public.workspace_team_invites
      WHERE space_id=p_space_id AND revoked_at IS NULL
      AND consumed_by IS NULL AND expires_at>now())>=20 THEN
    RAISE EXCEPTION 'At most 20 active invitations per team'
      USING ERRCODE='23514';
  END IF;
  v_token:=replace(gen_random_uuid()::text,'-','')||
    replace(gen_random_uuid()::text,'-','');
  INSERT INTO public.workspace_team_invites(
    space_id,created_by,token_hash,role,expires_at)
    VALUES(p_space_id,v_actor,pg_catalog.md5(v_token),p_role,v_expiry)
    RETURNING id INTO v_id;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,v_id,'invite_created');
  RETURN pg_catalog.jsonb_build_object(
    'invite_id',v_id,'token',v_token,'expires_at',v_expiry,'role',p_role);
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_leave(p_space_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid());
BEGIN
  PERFORM 1 FROM public.workspace_team_spaces WHERE id=p_space_id FOR UPDATE;
  IF v_actor IS NULL OR COALESCE(public.workspace_team_role(p_space_id),'') NOT IN('editor','viewer') THEN
    RAISE EXCEPTION 'Only non-owner team members may leave' USING ERRCODE='42501';
  END IF;
  UPDATE public.workspace_team_tasks SET assignee_id=NULL,updated_at=now()
    WHERE space_id=p_space_id AND assignee_id=v_actor;
  DELETE FROM public.workspace_team_members
    WHERE space_id=p_space_id AND user_id=v_actor;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,v_actor,'member_removed');
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_mark_events_seen(p_space_id uuid, p_event_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=(SELECT auth.uid());
  v_latest bigint;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to acknowledge team activity' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.workspace_team_members
    WHERE space_id=p_space_id AND user_id=v_actor FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only a current team member can acknowledge activity'
      USING ERRCODE='42501';
  END IF;
  IF p_event_id IS NULL OR p_event_id<=0
    OR NOT EXISTS (
      SELECT 1 FROM public.workspace_team_events
        WHERE space_id=p_space_id AND id=p_event_id
    ) THEN
    RAISE EXCEPTION 'Receipt must reference a real event in the selected team'
      USING ERRCODE='23514';
  END IF;
  INSERT INTO public.workspace_team_read_cursors(
    space_id,user_id,last_seen_event_id
  ) VALUES(p_space_id,v_actor,p_event_id)
  ON CONFLICT(space_id,user_id) DO UPDATE
    SET last_seen_event_id=GREATEST(
      public.workspace_team_read_cursors.last_seen_event_id,
      EXCLUDED.last_seen_event_id
    ), updated_at=now()
  RETURNING last_seen_event_id INTO v_latest;
  RETURN v_latest;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_member_change(p_space_id uuid, p_user_id uuid, p_role text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_old text; v_space public.workspace_team_spaces%ROWTYPE;
BEGIN
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_actor IS NULL OR v_space.owner_id<>v_actor
    OR COALESCE(public.workspace_team_role(p_space_id),'')<>'owner' THEN
    RAISE EXCEPTION 'Only a team owner can manage members' USING ERRCODE='42501';
  END IF;
  SELECT role INTO v_old FROM public.workspace_team_members
    WHERE space_id=p_space_id AND user_id=p_user_id FOR UPDATE;
  IF NOT FOUND OR v_old='owner' THEN
    RAISE EXCEPTION 'Cannot change owner or missing membership'
      USING ERRCODE='23514';
  END IF;
  IF p_role IS NOT NULL AND p_role NOT IN('editor','viewer') THEN
    RAISE EXCEPTION 'Invalid member role' USING ERRCODE='23514';
  END IF;
  IF p_role IS NULL THEN
    -- Remove user assignments first; completed work stays on team tasks.
    UPDATE public.workspace_team_tasks SET assignee_id=NULL,updated_at=now()
      WHERE space_id=p_space_id AND assignee_id=p_user_id;
    DELETE FROM public.workspace_team_members
      WHERE space_id=p_space_id AND user_id=p_user_id;
  ELSE
    UPDATE public.workspace_team_members SET role=p_role
      WHERE space_id=p_space_id AND user_id=p_user_id;
  END IF;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,p_user_id,
      CASE WHEN p_role IS NULL THEN 'member_removed' ELSE 'role_changed' END);
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_notification_snapshot(p_space_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT pg_catalog.jsonb_build_object(
    'last_seen_event_id', COALESCE(c.last_seen_event_id,0),
    'unread_count', (
      SELECT count(*) FROM public.workspace_team_events e
      WHERE e.space_id=m.space_id
        AND e.actor_id<>m.user_id
        AND e.created_at>=m.joined_at
        AND e.id>COALESCE(c.last_seen_event_id,0)
    ),
    'latest_event_id', (
      SELECT max(e.id) FROM public.workspace_team_events e
      WHERE e.space_id=m.space_id
    )
  )
  FROM public.workspace_team_members m
  LEFT JOIN public.workspace_team_read_cursors c
    ON c.space_id=m.space_id AND c.user_id=m.user_id
  WHERE m.space_id=p_space_id AND m.user_id=(SELECT auth.uid())
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_post_comment(p_space_id uuid, p_task_id uuid, p_body text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_space public.workspace_team_spaces%ROWTYPE; v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in before posting a team comment' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Archived or missing team cannot accept comments' USING ERRCODE='23514';
  END IF;
  IF COALESCE(public.workspace_team_role(p_space_id),'') NOT IN ('owner','editor') THEN
    RAISE EXCEPTION 'Team viewer or nonmember cannot post comments' USING ERRCODE='42501';
  END IF;
  IF p_body IS NULL OR char_length(btrim(p_body)) NOT BETWEEN 1 AND 2000
    OR NOT EXISTS(SELECT 1 FROM public.workspace_team_tasks t
      WHERE t.id=p_task_id AND t.space_id=p_space_id) THEN
    RAISE EXCEPTION 'Invalid team task or comment body' USING ERRCODE='23514';
  END IF;
  IF (SELECT count(*) FROM public.workspace_team_task_comments c
     WHERE c.task_id=p_task_id)>=200 THEN
    RAISE EXCEPTION 'Limit of 200 task comments reached' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.workspace_team_task_comments(space_id,task_id,author_id,body)
    VALUES(p_space_id,p_task_id,v_actor,btrim(p_body)) RETURNING id INTO v_id;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,p_task_id,'comment_posted');
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_redact_comment(p_space_id uuid, p_comment_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_space public.workspace_team_spaces%ROWTYPE;
  v_comment public.workspace_team_task_comments%ROWTYPE; v_role text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to moderate a comment' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Archived team comments cannot be changed' USING ERRCODE='23514';
  END IF;
  v_role:=COALESCE(public.workspace_team_role(p_space_id),'');
  IF v_role NOT IN('owner','editor') THEN
    RAISE EXCEPTION 'Team viewers and outsiders cannot redact comments' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_comment FROM public.workspace_team_task_comments
    WHERE id=p_comment_id AND space_id=p_space_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comment not found in this team' USING ERRCODE='23514';
  END IF;
  IF v_role<>'owner' AND v_comment.author_id<>v_actor THEN
    RAISE EXCEPTION 'Only the author or owner may redact this comment' USING ERRCODE='42501';
  END IF;
  IF v_comment.redacted_at IS NULL THEN
    UPDATE public.workspace_team_task_comments
      SET body='[Comment redacted]',redacted_at=now(),redacted_by=v_actor
      WHERE id=p_comment_id;
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
      VALUES(p_space_id,v_actor,v_comment.task_id,'comment_redacted');
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_remove_step(p_space_id uuid, p_step_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_space public.workspace_team_spaces%ROWTYPE;
  v_step public.workspace_team_task_steps%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in to remove a step' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Team is archived or missing' USING ERRCODE='23514';
  END IF;
  IF COALESCE(public.workspace_team_role(p_space_id),'') NOT IN('owner','editor') THEN
    RAISE EXCEPTION 'Only team editors can delete checklist steps' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_step FROM public.workspace_team_task_steps
    WHERE id=p_step_id AND space_id=p_space_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team step not found' USING ERRCODE='23514'; END IF;
  DELETE FROM public.workspace_team_task_steps WHERE id=p_step_id;
  INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
    VALUES(p_space_id,v_actor,v_step.task_id,'step_removed');
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_revoke_invite(p_invite_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_invite public.workspace_team_invites%ROWTYPE; v_actor uuid:=(SELECT auth.uid());
BEGIN
  SELECT * INTO v_invite FROM public.workspace_team_invites
    WHERE id=p_invite_id FOR UPDATE;
  IF NOT FOUND OR v_actor IS NULL
    OR COALESCE(public.workspace_team_role(v_invite.space_id),'')<>'owner' THEN
    RAISE EXCEPTION 'Invitation not found or cannot be managed'
      USING ERRCODE='42501';
  END IF;
  IF v_invite.consumed_by IS NOT NULL THEN
    RAISE EXCEPTION 'An accepted invitation cannot be revoked'
      USING ERRCODE='23514';
  END IF;
  IF v_invite.revoked_at IS NULL THEN
    UPDATE public.workspace_team_invites SET revoked_at=now()
      WHERE id=v_invite.id;
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
      VALUES(v_invite.space_id,v_actor,v_invite.id,'invite_revoked');
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_role(p_space_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT m.role FROM public.workspace_team_members m
  WHERE m.space_id=p_space_id AND m.user_id=(SELECT auth.uid())
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_save_task(p_space_id uuid, p_task_id uuid, p_title text, p_details text, p_status text, p_priority text, p_due_on date, p_assignee_id uuid, p_expected_updated_at timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid:=(SELECT auth.uid());
  v_space public.workspace_team_spaces%ROWTYPE;
  v_task public.workspace_team_tasks%ROWTYPE;
  v_id uuid;
BEGIN
  IF v_actor IS NULL OR COALESCE(public.workspace_team_role(p_space_id),'') NOT IN('owner','editor') THEN
    RAISE EXCEPTION 'Only team editors can change tasks' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_space FROM public.workspace_team_spaces
    WHERE id=p_space_id FOR UPDATE;
  IF NOT FOUND OR v_space.status<>'active' THEN
    RAISE EXCEPTION 'Archived team tasks are read-only' USING ERRCODE='23514';
  END IF;
  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 200
    OR p_details IS NULL OR char_length(p_details)>4000
    OR p_status IS NULL OR p_status NOT IN('todo','in_progress','done')
    OR p_priority IS NULL OR p_priority NOT IN('low','normal','high','urgent') THEN
    RAISE EXCEPTION 'Invalid team task fields' USING ERRCODE='23514';
  END IF;
  IF p_assignee_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.workspace_team_members m
    WHERE m.space_id=p_space_id AND m.user_id=p_assignee_id
  ) THEN
    RAISE EXCEPTION 'Task assignee must be a current team member'
      USING ERRCODE='23514';
  END IF;
  IF p_task_id IS NULL THEN
    IF (SELECT count(*) FROM public.workspace_team_tasks
       WHERE space_id=p_space_id)>=500 THEN
      RAISE EXCEPTION 'Maximum 500 tasks per team'
        USING ERRCODE='23514';
    END IF;
    INSERT INTO public.workspace_team_tasks(
      space_id,created_by,assignee_id,title,details,status,priority,due_on,completed_at
    ) VALUES (
      p_space_id,v_actor,p_assignee_id,btrim(p_title),p_details,
      p_status,p_priority,p_due_on,
      CASE WHEN p_status='done' THEN now() ELSE NULL END
    ) RETURNING id INTO v_id;
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
      VALUES(p_space_id,v_actor,v_id,'task_created');
  ELSE
    SELECT * INTO v_task FROM public.workspace_team_tasks
      WHERE space_id=p_space_id AND id=p_task_id FOR UPDATE;
    IF NOT FOUND OR p_expected_updated_at IS NULL
      OR v_task.updated_at<>p_expected_updated_at THEN
      RAISE EXCEPTION 'Task changed since review. Refresh before saving'
        USING ERRCODE='23514';
    END IF;
    UPDATE public.workspace_team_tasks SET
      title=btrim(p_title),details=p_details,status=p_status,priority=p_priority,
      due_on=p_due_on,assignee_id=p_assignee_id,
      completed_at=CASE
        WHEN p_status='done' AND v_task.status<>'done' THEN now()
        WHEN p_status='done' THEN v_task.completed_at
        ELSE NULL END,
      updated_at=now()
    WHERE id=p_task_id RETURNING id INTO v_id;
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
      VALUES(p_space_id,v_actor,v_id,'task_updated');
  END IF;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_team_set_status(p_space_id uuid, p_status text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=(SELECT auth.uid()); v_old text;
BEGIN
  IF v_actor IS NULL OR COALESCE(public.workspace_team_role(p_space_id),'')<>'owner' THEN
    RAISE EXCEPTION 'Only team owner may archive or reopen' USING ERRCODE='42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN('active','archived') THEN
    RAISE EXCEPTION 'Invalid team status' USING ERRCODE='23514';
  END IF;
  SELECT status INTO v_old FROM public.workspace_team_spaces
    WHERE id=p_space_id AND owner_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team not found' USING ERRCODE='42501'; END IF;
  IF v_old<>p_status THEN
    UPDATE public.workspace_team_spaces
      SET status=p_status,updated_at=now() WHERE id=p_space_id;
    INSERT INTO public.workspace_team_events(space_id,actor_id,entity_id,event_type)
      VALUES(p_space_id,v_actor,p_space_id,
        CASE WHEN p_status='archived' THEN 'space_archived' ELSE 'space_reopened' END);
  END IF;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.workspace_verify_file_upload()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_metadata jsonb;
  v_size bigint;
  v_type text;
BEGIN
  IF NEW.kind = 'file' THEN
    SELECT o.metadata INTO v_metadata FROM storage.objects o
    WHERE o.bucket_id = 'workspace-private' AND o.name = NEW.storage_path;
    IF NOT FOUND OR v_metadata IS NULL THEN
      RAISE EXCEPTION 'Upload the private file before registering it'
        USING ERRCODE = '23503';
    END IF;
    IF coalesce(v_metadata->>'size', '') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Uploaded file size metadata is missing or invalid'
        USING ERRCODE = '23514';
    END IF;
    v_size := (v_metadata->>'size')::bigint;
    v_type := v_metadata->>'mimetype';
    IF v_size IS DISTINCT FROM NEW.file_size
      OR v_type IS DISTINCT FROM NEW.mime_type THEN
      RAISE EXCEPTION 'Registered file bytes or MIME type disagree with Storage'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

-- remove the temporary CREATE privilege (ownership is already transferred)
DO $sync$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_ingress_owner'] LOOP
    EXECUTE format('REVOKE CREATE ON SCHEMA eternyx_labs_assessment_private FROM %I', r);
  END LOOP;
END $sync$;

-- ============================================================
-- 5. VIEWS, CONSTRAINTS, INDEXES, TRIGGERS, RLS, POLICIES, GRANTS
-- ============================================================
-- VIEWS
CREATE OR REPLACE VIEW public.service_admin_amendment_queue AS  SELECT q.id,
    q.user_id,
    q.service_key,
    q.title,
    q.description,
    q.contact_email,
    q.company,
    q.status,
    q.client_update,
    q.expected_outcome,
    q.timeframe,
    q.constraints,
    q.created_at,
    q.updated_at,
    q.priority,
    q.priority_rank,
    q.assigned_admin_id,
    q.triage_updated_at,
    q.last_customer_activity_at,
    q.last_admin_activity_at,
    q.needs_follow_up,
    q.next_action_kind,
    q.next_review_on,
    q.review_bucket,
    q.last_checked_at,
    q.needs_my_check,
    q.open_clarification_count,
    q.awaiting_customer_count,
    q.awaiting_admin_review_count,
    q.last_customer_answer_at,
    q.needs_my_check_extended,
    q.needs_follow_up_extended,
    q.customer_answers_since_check,
    a.amendment_count,
    a.pending_amendment_count,
    a.last_amendment_submitted_at,
    q.needs_my_check_extended OR a.last_amendment_submitted_at IS NOT NULL AND (q.last_checked_at IS NULL OR a.last_amendment_submitted_at > q.last_checked_at) AS needs_my_check_complete,
    q.needs_follow_up_extended OR a.pending_amendment_count > 0 AS needs_follow_up_complete
   FROM service_admin_followup_queue q
     CROSS JOIN LATERAL ( SELECT count(*)::integer AS amendment_count,
            count(*) FILTER (WHERE x.status = 'pending'::text)::integer AS pending_amendment_count,
            max(x.created_at) AS last_amendment_submitted_at
           FROM service_brief_amendments x
          WHERE x.request_id = q.id) a
  WHERE ( SELECT is_admin() AS is_admin);;
CREATE OR REPLACE VIEW public.service_customer_amendment_queue AS  SELECT q.id,
    q.user_id,
    q.service_key,
    q.title,
    q.description,
    q.status,
    q.client_update,
    q.created_at,
    q.updated_at,
    q.expected_outcome,
    q.timeframe,
    q.constraints,
    q.last_admin_activity_at,
    q.last_checked_at,
    q.has_updates_since_check,
    q.open_clarification_count,
    q.awaiting_customer_count,
    q.awaiting_admin_review_count,
    q.last_clarification_activity_at,
    q.has_updates_since_check_extended,
    q.clarification_changes_since_check,
    a.amendment_count,
    a.pending_amendment_count,
    a.last_amendment_reviewed_at,
    q.has_updates_since_check_extended OR a.last_amendment_reviewed_at IS NOT NULL AND (q.last_checked_at IS NULL OR a.last_amendment_reviewed_at > q.last_checked_at) AS has_updates_since_check_complete
   FROM service_customer_followup_queue q
     CROSS JOIN LATERAL ( SELECT count(*)::integer AS amendment_count,
            count(*) FILTER (WHERE x.status = 'pending'::text)::integer AS pending_amendment_count,
            max(x.reviewed_at) AS last_amendment_reviewed_at
           FROM service_brief_amendments x
          WHERE x.request_id = q.id) a;;
CREATE OR REPLACE VIEW public.service_request_journal AS  SELECT request_id,
    event_key,
    actor_id,
    occurred_at,
    stream,
    event_kind,
    title,
    detail
   FROM ( SELECT a.request_id,
            'activity:'::text || a.id::text AS event_key,
            a.actor_id,
            a.created_at AS occurred_at,
            'conversation'::text AS stream,
            a.event_type AS event_kind,
                CASE a.event_type
                    WHEN 'message'::text THEN 'Conversation message'::text
                    WHEN 'request_created'::text THEN 'Request submitted'::text
                    ELSE 'Status or customer update recorded'::text
                END AS title,
                CASE a.event_type
                    WHEN 'status_changed'::text THEN ((('Status: '::text || COALESCE(a.from_status, 'unspecified'::text)) || ' → '::text) || COALESCE(a.to_status, 'unspecified'::text)) ||
                    CASE
                        WHEN a.body IS NOT NULL AND btrim(a.body) <> ''::text THEN '
'::text || a.body
                        ELSE ''::text
                    END
                    WHEN 'request_created'::text THEN 'Initial service request recorded'::text
                    ELSE a.body
                END AS detail
           FROM service_request_activity a
        UNION ALL
         SELECT v.request_id,
            'scope-review:'::text || v.id::text,
            v.author_id,
            v.created_at,
            'scope'::text AS text,
            'scope_published'::text AS text,
            'Scope review published'::text AS text,
            v.scope_summary
           FROM service_scope_reviews v
        UNION ALL
         SELECT v.request_id,
            'scope-response:'::text || s.id::text,
            s.user_id,
            s.created_at,
            'scope'::text AS text,
            'scope_response'::text AS text,
                CASE s.kind
                    WHEN 'ready_to_discuss'::text THEN 'Customer ready to discuss scope'::text
                    WHEN 'request_changes'::text THEN 'Customer requested scope changes'::text
                    ELSE 'Customer opted not to proceed'::text
                END AS "case",
            s.note
           FROM service_scope_responses s
             JOIN service_scope_reviews v ON v.id = s.review_id
        UNION ALL
         SELECT q.request_id,
            'question:'::text || q.id::text,
            q.author_id,
            q.created_at,
            'clarifications'::text AS text,
            'question_published'::text AS text,
            'Clarification question published'::text AS text,
            q.prompt
           FROM service_clarification_questions q
        UNION ALL
         SELECT q.request_id,
            'answer:'::text || a.id::text,
            a.author_id,
            a.created_at,
            'clarifications'::text AS text,
            'answer_submitted'::text AS text,
            'Customer answered clarification'::text AS text,
            a.answer
           FROM service_clarification_answers a
             JOIN service_clarification_questions q ON q.id = a.question_id
        UNION ALL
         SELECT q.request_id,
            'question-closed:'::text || q.id::text,
            q.closed_by,
            q.closed_at,
            'clarifications'::text AS text,
            'question_closed'::text AS text,
            'Clarification marked closed'::text AS text,
            'Administrator closed a clarification question; this does not approve a contract.'::text
           FROM service_clarification_questions q
          WHERE q.state = 'closed'::text AND q.closed_at IS NOT NULL
        UNION ALL
         SELECT a.request_id,
            'amendment:'::text || a.id::text,
            a.author_id,
            a.created_at,
            'brief_changes'::text AS text,
            'amendment_submitted'::text AS text,
            'Customer submitted a brief change'::text AS text,
            (a.summary || '
'::text) || a.details
           FROM service_brief_amendments a
        UNION ALL
         SELECT a.request_id,
            'amendment-reviewed:'::text || a.id::text,
            a.reviewed_by,
            a.reviewed_at,
            'brief_changes'::text AS text,
            'amendment_reviewed'::text AS text,
            'Administrator acknowledged a brief change'::text AS text,
            'Review was recorded; the scope or service has not been approved.'::text
           FROM service_brief_amendments a
          WHERE a.status = 'reviewed'::text AND a.reviewed_at IS NOT NULL) e
  WHERE (EXISTS ( SELECT 1
           FROM service_requests r
          WHERE r.id = e.request_id AND (r.user_id = (( SELECT auth.uid() AS uid)) OR ( SELECT is_admin() AS is_admin))));;

-- SHARED UNIQUE INDEXES NEEDED BY FKs
CREATE UNIQUE INDEX IF NOT EXISTS pentest_engagements_owner_pk_pair ON public.pentest_engagements USING btree (owner_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS pentest_evidence_owner_engagement_pk_triple ON public.pentest_evidence USING btree (owner_id, engagement_id, id);
CREATE INDEX IF NOT EXISTS scanner_owner_created ON public.vulnerability_scans USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS analysis_owner_created ON public.ai_security_analysis USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_chat_review_docs_owner_idx ON public.ai_documents USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_chat_review_sessions_owner_idx ON public.conversation_sessions USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_chat_review_history_owner_idx ON public.chat_history USING btree (user_id, session_id, created_at);

-- CONSTRAINTS (non-FK)
DO $sync$ BEGIN
  ALTER TABLE public.ai_documents ADD CONSTRAINT ai_documents_id_user_id_key UNIQUE (id, user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ai_documents ADD CONSTRAINT ai_documents_status_check CHECK (((status)::text = ANY ((ARRAY['uploaded'::character varying, 'processing'::character varying, 'ready'::character varying, 'failed'::character varying])::text[])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.document_chunks ADD CONSTRAINT document_chunks_chunk_index_check CHECK ((chunk_index >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.document_chunks ADD CONSTRAINT document_chunks_document_id_chunk_index_key UNIQUE (document_id, chunk_index);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.conversation_sessions ADD CONSTRAINT conversation_sessions_id_user_id_key UNIQUE (id, user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.chat_history ADD CONSTRAINT chat_history_content_check CHECK ((length(content) > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.chat_history ADD CONSTRAINT chat_history_role_check CHECK (((role)::text = ANY ((ARRAY['user'::character varying, 'assistant'::character varying])::text[])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_decision CHECK ((((status = 'pending'::text) AND (decided_at IS NULL) AND (run_id IS NULL)) OR ((status = ANY (ARRAY['rejected'::text, 'expired'::text])) AND (run_id IS NULL)) OR ((status = 'approved'::text) AND (run_id IS NOT NULL) AND (decided_at IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_expiry CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '24:00:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_credential_version_check CHECK ((credential_version > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_input_bytes_check CHECK (((input_bytes >= 0) AND (input_bytes <= 2000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_input_ciphertext_check CHECK ((((char_length(input_ciphertext) >= 32) AND (char_length(input_ciphertext) <= 4032)) AND (input_ciphertext ~ '^[0-9a-f]+$'::text) AND ((char_length(input_ciphertext) % 2) = 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_input_nonce_check CHECK ((input_nonce ~ '^[0-9a-f]{24}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_request_fingerprint_check CHECK ((request_fingerprint ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'expired'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_workflow_revision_check CHECK ((workflow_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_audit_exports ADD CONSTRAINT automation_audit_exports_channel_check CHECK (((channel IS NULL) OR (channel = ANY (ARRAY['manual'::text, 'webhook'::text, 'scheduled'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_audit_exports ADD CONSTRAINT automation_audit_exports_pkey PRIMARY KEY (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_audit_exports ADD CONSTRAINT automation_audit_exports_snapshot_check CHECK (((jsonb_typeof(snapshot) = 'object'::text) AND (octet_length((snapshot)::text) <= 125000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_bulk_workflow_receipts ADD CONSTRAINT automation_bulk_workflow_receipts_items_check CHECK (((jsonb_typeof(items) = 'array'::text) AND ((jsonb_array_length(items) >= 1) AND (jsonb_array_length(items) <= 5))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_bulk_workflow_receipts ADD CONSTRAINT automation_bulk_workflow_receipts_pkey PRIMARY KEY (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handof_acknowledged_deployment_unve_check CHECK (acknowledged_deployment_unverified);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handof_acknowledged_worker_unverifi_check CHECK (acknowledged_worker_unverified);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_acknowledged_ci_unverified_check CHECK (acknowledged_ci_unverified);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_acknowledged_owner_review_check CHECK (acknowledged_owner_review);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_incident_revision_check CHECK (((incident_revision >= 1) AND (incident_revision <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_note_check CHECK (((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_sequence_key UNIQUE (sequence);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_incident_revision_check CHECK ((incident_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_sequence_key UNIQUE (sequence);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_snapshot_check CHECK (((jsonb_typeof(snapshot) = 'object'::text) AND (octet_length((snapshot)::text) <= 4096)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_decision_check CHECK ((decision = ANY (ARRAY['needs_attention'::text, 'reviewed_for_manual_release_checklist'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_note_check CHECK (((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_sequence_key UNIQUE (sequence);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_daily_executions CHECK (((daily_execution_limit >= 1) AND (daily_execution_limit <= 30)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_daily_submissions CHECK (((daily_submission_limit >= 1) AND (daily_submission_limit <= 40)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_credential_ciphertext_check CHECK ((((char_length(credential_ciphertext) >= 128) AND (char_length(credential_ciphertext) <= 1024)) AND (credential_ciphertext ~ '^[0-9a-f]+$'::text) AND ((char_length(credential_ciphertext) % 2) = 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_credential_nonce_check CHECK ((credential_nonce ~ '^[0-9a-f]{24}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_github_login_check CHECK (((char_length(github_login) >= 1) AND (char_length(github_login) <= 80)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_pkey PRIMARY KEY (user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_repo_name_check CHECK ((((char_length(repo_name) >= 1) AND (char_length(repo_name) <= 100)) AND (repo_name ~ '^[A-Za-z0-9_.-]+$'::text) AND (repo_name <> ALL (ARRAY['.'::text, '..'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_repo_owner_check CHECK ((((char_length(repo_owner) >= 1) AND (char_length(repo_owner) <= 39)) AND (repo_owner ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,37}[A-Za-z0-9])?$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_scope_check CHECK ((scope = 'github_issue_create'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_version_check CHECK (((version >= 1) AND (version <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_check CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '24:00:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_check1 CHECK ((((status = 'pending'::text) AND (payload_ciphertext IS NOT NULL) AND (payload_nonce IS NOT NULL) AND (decided_at IS NULL) AND (finished_at IS NULL)) OR ((status <> 'pending'::text) AND (payload_ciphertext IS NULL) AND (payload_nonce IS NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_check2 CHECK ((((status = 'succeeded'::text) AND (issue_number IS NOT NULL) AND (issue_url IS NOT NULL) AND (finished_at IS NOT NULL) AND (error_code IS NULL)) OR ((status <> 'succeeded'::text) AND (issue_number IS NULL) AND (issue_url IS NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_connection_version_check CHECK ((connection_version > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_error_code_check CHECK (((error_code IS NULL) OR (error_code = ANY (ARRAY['github_forbidden'::text, 'github_validation'::text, 'github_not_found'::text, 'github_rate_limit'::text, 'github_unavailable'::text, 'network_uncertain'::text, 'commit_unknown'::text, 'github_invalid_response'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_issue_number_check CHECK (((issue_number IS NULL) OR (issue_number > 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_issue_url_check CHECK (((issue_url IS NULL) OR (((char_length(issue_url) >= 24) AND (char_length(issue_url) <= 350)) AND (issue_url ~ '^https://github[.]com/[A-Za-z0-9-]+/[A-Za-z0-9_.-]+/issues/[1-9][0-9]*$'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_last_known_issue_state_check CHECK (((last_known_issue_state IS NULL) OR (last_known_issue_state = ANY (ARRAY['open'::text, 'closed'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_payload_ciphertext_check CHECK (((payload_ciphertext IS NULL) OR (((char_length(payload_ciphertext) >= 34) AND (char_length(payload_ciphertext) <= 5500)) AND (payload_ciphertext ~ '^[0-9a-f]+$'::text) AND ((char_length(payload_ciphertext) % 2) = 0))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_payload_nonce_check CHECK (((payload_nonce IS NULL) OR (payload_nonce ~ '^[0-9a-f]{24}$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_repo_name_check CHECK (((char_length(repo_name) >= 1) AND (char_length(repo_name) <= 100)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_repo_owner_check CHECK (((char_length(repo_owner) >= 1) AND (char_length(repo_owner) <= 39)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_request_fingerprint_check CHECK ((request_fingerprint ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_source_input_sha256_check CHECK (((source_input_sha256 IS NULL) OR (source_input_sha256 ~ '^[0-9a-f]{64}$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_source_workflow_revision_check CHECK (((source_workflow_revision IS NULL) OR (source_workflow_revision > 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'submitting'::text, 'succeeded'::text, 'failed'::text, 'uncertain'::text, 'rejected'::text, 'expired'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_check CHECK ((((state = 'reserved'::text) AND (finished_at IS NULL) AND (observed_state IS NULL) AND (error_code IS NULL)) OR ((state = 'succeeded'::text) AND (finished_at IS NOT NULL) AND (observed_state IS NOT NULL) AND (error_code IS NULL)) OR ((state = 'failed'::text) AND (finished_at IS NOT NULL) AND (observed_state IS NULL) AND (error_code IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_error_code_check CHECK (((error_code IS NULL) OR (error_code = ANY (ARRAY['github_not_found'::text, 'github_forbidden'::text, 'github_rate_limit'::text, 'github_unavailable'::text, 'github_invalid_response'::text, 'request_timeout'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_observed_state_check CHECK (((observed_state IS NULL) OR (observed_state = ANY (ARRAY['open'::text, 'closed'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'succeeded'::text, 'failed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_acknowledged_steps_check CHECK ((acknowledged_steps > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_decision_check CHECK ((decision = ANY (ARRAY['defer'::text, 'approve'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_decision_sequence_key UNIQUE (decision_sequence);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_evidence_count_check CHECK ((evidence_count > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_incident_revision_check CHECK ((incident_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_note_check CHECK (((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_plan_revision_check CHECK ((plan_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_kind_check CHECK ((kind = ANY (ARRAY['opened'::text, 'transition'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_note_check CHECK (((char_length(btrim(note)) >= 8) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_to_status_check CHECK ((to_status = ANY (ARRAY['open'::text, 'investigating'::text, 'resolved'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_evidence_kind_check CHECK ((evidence_kind = ANY (ARRAY['incident_origin'::text, 'completed_run'::text, 'schedule_state'::text, 'quarantine_receipt'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_snapshot_check CHECK (((jsonb_typeof(snapshot) = 'object'::text) AND (octet_length((snapshot)::text) <= 8192)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_user_id_incident_id_evidence_k_key UNIQUE (user_id, incident_id, evidence_kind, source_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_decision_check CHECK ((decision = ANY (ARRAY['hold'::text, 'approve'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_decision_sequence_key UNIQUE (decision_sequence);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_incident_revision_check CHECK ((incident_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_note_check CHECK (((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_plan_revision_check CHECK ((plan_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_reason_check CHECK ((reason = ANY (ARRAY['new_evidence'::text, 'recurrence'::text, 'incomplete_review'::text, 'other'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_revision_check CHECK (((revision >= 1) AND (revision <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_severity_check CHECK ((severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_source_evidence_check CHECK (((jsonb_typeof(source_evidence) = 'object'::text) AND (octet_length((source_evidence)::text) <= 4096)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_source_kind_check CHECK ((source_kind = ANY (ARRAY['schedule_failed'::text, 'schedule_expired_lease'::text, 'schedule_quarantine'::text, 'completed_run_review'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_status_check CHECK ((status = ANY (ARRAY['open'::text, 'investigating'::text, 'resolved'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_title_check CHECK (((char_length(btrim(title)) >= 8) AND (char_length(btrim(title)) <= 100)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_user_id_creation_key_key UNIQUE (user_id, creation_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_user_id_source_kind_source_id_key UNIQUE (user_id, source_kind, source_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_expected_revision_check CHECK (((expected_revision >= 1) AND (expected_revision <= 2147483646)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_kind_check CHECK ((kind = ANY (ARRAY['step_acknowledged'::text, 'reviewed'::text, 'closed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_note_check CHECK (((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_step_kind_check CHECK (((step_kind IS NULL) OR (step_kind = ANY (ARRAY['review_evidence'::text, 'inspect_run_history'::text, 'inspect_workflow_policy'::text, 'verify_schedule_state'::text, 'review_quarantine'::text, 'document_outcome'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_pla_incident_revision_at_creatio_check CHECK ((incident_revision_at_creation > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_revision_check CHECK (((revision >= 1) AND (revision <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_stage_check CHECK ((stage = ANY (ARRAY['draft'::text, 'reviewed'::text, 'closed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_steps_check CHECK (((jsonb_typeof(steps) = 'array'::text) AND ((jsonb_array_length(steps) >= 1) AND (jsonb_array_length(steps) <= 6))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_user_id_incident_id_key UNIQUE (user_id, incident_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_issue_readback_complete CHECK ((((last_known_issue_state IS NULL) AND (last_checked_at IS NULL)) OR ((last_known_issue_state IS NOT NULL) AND (last_checked_at IS NOT NULL) AND (status = 'succeeded'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_issue_source_complete CHECK ((((source_workflow_id IS NULL) AND (source_workflow_revision IS NULL) AND (source_input_sha256 IS NULL)) OR ((source_workflow_id IS NOT NULL) AND (source_workflow_revision IS NOT NULL) AND (source_input_sha256 IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_payload_only_while_pending CHECK ((((status = 'pending'::text) AND (input_ciphertext IS NOT NULL) AND (input_nonce IS NOT NULL)) OR ((status <> 'pending'::text) AND (input_ciphertext IS NULL) AND (input_nonce IS NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_check CHECK ((((state = 'reserved'::text) AND (completed_at IS NULL) AND (http_status IS NULL) AND (result IS NULL) AND (error_code IS NULL)) OR ((state = 'succeeded'::text) AND (completed_at IS NOT NULL) AND (http_status = 200) AND (error_code IS NULL)) OR ((state = 'failed'::text) AND (completed_at IS NOT NULL) AND (result IS NULL) AND (error_code IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_error_code_check CHECK (((error_code IS NULL) OR (error_code = ANY (ARRAY['not_found'::text, 'provider_rate_limited'::text, 'provider_unavailable'::text, 'upstream_invalid'::text, 'private_repository'::text, 'request_timeout'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_http_status_check CHECK (((http_status >= 200) AND (http_status <= 599)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_provider_check CHECK ((provider = 'github_public'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_repo_name_check CHECK ((((char_length(repo_name) >= 1) AND (char_length(repo_name) <= 100)) AND (repo_name ~ '^[A-Za-z0-9_.-]+$'::text) AND (repo_name <> ALL (ARRAY['.'::text, '..'::text]))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_repo_owner_check CHECK ((((char_length(repo_owner) >= 1) AND (char_length(repo_owner) <= 39)) AND (repo_owner ~ '^[A-Za-z0-9]([A-Za-z0-9-]{0,37}[A-Za-z0-9])?$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_result_check CHECK (((result IS NULL) OR ((jsonb_typeof(result) = 'object'::text) AND (char_length((result)::text) <= 4000))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_state_check CHECK ((state = ANY (ARRAY['reserved'::text, 'succeeded'::text, 'failed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_policies ADD CONSTRAINT automation_provider_policies_daily_limit_check CHECK (((daily_limit >= 1) AND (daily_limit <= 20)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_policies ADD CONSTRAINT automation_provider_policies_pkey PRIMARY KEY (user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_policies ADD CONSTRAINT automation_provider_policies_provider_check CHECK ((provider = 'github_public'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_decision_check CHECK ((decision = ANY (ARRAY['keep_quarantined'::text, 'reviewed_for_manual_restore'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_note_check CHECK (((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_schedule_revision_check CHECK ((schedule_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_user_id_quarantine_request_key_key UNIQUE (user_id, quarantine_request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_input_characters_check CHECK (((input_characters >= 0) AND (input_characters <= 12000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_input_lines_check CHECK (((input_lines >= 0) AND (input_lines <= 2500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_output_characters_check CHECK (((output_characters >= 0) AND (output_characters <= 30000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_output_lines_check CHECK (((output_lines >= 0) AND (output_lines <= 2500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_request_fingerprint_check CHECK ((request_fingerprint ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_status_check CHECK ((status = 'completed'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_trace_check CHECK (((jsonb_typeof(trace) = 'array'::text) AND ((jsonb_array_length(trace) >= 1) AND (jsonb_array_length(trace) <= 12)) AND (char_length((trace)::text) <= 12000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_trigger_type_check CHECK ((trigger_type = ANY (ARRAY['manual'::text, 'webhook'::text, 'scheduled'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_user_id_request_key_key UNIQUE (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_workflow_revision_check CHECK ((workflow_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_outputs ADD CONSTRAINT automation_schedule_outputs_output_ciphertext_check CHECK ((((char_length(output_ciphertext) >= 32) AND (char_length(output_ciphertext) <= 16032)) AND (output_ciphertext ~ '^[0-9a-f]+$'::text) AND ((char_length(output_ciphertext) % 2) = 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_outputs ADD CONSTRAINT automation_schedule_outputs_output_nonce_check CHECK ((output_nonce ~ '^[0-9a-f]{24}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_outputs ADD CONSTRAINT automation_schedule_outputs_pkey PRIMARY KEY (run_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_quarantines ADD CONSTRAINT automation_schedule_quarantines_expected_revision_check CHECK ((expected_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_quarantines ADD CONSTRAINT automation_schedule_quarantines_pkey PRIMARY KEY (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_quarantines ADD CONSTRAINT automation_schedule_quarantines_reason_check CHECK ((reason = ANY (ARRAY['stale_lease'::text, 'unexpected_behavior'::text, 'manual_safety_hold'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_scheduler_config ADD CONSTRAINT automation_scheduler_config_max_claims_check CHECK (((max_claims >= 1) AND (max_claims <= 3)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_scheduler_config ADD CONSTRAINT automation_scheduler_config_pkey PRIMARY KEY (singleton_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_scheduler_config ADD CONSTRAINT automation_scheduler_config_singleton_id_check CHECK ((singleton_id = 1));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_attempt_count_check CHECK (((attempt_count >= 0) AND (attempt_count <= 3)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_check CHECK (((lease_token IS NULL) = (lease_expires_at IS NULL)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_input_ciphertext_check CHECK ((((char_length(input_ciphertext) >= 34) AND (char_length(input_ciphertext) <= 4050)) AND (input_ciphertext ~ '^[0-9a-f]+$'::text) AND ((char_length(input_ciphertext) % 2) = 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_input_nonce_check CHECK ((input_nonce ~ '^[0-9a-f]{24}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_interval_minutes_check CHECK ((interval_minutes = ANY (ARRAY[60, 1440, 10080])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_last_status_check CHECK ((last_status = ANY (ARRAY['never'::text, 'processing'::text, 'completed'::text, 'retrying'::text, 'failed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_revision_check CHECK ((revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_workflow_id_key UNIQUE (workflow_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_category_check CHECK ((category = ANY (ARRAY['operations'::text, 'developer'::text, 'security'::text, 'engineering'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_description_check CHECK (((char_length(description) >= 8) AND (char_length(description) <= 240)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_id_check CHECK ((id ~ '^[a-z][a-z0-9-]{2,40}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_name_check CHECK (((char_length(name) >= 3) AND (char_length(name) <= 80)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_sample_input_check CHECK (((octet_length(sample_input) >= 1) AND (octet_length(sample_input) <= 2000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_steps_check CHECK (((jsonb_typeof(steps) = 'array'::text) AND ((jsonb_array_length(steps) >= 1) AND (jsonb_array_length(steps) <= 12)) AND (char_length((steps)::text) <= 12000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_catalog ADD CONSTRAINT automation_template_catalog_version_check CHECK ((version = 1));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_instantiations ADD CONSTRAINT automation_template_instantiations_pkey PRIMARY KEY (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_template_source_pair CHECK ((((source_template_id IS NULL) AND (source_template_version IS NULL)) OR ((source_template_id IS NOT NULL) AND (source_template_version IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_text_scope_only CHECK ((allowed_scope = 'text_transform'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_credential_ciphertext_check CHECK ((credential_ciphertext ~ '^[0-9a-f]{96}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_credential_iv_check CHECK ((credential_iv ~ '^[0-9a-f]{24}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_credential_version_check CHECK (((credential_version >= 1) AND (credential_version <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_workflow_id_key UNIQUE (workflow_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_policies ADD CONSTRAINT automation_workflow_policies_daily_run_limit_check CHECK (((daily_run_limit >= 1) AND (daily_run_limit <= 30)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_policies ADD CONSTRAINT automation_workflow_policies_max_input_characters_check CHECK (((max_input_characters >= 0) AND (max_input_characters <= 12000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_policies ADD CONSTRAINT automation_workflow_policies_max_output_characters_check CHECK (((max_output_characters >= 0) AND (max_output_characters <= 30000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_policies ADD CONSTRAINT automation_workflow_policies_pkey PRIMARY KEY (user_id, workflow_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_input_bytes_check CHECK (((input_bytes >= 0) AND (input_bytes <= 2000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_output_bytes_check CHECK (((output_bytes >= 0) AND (output_bytes <= 10000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_output_lines_check CHECK (((output_lines >= 0) AND (output_lines <= 2500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_pkey PRIMARY KEY (user_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_request_fingerprint_check CHECK ((request_fingerprint ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_workflow_revision_check CHECK ((workflow_revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 80)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_revision_check CHECK (((revision >= 1) AND (revision <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_source_template_version_check CHECK (((source_template_version IS NULL) OR (source_template_version = 1)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_steps_check CHECK (((jsonb_typeof(steps) = 'array'::text) AND ((jsonb_array_length(steps) >= 1) AND (jsonb_array_length(steps) <= 12)) AND (char_length((steps)::text) <= 12000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_trigger_kind_check CHECK ((trigger_kind = 'manual'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_holds ADD CONSTRAINT cloud_capacity_holds_check CHECK (((expires_at > held_at) AND (expires_at <= (held_at + '01:00:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_holds ADD CONSTRAINT cloud_capacity_holds_check1 CHECK (((released_at IS NULL) OR ((released_at >= held_at) AND (released_at < expires_at))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_holds ADD CONSTRAINT cloud_capacity_holds_owner_id_request_id_key UNIQUE (owner_id, request_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_holds ADD CONSTRAINT cloud_capacity_holds_pkey PRIMARY KEY (owner_id, slot);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_check CHECK (((expires_at > held_at) AND (expires_at <= (held_at + '01:00:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_check1 CHECK (((released_at IS NULL) OR ((released_at >= held_at) AND (released_at < expires_at))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_check2 CHECK (((lease_until IS NULL) OR ((fence > 0) AND (lease_until <= expires_at))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_check3 CHECK (((result IS NULL) OR ((fence > 0) AND (lease_until IS NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_fence_check CHECK (((fence >= 0) AND (fence <= 3)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_owner_id_plan_instance_id_key UNIQUE (owner_id, plan_instance_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_pkey PRIMARY KEY (owner_id, request_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_result_check CHECK ((result = ANY (ARRAY['verified'::text, 'needs_review'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_slot_check CHECK (((slot >= 1) AND (slot <= 4)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_plan_instance_unique UNIQUE (owner_id, slot, plan_instance_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_provider_connection_intents ADD CONSTRAINT cloud_provider_connection_intents_environment_check CHECK ((environment = ANY (ARRAY['development'::text, 'staging'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_provider_connection_intents ADD CONSTRAINT cloud_provider_connection_intents_pkey PRIMARY KEY (owner_id, provider, environment);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_provider_connection_intents ADD CONSTRAINT cloud_provider_connection_intents_provider_check CHECK ((provider = ANY (ARRAY['aws'::text, 'azure'::text, 'gcp'::text, 'cloudflare'::text, 'oracle'::text, 'kubernetes'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_check CHECK (((workload <> 'namespace'::text) OR (provider = 'kubernetes'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_check1 CHECK (((provider <> ALL (ARRAY['cloudflare'::text, 'kubernetes'::text])) OR ((provider = 'kubernetes'::text) AND (workload = 'namespace'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_cpu_cores_check CHECK (((cpu_cores >= 1) AND (cpu_cores <= 2)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_duration_minutes_check CHECK ((((duration_minutes >= 15) AND (duration_minutes <= 60)) AND (((duration_minutes)::integer % 15) = 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_memory_mib_check CHECK ((((memory_mib >= 256) AND (memory_mib <= 2048)) AND ((memory_mib % 256) = 0)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_pkey PRIMARY KEY (owner_id, slot);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_slot_check CHECK (((slot >= 1) AND (slot <= 4)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_storage_gib_check CHECK (((storage_gib >= 1) AND (storage_gib <= 10)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_workload_check CHECK ((workload = ANY (ARRAY['container'::text, 'namespace'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_accounts ADD CONSTRAINT credit_accounts_balance_check CHECK ((balance >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_accounts ADD CONSTRAINT credit_accounts_pkey PRIMARY KEY (user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_balance_after_check CHECK ((balance_after >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_credits_check CHECK ((credits > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_pkey PRIMARY KEY (transaction_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_refund_source_unique UNIQUE (original_transaction_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_transaction_type_check CHECK ((transaction_type = ANY (ARRAY['grant'::text, 'spend'::text, 'refund'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_user_idempotency_unique UNIQUE (user_id, idempotency_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_access_grants ADD CONSTRAINT ctf_access_grant_short_lifetime CHECK (((expires_at > issued_at) AND (expires_at <= (issued_at + '00:01:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_policy ADD CONSTRAINT ctf_hosted_spend_policy_max_24h_micro_usd_check CHECK (((max_24h_micro_usd >= 0) AND (max_24h_micro_usd <= 100000000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_policy ADD CONSTRAINT ctf_hosted_spend_policy_max_reservations_per_24h_check CHECK (((max_reservations_per_24h >= 0) AND (max_reservations_per_24h <= 12)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_policy ADD CONSTRAINT ctf_hosted_spend_policy_max_single_session_micro_usd_check CHECK (((max_single_session_micro_usd >= 0) AND (max_single_session_micro_usd <= 100000000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_policy ADD CONSTRAINT ctf_hosted_spend_policy_pkey PRIMARY KEY (singleton_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_policy ADD CONSTRAINT ctf_hosted_spend_policy_singleton_id_check CHECK ((singleton_id = 1));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_owner_id_check CHECK ((owner_id ~ '^[a-z][a-z0-9-]{2,39}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_pkey PRIMARY KEY (session_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_quote_nonce_check CHECK ((quote_nonce ~ '^[0-9a-f]{32}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_quote_nonce_key UNIQUE (quote_nonce);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_quote_sha256_check CHECK ((quote_sha256 ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_reserved_micro_usd_check CHECK (((reserved_micro_usd >= 1) AND (reserved_micro_usd <= 100000000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_bundle_sha_check CHECK ((bundle_sha ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_facts_check CHECK ((facts = '{"cache-policy": "no-store", "allowed-method": "GET", "content-sniffing": "nosniff", "unknown-resource": 404, "method-restriction": 405, "authorization-denial": 403}'::jsonb));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_instance_ref_check CHECK ((instance_ref ~ '^[A-Za-z0-9._:-]{1,128}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_observation_nonce_check CHECK ((observation_nonce ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_observation_nonce_key UNIQUE (observation_nonce);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_pkey PRIMARY KEY (session_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_transcript_sha_check CHECK ((transcript_sha ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_transcript_sha_key UNIQUE (transcript_sha);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_policy ADD CONSTRAINT ctf_http_assessment_policy_check CHECK (((NOT enabled) OR (reviewed_bundle_sha IS NOT NULL)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_policy ADD CONSTRAINT ctf_http_assessment_policy_pkey PRIMARY KEY (singleton_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_policy ADD CONSTRAINT ctf_http_assessment_policy_reviewed_bundle_sha_check CHECK ((reviewed_bundle_sha ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_policy ADD CONSTRAINT ctf_http_assessment_policy_singleton_id_check CHECK ((singleton_id = 1));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_results ADD CONSTRAINT ctf_http_assessment_results_correct_check CHECK (((correct >= 0) AND (correct <= 6)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_results ADD CONSTRAINT ctf_http_assessment_results_pkey PRIMARY KEY (session_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_results ADD CONSTRAINT ctf_http_assessment_results_total_check CHECK ((total = 6));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_access_grants ADD CONSTRAINT ctf_range_access_grants_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_access_grants ADD CONSTRAINT ctf_range_access_grants_token_hash_check CHECK ((token_hash ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_access_grants ADD CONSTRAINT ctf_range_access_grants_token_hash_key UNIQUE (token_hash);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_duration_check CHECK (((expires_at > requested_at) AND (expires_at <= (requested_at + '00:15:00'::interval))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_provider ADD CONSTRAINT ctf_range_provider_max_active_sessions_check CHECK (((max_active_sessions >= 0) AND (max_active_sessions <= 3)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_provider ADD CONSTRAINT ctf_range_provider_max_reserved_minutes_per_24h_check CHECK (((max_reserved_minutes_per_24h >= 0) AND (max_reserved_minutes_per_24h <= 180)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_provider ADD CONSTRAINT ctf_range_provider_max_starts_per_24h_check CHECK (((max_starts_per_24h >= 0) AND (max_starts_per_24h <= 12)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_provider ADD CONSTRAINT ctf_range_provider_pkey PRIMARY KEY (singleton_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_provider ADD CONSTRAINT ctf_range_provider_singleton_id_check CHECK ((singleton_id = 1));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_running_ref_check CHECK (((status <> 'running'::text) OR ((provider_instance_ref IS NOT NULL) AND (started_at IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_sessions_challenge_pack_check CHECK ((challenge_pack = 'http-basics-v1'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_sessions_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_sessions_provider_instance_ref_check CHECK (((provider_instance_ref IS NULL) OR (((length(provider_instance_ref) >= 1) AND (length(provider_instance_ref) <= 128)) AND (provider_instance_ref ~ '^[A-Za-z0-9._:-]+$'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_sessions_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'provisioning'::text, 'running'::text, 'stopping'::text, 'stopped'::text, 'expired'::text, 'failed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_worker_lease ADD CONSTRAINT ctf_range_worker_lease_owner_id_check CHECK (((owner_id IS NULL) OR (((length(owner_id) >= 3) AND (length(owner_id) <= 40)) AND (owner_id ~ '^[a-z][a-z0-9-]+$'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_worker_lease ADD CONSTRAINT ctf_range_worker_lease_pkey PRIMARY KEY (singleton_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_worker_lease ADD CONSTRAINT ctf_range_worker_lease_singleton_id_check CHECK ((singleton_id = 1));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verified_solves ADD CONSTRAINT ctf_verified_solves_mission_id_check CHECK ((mission_id = ANY (ARRAY['encoded-access-log'::text, 'header-evidence'::text, 'reversed-manifest'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verified_solves ADD CONSTRAINT ctf_verified_solves_pkey PRIMARY KEY (user_id, mission_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verify_rate ADD CONSTRAINT ctf_verify_rate_attempts_check CHECK (((attempts >= 1) AND (attempts <= 12)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verify_rate ADD CONSTRAINT ctf_verify_rate_mission_id_check CHECK ((mission_id = ANY (ARRAY['encoded-access-log'::text, 'header-evidence'::text, 'reversed-manifest'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verify_rate ADD CONSTRAINT ctf_verify_rate_pkey PRIMARY KEY (user_id, mission_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_worker_lease ADD CONSTRAINT ctf_worker_fence_pair CHECK ((((owner_id IS NULL) AND (fence_id IS NULL) AND (expires_at IS NULL)) OR ((owner_id IS NOT NULL) AND (fence_id IS NOT NULL) AND (expires_at IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_enrollment_events ADD CONSTRAINT docker_agent_enrollment_events_event_kind_check CHECK ((event_kind = ANY (ARRAY['challenge_issued'::text, 'key_verified'::text, 'revoked'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_enrollment_events ADD CONSTRAINT docker_agent_enrollment_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_identity_owner_pair UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_display_name_check CHECK (((char_length(btrim(display_name)) >= 1) AND (char_length(btrim(display_name)) <= 64)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_nonce_sha256_check CHECK (((nonce_sha256 IS NULL) OR (nonce_sha256 ~ '^[0-9a-f]{64}$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_public_key_check CHECK ((public_key ~ '^[A-Za-z0-9_-]{43}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_public_key_key UNIQUE (public_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'key_verified'::text, 'revoked'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_report_events ADD CONSTRAINT docker_agent_report_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_report_truth CHECK ((((NOT engine_available) AND (engine_version = ''::text) AND (container_count IS NULL)) OR (engine_available AND (engine_version ~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,39}$'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_reports_accepted_count_check CHECK (((accepted_count >= 1) AND (accepted_count <= 2147483647)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_reports_container_count_check CHECK (((container_count >= 0) AND (container_count <= 5000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_reports_engine_version_check CHECK ((char_length(engine_version) <= 40));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_reports_last_nonce_hash_check CHECK ((last_nonce_hash ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_reports_pkey PRIMARY KEY (agent_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claim_id_owner_unique UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claim_lifecycle CHECK ((((state = 'claimed'::text) AND (reported_at IS NULL)) OR ((state <> 'claimed'::text) AND (authorized_at IS NOT NULL) AND (reported_at IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claims_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claims_request_id_key UNIQUE (request_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claims_state_check CHECK ((state = ANY (ARRAY['claimed'::text, 'reported_completed'::text, 'reported_failed'::text, 'reported_guard_denied'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_nonces ADD CONSTRAINT docker_command_nonces_nonce_hash_check CHECK ((nonce_hash ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_nonces ADD CONSTRAINT docker_command_nonces_pkey PRIMARY KEY (agent_id, nonce_hash);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_events ADD CONSTRAINT docker_control_events_event_kind_check CHECK ((event_kind = ANY (ARRAY['requested'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_events ADD CONSTRAINT docker_control_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_policies ADD CONSTRAINT docker_control_policies_daily_limit_check CHECK (((daily_limit >= 1) AND (daily_limit <= 10)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_policies ADD CONSTRAINT docker_control_policies_pkey PRIMARY KEY (owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_request_key UNIQUE (owner_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_request_owner_pair UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_request_state_consistency CHECK ((((state = 'pending'::text) AND (approved_at IS NULL) AND (resolved_at IS NULL)) OR ((state = 'approved'::text) AND (approved_at IS NOT NULL) AND (resolved_at IS NULL)) OR ((state = ANY (ARRAY['rejected'::text, 'cancelled'::text])) AND (resolved_at IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_requests_container_id_check CHECK ((container_id ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_requests_operation_check CHECK ((operation = ANY (ARRAY['start'::text, 'stop'::text, 'restart'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_requests_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_requests_state_check CHECK ((state = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_identity_workspaces ADD CONSTRAINT docker_identity_workspaces_id_owner_id_key UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_identity_workspaces ADD CONSTRAINT docker_identity_workspaces_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 64)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_identity_workspaces ADD CONSTRAINT docker_identity_workspaces_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incident_events ADD CONSTRAINT docker_lab_incident_events_action_check CHECK ((action = ANY (ARRAY['opened'::text, 'investigating'::text, 'reviewed'::text, 'escalated'::text, 'hold_released'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incident_events ADD CONSTRAINT docker_lab_incident_events_note_check CHECK ((((char_length(btrim(note)) >= 12) AND (char_length(btrim(note)) <= 500)) AND (note !~ '[[:cntrl:]]'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incident_events ADD CONSTRAINT docker_lab_incident_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incident_owner_pair UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incidents_claim_id_key UNIQUE (claim_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incidents_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incidents_reason_check CHECK ((reason = ANY (ARRAY['missing_receipt'::text, 'reported_failed'::text, 'reported_guard_denied'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incidents_status_check CHECK ((status = ANY (ARRAY['open'::text, 'investigating'::text, 'reviewed'::text, 'escalated'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_policies ADD CONSTRAINT docker_policy_hold_consistency CHECK (((incident_hold AND (NOT enabled) AND (incident_hold_at IS NOT NULL)) OR ((NOT incident_hold) AND (incident_hold_at IS NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_registration_pending_integrity CHECK ((((status = 'pending'::text) AND (nonce_sha256 IS NOT NULL) AND (challenge_expires_at IS NOT NULL) AND (key_verified_at IS NULL) AND (revoked_at IS NULL)) OR ((status = 'key_verified'::text) AND (nonce_sha256 IS NULL) AND (challenge_expires_at IS NULL) AND (key_verified_at IS NOT NULL) AND (revoked_at IS NULL)) OR ((status = 'revoked'::text) AND (nonce_sha256 IS NULL) AND (challenge_expires_at IS NULL) AND (revoked_at IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_review_events ADD CONSTRAINT docker_release_event_entry_hash_shape CHECK ((entry_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_review_events ADD CONSTRAINT docker_release_event_previous_hash_shape CHECK ((previous_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_review_events ADD CONSTRAINT docker_release_review_events_event_kind_check CHECK ((event_kind = ANY (ARRAY['submitted'::text, 'in_review'::text, 'reviewed'::text, 'blocked'::text, 'reviewer_invited'::text, 'reviewer_accepted'::text, 'reviewer_declined'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_review_events ADD CONSTRAINT docker_release_review_events_note_check CHECK ((((char_length(note) >= 12) AND (char_length(note) <= 500)) AND (note !~ '[[:cntrl:]]'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_review_events ADD CONSTRAINT docker_release_review_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_candidate_sha256_check CHECK ((candidate_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_check CHECK ((owner_id <> reviewer_id));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_check1 CHECK ((((state = 'invited'::text) AND (responded_at IS NULL) AND (reviewer_note IS NULL)) OR ((state = ANY (ARRAY['accepted'::text, 'declined'::text])) AND (responded_at IS NOT NULL) AND ((char_length(reviewer_note) >= 12) AND (char_length(reviewer_note) <= 500)) AND (reviewer_note !~ '[[:cntrl:]]'::text))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_commit_sha_check CHECK ((commit_sha ~ '^[a-f0-9]{40}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_pkey PRIMARY KEY (review_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_state_check CHECK ((state = ANY (ARRAY['invited'::text, 'accepted'::text, 'declined'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_candidate_sha256_check CHECK ((candidate_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_commit_sha_check CHECK ((commit_sha ~ '^[a-f0-9]{40}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_id_owner_id_key UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_manifest_sha256_check CHECK ((manifest_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_owner_id_request_key_key UNIQUE (owner_id, request_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_source_snapshot_sha256_check CHECK ((source_snapshot_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_staging_ref_check CHECK ((staging_ref ~ '^[a-z0-9]{20}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_state_check CHECK ((state = ANY (ARRAY['submitted'::text, 'in_review'::text, 'reviewed'::text, 'blocked'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_final_grades ADD CONSTRAINT education_final_grades_check CHECK (((max_score >= 0) AND (max_score >= score)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_final_grades ADD CONSTRAINT education_final_grades_max_score_check CHECK ((max_score <= 100000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_final_grades ADD CONSTRAINT education_final_grades_pkey PRIMARY KEY (attempt_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_final_grades ADD CONSTRAINT education_final_grades_score_check CHECK ((score >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_instructor_grants ADD CONSTRAINT education_instructor_grants_pkey PRIMARY KEY (user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_instructor_grants ADD CONSTRAINT education_instructor_grants_teacher_id_key UNIQUE (teacher_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_description_check CHECK ((char_length(description) <= 1500));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_lessons_check CHECK (((jsonb_typeof(lessons) = 'array'::text) AND ((jsonb_array_length(lessons) >= 1) AND (jsonb_array_length(lessons) <= 50))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_revision_check CHECK (((revision >= 1) AND (revision <= 1000000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_state_check CHECK ((state = ANY (ARRAY['draft'::text, 'pending'::text, 'published'::text, 'rejected'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_title_check CHECK (((char_length(title) >= 3) AND (char_length(title) <= 160)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_enrollments ADD CONSTRAINT education_lms_enrollments_pkey PRIMARY KEY (course_id, user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_progress ADD CONSTRAINT education_lms_progress_lesson_number_check CHECK (((lesson_number >= 1) AND (lesson_number <= 50)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_progress ADD CONSTRAINT education_lms_progress_pkey PRIMARY KEY (course_id, user_id, lesson_number);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_publication_requests ADD CONSTRAINT education_publication_requests_pkey PRIMARY KEY (test_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_publication_requests ADD CONSTRAINT education_publication_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_test_enrollments ADD CONSTRAINT education_test_enrollments_pkey PRIMARY KEY (test_id, user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_grade_retry ADD CONSTRAINT education_worker_grade_retry_check CHECK (((quarantined AND (failure_count = 5) AND (retry_after IS NULL)) OR ((NOT quarantined) AND (failure_count < 5) AND (retry_after IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_grade_retry ADD CONSTRAINT education_worker_grade_retry_failure_count_check CHECK (((failure_count >= 0) AND (failure_count <= 5)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_grade_retry ADD CONSTRAINT education_worker_grade_retry_pkey PRIMARY KEY (attempt_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_requeue_receipts ADD CONSTRAINT education_worker_requeue_receipts_pkey PRIMARY KEY (attempt_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_requeue_receipts ADD CONSTRAINT education_worker_requeue_receipts_reason_check CHECK ((reason = ANY (ARRAY['source_reconciled'::text, 'transient_failure_reviewed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_written_reviews ADD CONSTRAINT education_written_reviews_pkey PRIMARY KEY (answer_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_written_reviews ADD CONSTRAINT education_written_reviews_points_awarded_check CHECK (((points_awarded >= 0) AND (points_awarded <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.plan_entitlements ADD CONSTRAINT plan_entitlements_credits_per_use_check CHECK ((credits_per_use >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.plan_entitlements ADD CONSTRAINT plan_entitlements_feature_key_check CHECK ((feature_key ~ '^[a-z0-9][a-z0-9._-]{0,99}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.plan_entitlements ADD CONSTRAINT plan_entitlements_pkey PRIMARY KEY (plan_id, feature_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.plan_entitlements ADD CONSTRAINT plan_entitlements_plan_id_check CHECK ((plan_id = ANY (ARRAY['free'::text, 'premium'::text, 'elite'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_criticality_check CHECK ((criticality = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_engagement_target_unique UNIQUE (owner_id, engagement_id, target);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_notes_check CHECK ((char_length(notes) <= 2000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_owner_engagement_id_unique UNIQUE (owner_id, engagement_id, id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_steward_check CHECK ((char_length(steward) <= 120));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_target_check CHECK (((char_length(btrim(target)) >= 1) AND (char_length(btrim(target)) <= 500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_evidence ADD CONSTRAINT security_case_finding_evidence_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_evidence ADD CONSTRAINT security_case_finding_evidence_unique UNIQUE (owner_id, engagement_id, finding_id, evidence_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_history ADD CONSTRAINT security_case_finding_history_event_type_check CHECK ((event_type = ANY (ARRAY['created'::text, 'updated'::text, 'evidence_linked'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_history ADD CONSTRAINT security_case_finding_history_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_finding_retest_evidence_check CHECK (((status <> 'verified'::text) OR ((char_length(btrim(retest_note)) >= 12) AND (char_length(btrim(evidence)) >= 10))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_finding_risk_approval_check CHECK (((status <> 'accepted'::text) OR (char_length(btrim(risk_acceptance_note)) >= 12)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_evidence_check CHECK ((char_length(evidence) <= 4000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_owner_engagement_id_unique UNIQUE (owner_id, engagement_id, id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_recommendation_check CHECK ((char_length(recommendation) <= 4000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_remediation_owner_check CHECK ((char_length(remediation_owner) <= 120));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_retest_note_check CHECK ((char_length(retest_note) <= 2000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_risk_acceptance_note_check CHECK ((char_length(risk_acceptance_note) <= 2000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_severity_check CHECK ((severity = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_status_check CHECK ((status = ANY (ARRAY['open'::text, 'in-progress'::text, 'blocked'::text, 'verified'::text, 'accepted'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 180)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_budget ADD CONSTRAINT security_evidence_gateway_budget_daily_bytes_check CHECK (((daily_bytes >= 0) AND (daily_bytes <= 268435456)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_budget ADD CONSTRAINT security_evidence_gateway_budget_daily_requests_check CHECK (((daily_requests >= 0) AND (daily_requests <= 256)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_budget ADD CONSTRAINT security_evidence_gateway_budget_minute_requests_check CHECK (((minute_requests >= 0) AND (minute_requests <= 20)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_budget ADD CONSTRAINT security_evidence_gateway_budget_pkey PRIMARY KEY (owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_digests ADD CONSTRAINT security_evidence_gateway_digests_byte_count_check CHECK (((byte_count >= 1) AND (byte_count <= 20971520)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_digests ADD CONSTRAINT security_evidence_gateway_digests_pkey PRIMARY KEY (storage_path);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_digests ADD CONSTRAINT security_evidence_gateway_digests_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_digests ADD CONSTRAINT security_evidence_gateway_digests_storage_path_check CHECK (((length(storage_path) >= 1) AND (length(storage_path) <= 400)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_global_budget ADD CONSTRAINT security_evidence_gateway_global_budget_daily_bytes_check CHECK (((daily_bytes >= 0) AND (daily_bytes <= 1073741824)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_global_budget ADD CONSTRAINT security_evidence_gateway_global_budget_daily_requests_check CHECK (((daily_requests >= 0) AND (daily_requests <= 1024)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_global_budget ADD CONSTRAINT security_evidence_gateway_global_budget_minute_requests_check CHECK (((minute_requests >= 0) AND (minute_requests <= 60)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_global_budget ADD CONSTRAINT security_evidence_gateway_global_budget_pkey PRIMARY KEY (singleton);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_global_budget ADD CONSTRAINT security_evidence_gateway_global_budget_singleton_check CHECK (singleton);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_evidence_gateway_receipts ADD CONSTRAINT security_evidence_gateway_receipts_pkey PRIMARY KEY (owner_id, request_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_scanner_budget ADD CONSTRAINT security_scanner_budget_budget_key_check CHECK (((budget_key = 'global'::text) OR (budget_key ~ '^owner:[0-9a-f-]{36}$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_scanner_budget ADD CONSTRAINT security_scanner_budget_daily_requests_check CHECK (((daily_requests >= 0) AND (daily_requests <= 300)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_scanner_budget ADD CONSTRAINT security_scanner_budget_minute_requests_check CHECK (((minute_requests >= 0) AND (minute_requests <= 15)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_scanner_budget ADD CONSTRAINT security_scanner_budget_pkey PRIMARY KEY (budget_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendment_review_consistency CHECK ((((status = 'pending'::text) AND (reviewed_at IS NULL) AND (reviewed_by IS NULL)) OR ((status = 'reviewed'::text) AND (reviewed_at IS NOT NULL) AND (reviewed_by IS NOT NULL))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_category_check CHECK ((category = ANY (ARRAY['scope'::text, 'requirements'::text, 'timeframe'::text, 'constraints'::text, 'other'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_details_check CHECK (((char_length(btrim(details)) >= 30) AND (char_length(btrim(details)) <= 2500)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'reviewed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_summary_check CHECK (((char_length(btrim(summary)) >= 10) AND (char_length(btrim(summary)) <= 160)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.tool_request_claims ADD CONSTRAINT tool_request_claims_credits_charged_check CHECK ((credits_charged >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.tool_request_claims ADD CONSTRAINT tool_request_claims_feature_key_check CHECK ((feature_key ~ '^[a-z0-9][a-z0-9._-]{0,99}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.tool_request_claims ADD CONSTRAINT tool_request_claims_key_length CHECK (((length(idempotency_key) >= 1) AND (length(idempotency_key) <= 200)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.tool_request_claims ADD CONSTRAINT tool_request_claims_pkey PRIMARY KEY (user_id, idempotency_key);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_activity ADD CONSTRAINT workspace_activity_event_type_check CHECK ((event_type = ANY (ARRAY['project_created'::text, 'project_updated'::text, 'task_created'::text, 'task_updated'::text, 'task_deleted'::text, 'item_created'::text, 'item_updated'::text, 'item_deleted'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_activity ADD CONSTRAINT workspace_activity_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_batch_index_check CHECK (((batch_index >= 0) AND (batch_index <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_payload_md5_check CHECK ((payload_md5 ~ '^[0-9a-f]{32}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_phase_check CHECK ((phase = ANY (ARRAY['tasks'::text, 'items'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_pkey PRIMARY KEY (session_id, phase, batch_index);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_row_count_check CHECK (((row_count >= 1) AND (row_count <= 25)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_step_count_check CHECK (((step_count >= 0) AND (step_count <= 750)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_file_index_check CHECK (((file_index >= 0) AND (file_index <= 7)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_mime_type_check CHECK ((mime_type = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text, 'image/webp'::text, 'text/plain'::text, 'text/csv'::text, 'application/json'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_pkey PRIMARY KEY (session_id, file_index);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_sha256_check CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_size_bytes_check CHECK (((size_bytes >= 1) AND (size_bytes <= 5242880)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_storage_path_key UNIQUE (storage_path);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 160)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_baseline_signature_check CHECK (((baseline_signature IS NULL) OR (baseline_signature ~ '^[0-9a-f]{32}$'::text)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_expected_files_check CHECK (((expected_files >= 0) AND (expected_files <= 8)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_expected_items_check CHECK (((expected_items >= 0) AND (expected_items <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_expected_steps_check CHECK (((expected_steps >= 0) AND (expected_steps <= 30000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_expected_tasks_check CHECK (((expected_tasks >= 0) AND (expected_tasks <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_hold_reason_check CHECK ((char_length(hold_reason) <= 300));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_owner_id_source_sha256_key UNIQUE (owner_id, source_sha256);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_project_id_key UNIQUE (project_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_source_sha256_check CHECK ((source_sha256 ~ '^[0-9a-f]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_source_version_check CHECK ((source_version = ANY (ARRAY[1, 2, 3])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'complete'::text, 'discarding'::text, 'held'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_kind_check CHECK ((kind = ANY (ARRAY['note'::text, 'link'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_revision_check CHECK ((revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 160)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_unique_version UNIQUE (item_id, revision);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_kind_check CHECK ((kind = ANY (ARRAY['note'::text, 'link'::text, 'file'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_payload_check CHECK ((((kind = 'note'::text) AND ((char_length(btrim(COALESCE(note_text, ''::text))) >= 1) AND (char_length(btrim(COALESCE(note_text, ''::text))) <= 12000)) AND (target_url IS NULL) AND (storage_path IS NULL) AND (file_size IS NULL) AND (mime_type IS NULL)) OR ((kind = 'link'::text) AND (note_text IS NULL) AND (storage_path IS NULL) AND (file_size IS NULL) AND (mime_type IS NULL) AND ((char_length(COALESCE(target_url, ''::text)) >= 2) AND (char_length(COALESCE(target_url, ''::text)) <= 2000)) AND ((target_url ~ '^https://[^[:space:]]+$'::text) OR (target_url ~ '^/[^/[:space:]][^[:space:]]*$'::text))) OR ((kind = 'file'::text) AND (note_text IS NULL) AND (target_url IS NULL) AND ((file_size >= 1) AND (file_size <= 5242880)) AND (mime_type = ANY (ARRAY['application/pdf'::text, 'image/png'::text, 'image/jpeg'::text, 'image/webp'::text, 'text/plain'::text, 'text/csv'::text, 'application/json'::text])) AND (storage_path ~~ ((((owner_id)::text || '/'::text) || (project_id)::text) || '/%'::text)))));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_revision_check CHECK ((revision > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_storage_path_key UNIQUE (storage_path);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 160)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_projects ADD CONSTRAINT workspace_projects_description_check CHECK ((char_length(description) <= 2000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_projects ADD CONSTRAINT workspace_projects_id_owner_id_key UNIQUE (id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_projects ADD CONSTRAINT workspace_projects_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 120)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_projects ADD CONSTRAINT workspace_projects_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_projects ADD CONSTRAINT workspace_projects_status_check CHECK ((status = ANY (ARRAY['active'::text, 'archived'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_archive_sha256_check CHECK ((archive_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_check CHECK ((((source_tasks + current_tasks) >= 0) AND ((source_tasks + current_tasks) <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_check1 CHECK ((((source_items + current_items) >= 0) AND ((source_items + current_items) <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_check2 CHECK (((((source_tasks + current_tasks) + source_items) + current_items) > 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_check3 CHECK ((checklist_steps <= ((source_tasks + current_tasks) * 30)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_checklist_steps_check CHECK (((checklist_steps >= 0) AND (checklist_steps <= 30000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_current_items_check CHECK (((current_items >= 0) AND (current_items <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_current_tasks_check CHECK (((current_tasks >= 0) AND (current_tasks <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_event_type_check CHECK ((event_type = 'archive_prepared'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_excluded_files_check CHECK (((excluded_files >= 0) AND (excluded_files <= 2000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_owner_id_archive_sha256_key UNIQUE (owner_id, archive_sha256);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_payload_sha256_check CHECK ((payload_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_snapshot_sha256_check CHECK ((snapshot_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_source_items_check CHECK (((source_items >= 0) AND (source_items <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_source_sha256_check CHECK ((source_sha256 ~ '^[a-f0-9]{64}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_source_tasks_check CHECK (((source_tasks >= 0) AND (source_tasks <= 1000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_task_steps ADD CONSTRAINT workspace_task_steps_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_task_steps ADD CONSTRAINT workspace_task_steps_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 180)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_details_check CHECK ((char_length(details) <= 4000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_status_check CHECK ((status = ANY (ARRAY['todo'::text, 'in_progress'::text, 'done'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 200)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_events ADD CONSTRAINT workspace_team_events_event_type_check CHECK ((event_type = ANY (ARRAY['space_created'::text, 'space_archived'::text, 'space_reopened'::text, 'invite_created'::text, 'invite_revoked'::text, 'member_joined'::text, 'member_removed'::text, 'role_changed'::text, 'task_created'::text, 'task_updated'::text, 'task_deleted'::text, 'task_assigned'::text, 'task_unassigned'::text, 'comment_posted'::text, 'comment_redacted'::text, 'step_added'::text, 'step_checked'::text, 'step_unchecked'::text, 'step_removed'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_events ADD CONSTRAINT workspace_team_events_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_check CHECK (((consumed_by IS NULL) = (consumed_at IS NULL)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_role_check CHECK ((role = ANY (ARRAY['viewer'::text, 'editor'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_token_hash_check CHECK ((token_hash ~ '^[a-f0-9]{32}$'::text));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_token_hash_key UNIQUE (token_hash);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_members ADD CONSTRAINT workspace_team_members_pkey PRIMARY KEY (space_id, user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_members ADD CONSTRAINT workspace_team_members_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'editor'::text, 'viewer'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_read_cursors ADD CONSTRAINT workspace_team_read_cursors_last_seen_event_id_check CHECK ((last_seen_event_id >= 0));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_read_cursors ADD CONSTRAINT workspace_team_read_cursors_pkey PRIMARY KEY (space_id, user_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_spaces ADD CONSTRAINT workspace_team_spaces_description_check CHECK ((char_length(description) <= 2000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_spaces ADD CONSTRAINT workspace_team_spaces_name_check CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 120)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_spaces ADD CONSTRAINT workspace_team_spaces_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_spaces ADD CONSTRAINT workspace_team_spaces_status_check CHECK ((status = ANY (ARRAY['active'::text, 'archived'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_comments ADD CONSTRAINT workspace_team_task_comments_body_check CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 2000)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_comments ADD CONSTRAINT workspace_team_task_comments_check CHECK (((redacted_at IS NULL) = (redacted_by IS NULL)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_comments ADD CONSTRAINT workspace_team_task_comments_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_check CHECK (((done_by IS NULL) = (completed_at IS NULL)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_check1 CHECK ((done = (completed_at IS NOT NULL)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 180)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_details_check CHECK ((char_length(details) <= 4000));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_id_space_unique UNIQUE (id, space_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_pkey PRIMARY KEY (id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_status_check CHECK ((status = ANY (ARRAY['todo'::text, 'in_progress'::text, 'done'::text])));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_title_check CHECK (((char_length(btrim(title)) >= 1) AND (char_length(btrim(title)) <= 200)));
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;

-- CONSTRAINTS (FK)
DO $sync$ BEGIN
  ALTER TABLE public.conversation_sessions ADD CONSTRAINT conversation_sessions_document_id_user_id_fkey FOREIGN KEY (document_id, user_id) REFERENCES ai_documents(id, user_id) ON DELETE SET NULL (document_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.chat_history ADD CONSTRAINT chat_history_document_id_user_id_fkey FOREIGN KEY (document_id, user_id) REFERENCES ai_documents(id, user_id) ON DELETE SET NULL (document_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.chat_history ADD CONSTRAINT chat_history_session_id_user_id_fkey FOREIGN KEY (session_id, user_id) REFERENCES conversation_sessions(id, user_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_run_id_fkey FOREIGN KEY (run_id) REFERENCES automation_runs(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_trigger_id_fkey FOREIGN KEY (trigger_id) REFERENCES automation_webhook_triggers(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_approval_requests ADD CONSTRAINT automation_approval_requests_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_audit_exports ADD CONSTRAINT automation_audit_exports_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_bulk_workflow_receipts ADD CONSTRAINT automation_bulk_workflow_receipts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_package_id_fkey FOREIGN KEY (package_id) REFERENCES automation_case_audit_packages(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_review_id_fkey FOREIGN KEY (review_id) REFERENCES automation_case_audit_reviews(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_handoffs ADD CONSTRAINT automation_case_audit_handoffs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES automation_incident_evidence(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES automation_incidents(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_packages ADD CONSTRAINT automation_case_audit_packages_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_package_id_fkey FOREIGN KEY (package_id) REFERENCES automation_case_audit_packages(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_case_audit_reviews ADD CONSTRAINT automation_case_audit_reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_connections ADD CONSTRAINT automation_github_issue_connections_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_drafts ADD CONSTRAINT automation_github_issue_drafts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES automation_github_issue_drafts(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_github_issue_status_checks ADD CONSTRAINT automation_github_issue_status_checks_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES automation_incidents(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES automation_investigation_plans(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_closure_decisions ADD CONSTRAINT automation_incident_closure_decisions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES automation_incidents(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_events ADD CONSTRAINT automation_incident_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES automation_incidents(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_evidence ADD CONSTRAINT automation_incident_evidence_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_evidence_id_fkey FOREIGN KEY (evidence_id) REFERENCES automation_incident_evidence(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES automation_incidents(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES automation_investigation_plans(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incident_reopen_decisions ADD CONSTRAINT automation_incident_reopen_decisions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_incidents ADD CONSTRAINT automation_incidents_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES automation_investigation_plans(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_events ADD CONSTRAINT automation_investigation_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_incident_id_fkey FOREIGN KEY (incident_id) REFERENCES automation_incidents(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_investigation_plans ADD CONSTRAINT automation_investigation_plans_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_calls ADD CONSTRAINT automation_provider_calls_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_provider_policies ADD CONSTRAINT automation_provider_policies_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_recovery_reviews ADD CONSTRAINT automation_recovery_reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_schedule_id_fkey FOREIGN KEY (schedule_id) REFERENCES automation_schedules(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_webhook_trigger_id_fkey FOREIGN KEY (webhook_trigger_id) REFERENCES automation_webhook_triggers(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_runs ADD CONSTRAINT automation_runs_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_outputs ADD CONSTRAINT automation_schedule_outputs_run_id_fkey FOREIGN KEY (run_id) REFERENCES automation_runs(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_outputs ADD CONSTRAINT automation_schedule_outputs_schedule_id_fkey FOREIGN KEY (schedule_id) REFERENCES automation_schedules(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_outputs ADD CONSTRAINT automation_schedule_outputs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedule_quarantines ADD CONSTRAINT automation_schedule_quarantines_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_schedules ADD CONSTRAINT automation_schedules_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_instantiations ADD CONSTRAINT automation_template_instantiations_template_id_fkey FOREIGN KEY (template_id) REFERENCES automation_template_catalog(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_instantiations ADD CONSTRAINT automation_template_instantiations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_template_instantiations ADD CONSTRAINT automation_template_instantiations_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_webhook_triggers ADD CONSTRAINT automation_webhook_triggers_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_policies ADD CONSTRAINT automation_workflow_policies_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_policies ADD CONSTRAINT automation_workflow_policies_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflow_previews ADD CONSTRAINT automation_workflow_previews_workflow_id_fkey FOREIGN KEY (workflow_id) REFERENCES automation_workflows(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_source_template_id_fkey FOREIGN KEY (source_template_id) REFERENCES automation_template_catalog(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.automation_workflows ADD CONSTRAINT automation_workflows_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_holds ADD CONSTRAINT cloud_capacity_holds_owner_id_slot_plan_instance_id_fkey FOREIGN KEY (owner_id, slot, plan_instance_id) REFERENCES cloud_resource_plans(owner_id, slot, plan_instance_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_capacity_recovery ADD CONSTRAINT cloud_capacity_recovery_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_provider_connection_intents ADD CONSTRAINT cloud_provider_connection_intents_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_resource_plans_owner_id_provider_environment_fkey FOREIGN KEY (owner_id, provider, environment) REFERENCES cloud_provider_connection_intents(owner_id, provider, environment) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_accounts ADD CONSTRAINT credit_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_original_transaction_id_fkey FOREIGN KEY (original_transaction_id) REFERENCES credit_ledger(transaction_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_hosted_spend_reservations ADD CONSTRAINT ctf_hosted_spend_reservations_session_id_fkey FOREIGN KEY (session_id) REFERENCES ctf_range_sessions(id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_session_id_fkey FOREIGN KEY (session_id) REFERENCES ctf_range_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_observations ADD CONSTRAINT ctf_http_assessment_observations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_results ADD CONSTRAINT ctf_http_assessment_results_session_id_fkey FOREIGN KEY (session_id) REFERENCES ctf_http_assessment_observations(session_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_http_assessment_results ADD CONSTRAINT ctf_http_assessment_results_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_access_grants ADD CONSTRAINT ctf_range_access_grants_session_id_fkey FOREIGN KEY (session_id) REFERENCES ctf_range_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_access_grants ADD CONSTRAINT ctf_range_access_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_range_sessions ADD CONSTRAINT ctf_range_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verified_solves ADD CONSTRAINT ctf_verified_solves_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.ctf_verify_rate ADD CONSTRAINT ctf_verify_rate_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_enrollment_events ADD CONSTRAINT docker_agent_enrollment_events_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES docker_agent_registrations(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_enrollment_events ADD CONSTRAINT docker_agent_enrollment_events_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_report_events ADD CONSTRAINT docker_agent_event_owner FOREIGN KEY (agent_id, owner_id) REFERENCES docker_agent_registrations(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_agent_registrations_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_report_events ADD CONSTRAINT docker_agent_report_events_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_report_owner FOREIGN KEY (agent_id, owner_id) REFERENCES docker_agent_registrations(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_reports ADD CONSTRAINT docker_agent_reports_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claim_agent_owner FOREIGN KEY (agent_id, owner_id) REFERENCES docker_agent_registrations(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claim_request_owner FOREIGN KEY (request_id, owner_id) REFERENCES docker_control_requests(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_claims ADD CONSTRAINT docker_command_claims_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_command_nonces ADD CONSTRAINT docker_command_nonces_agent_id_fkey FOREIGN KEY (agent_id) REFERENCES docker_agent_registrations(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_events ADD CONSTRAINT docker_control_event_request_owner FOREIGN KEY (request_id, owner_id) REFERENCES docker_control_requests(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_events ADD CONSTRAINT docker_control_events_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_policies ADD CONSTRAINT docker_control_policies_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_request_agent_owner FOREIGN KEY (agent_id, owner_id) REFERENCES docker_agent_registrations(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_control_requests ADD CONSTRAINT docker_control_requests_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_identity_workspaces ADD CONSTRAINT docker_identity_workspaces_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incident_claim_owner FOREIGN KEY (claim_id, owner_id) REFERENCES docker_command_claims(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incident_events ADD CONSTRAINT docker_lab_incident_event_owner FOREIGN KEY (incident_id, owner_id) REFERENCES docker_lab_incidents(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incident_events ADD CONSTRAINT docker_lab_incident_events_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_lab_incidents ADD CONSTRAINT docker_lab_incidents_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_agent_registrations ADD CONSTRAINT docker_registration_workspace_owner FOREIGN KEY (workspace_id, owner_id) REFERENCES docker_identity_workspaces(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_review_events ADD CONSTRAINT docker_release_review_events_review_id_owner_id_fkey FOREIGN KEY (review_id, owner_id) REFERENCES docker_release_reviews(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_review_id_owner_id_fkey FOREIGN KEY (review_id, owner_id) REFERENCES docker_release_reviews(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviewer_assignments ADD CONSTRAINT docker_release_reviewer_assignments_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.docker_release_reviews ADD CONSTRAINT docker_release_reviews_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_final_grades ADD CONSTRAINT education_final_grades_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES user_attempts(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_instructor_grants ADD CONSTRAINT education_instructor_grants_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_instructor_grants ADD CONSTRAINT education_instructor_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_courses ADD CONSTRAINT education_lms_courses_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES teachers(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_enrollments ADD CONSTRAINT education_lms_enrollments_course_id_fkey FOREIGN KEY (course_id) REFERENCES education_lms_courses(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_enrollments ADD CONSTRAINT education_lms_enrollments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_lms_progress ADD CONSTRAINT education_lms_progress_course_id_user_id_fkey FOREIGN KEY (course_id, user_id) REFERENCES education_lms_enrollments(course_id, user_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_publication_requests ADD CONSTRAINT education_publication_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_publication_requests ADD CONSTRAINT education_publication_requests_teacher_id_fkey FOREIGN KEY (teacher_id) REFERENCES teachers(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_publication_requests ADD CONSTRAINT education_publication_requests_test_id_fkey FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_test_enrollments ADD CONSTRAINT education_test_enrollments_enrolled_by_fkey FOREIGN KEY (enrolled_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_test_enrollments ADD CONSTRAINT education_test_enrollments_test_id_fkey FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_test_enrollments ADD CONSTRAINT education_test_enrollments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_grade_retry ADD CONSTRAINT education_worker_grade_retry_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES user_attempts(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_worker_requeue_receipts ADD CONSTRAINT education_worker_requeue_receipts_attempt_id_fkey FOREIGN KEY (attempt_id) REFERENCES user_attempts(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_written_reviews ADD CONSTRAINT education_written_reviews_answer_id_fkey FOREIGN KEY (answer_id) REFERENCES user_answers(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.education_written_reviews ADD CONSTRAINT education_written_reviews_reviewer_user_id_fkey FOREIGN KEY (reviewer_user_id) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_assets ADD CONSTRAINT security_case_assets_parent_fk FOREIGN KEY (owner_id, engagement_id) REFERENCES pentest_engagements(owner_id, id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_evidence ADD CONSTRAINT security_case_finding_evidence_finding_fk FOREIGN KEY (owner_id, engagement_id, finding_id) REFERENCES security_case_findings(owner_id, engagement_id, id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_evidence ADD CONSTRAINT security_case_finding_evidence_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_evidence ADD CONSTRAINT security_case_finding_evidence_private_object_fk FOREIGN KEY (owner_id, engagement_id, evidence_id) REFERENCES pentest_evidence(owner_id, engagement_id, id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_history ADD CONSTRAINT security_case_finding_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_history ADD CONSTRAINT security_case_finding_history_finding_fk FOREIGN KEY (owner_id, engagement_id, finding_id) REFERENCES security_case_findings(owner_id, engagement_id, id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_finding_history ADD CONSTRAINT security_case_finding_history_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_asset_fk FOREIGN KEY (owner_id, engagement_id, asset_id) REFERENCES security_case_assets(owner_id, engagement_id, id) ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.security_case_findings ADD CONSTRAINT security_case_findings_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_request_id_fkey FOREIGN KEY (request_id) REFERENCES service_requests(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.service_brief_amendments ADD CONSTRAINT service_brief_amendments_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.tool_request_claims ADD CONSTRAINT tool_request_claims_transaction_id_fkey FOREIGN KEY (transaction_id) REFERENCES credit_ledger(transaction_id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.tool_request_claims ADD CONSTRAINT tool_request_claims_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_activity ADD CONSTRAINT workspace_activity_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_batches ADD CONSTRAINT workspace_import_batches_session_id_fkey FOREIGN KEY (session_id) REFERENCES workspace_import_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_files ADD CONSTRAINT workspace_import_files_session_id_fkey FOREIGN KEY (session_id) REFERENCES workspace_import_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_import_sessions ADD CONSTRAINT workspace_import_sessions_project_id_owner_id_fkey FOREIGN KEY (project_id, owner_id) REFERENCES workspace_projects(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_item_id_fkey FOREIGN KEY (item_id) REFERENCES workspace_items(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_item_revisions ADD CONSTRAINT workspace_item_revisions_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_items ADD CONSTRAINT workspace_items_project_id_owner_id_fkey FOREIGN KEY (project_id, owner_id) REFERENCES workspace_projects(id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_projects ADD CONSTRAINT workspace_projects_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receip_source_project_id_owner_id_fkey FOREIGN KEY (source_project_id, owner_id) REFERENCES workspace_projects(id, owner_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_reconciliation_receipts ADD CONSTRAINT workspace_reconciliation_receipts_source_session_id_fkey FOREIGN KEY (source_session_id) REFERENCES workspace_import_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_task_steps ADD CONSTRAINT workspace_task_steps_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_task_steps ADD CONSTRAINT workspace_task_steps_task_id_fkey FOREIGN KEY (task_id) REFERENCES workspace_tasks(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_tasks ADD CONSTRAINT workspace_tasks_project_id_owner_id_fkey FOREIGN KEY (project_id, owner_id) REFERENCES workspace_projects(id, owner_id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_events ADD CONSTRAINT workspace_team_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_events ADD CONSTRAINT workspace_team_events_space_id_fkey FOREIGN KEY (space_id) REFERENCES workspace_team_spaces(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_consumed_by_fkey FOREIGN KEY (consumed_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_invites ADD CONSTRAINT workspace_team_invites_space_id_fkey FOREIGN KEY (space_id) REFERENCES workspace_team_spaces(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_members ADD CONSTRAINT workspace_team_members_space_id_fkey FOREIGN KEY (space_id) REFERENCES workspace_team_spaces(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_members ADD CONSTRAINT workspace_team_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_read_cursors ADD CONSTRAINT workspace_team_read_cursors_space_id_user_id_fkey FOREIGN KEY (space_id, user_id) REFERENCES workspace_team_members(space_id, user_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_spaces ADD CONSTRAINT workspace_team_spaces_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_comments ADD CONSTRAINT workspace_team_task_comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_comments ADD CONSTRAINT workspace_team_task_comments_redacted_by_fkey FOREIGN KEY (redacted_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_comments ADD CONSTRAINT workspace_team_task_comments_task_id_space_id_fkey FOREIGN KEY (task_id, space_id) REFERENCES workspace_team_tasks(id, space_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_done_by_fkey FOREIGN KEY (done_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_task_steps ADD CONSTRAINT workspace_team_task_steps_task_id_space_id_fkey FOREIGN KEY (task_id, space_id) REFERENCES workspace_team_tasks(id, space_id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE public.workspace_team_tasks ADD CONSTRAINT workspace_team_tasks_space_id_fkey FOREIGN KEY (space_id) REFERENCES workspace_team_spaces(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;

-- INDEXES
CREATE INDEX IF NOT EXISTS automation_approvals_owner_pending ON public.automation_approval_requests USING btree (user_id, created_at DESC) WHERE (status = 'pending'::text);
CREATE INDEX IF NOT EXISTS automation_approvals_owner_recent ON public.automation_approval_requests USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_approval_retention_date ON public.automation_approval_requests USING btree (created_at) WHERE (status <> 'pending'::text);
CREATE INDEX IF NOT EXISTS automation_export_owner_recent ON public.automation_audit_exports USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_bulk_owner_recent ON public.automation_bulk_workflow_receipts USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_case_audit_handoffs_owner_pkg ON public.automation_case_audit_handoffs USING btree (user_id, package_id, sequence DESC);
CREATE INDEX IF NOT EXISTS automation_case_audit_packages_owner_case ON public.automation_case_audit_packages USING btree (user_id, incident_id, sequence DESC);
CREATE INDEX IF NOT EXISTS automation_case_audit_packages_owner_recent ON public.automation_case_audit_packages USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_case_audit_reviews_owner_pkg ON public.automation_case_audit_reviews USING btree (user_id, package_id, sequence DESC);
CREATE INDEX IF NOT EXISTS automation_issues_owner_recent ON public.automation_github_issue_drafts USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_issues_pending ON public.automation_github_issue_drafts USING btree (user_id, created_at DESC) WHERE (status = 'pending'::text);
CREATE INDEX IF NOT EXISTS automation_github_check_owner_recent ON public.automation_github_issue_status_checks USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_closure_decisions_owner_case_latest ON public.automation_incident_closure_decisions USING btree (user_id, incident_id, decision_sequence DESC);
CREATE INDEX IF NOT EXISTS automation_events_owner_incident ON public.automation_incident_events USING btree (user_id, incident_id, id DESC);
CREATE INDEX IF NOT EXISTS automation_incident_evidence_case_idx ON public.automation_incident_evidence USING btree (user_id, incident_id, captured_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS automation_incident_evidence_owner_recent_idx ON public.automation_incident_evidence USING btree (user_id, captured_at DESC);
CREATE INDEX IF NOT EXISTS automation_reopen_owner_case_latest ON public.automation_incident_reopen_decisions USING btree (user_id, incident_id, decision_sequence DESC);
CREATE INDEX IF NOT EXISTS automation_incident_owner_status_time ON public.automation_incidents USING btree (user_id, status, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS automation_incidents_owner_creation_cursor ON public.automation_incidents USING btree (user_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX IF NOT EXISTS automation_plan_step_once ON public.automation_investigation_events USING btree (plan_id, step_kind) WHERE (kind = 'step_acknowledged'::text);
CREATE INDEX IF NOT EXISTS automation_plan_events_owner ON public.automation_investigation_events USING btree (user_id, plan_id, id);
CREATE INDEX IF NOT EXISTS automation_plan_owner_time ON public.automation_investigation_plans USING btree (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS automation_provider_owner_recent ON public.automation_provider_calls USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_provider_retention ON public.automation_provider_calls USING btree (created_at);
CREATE INDEX IF NOT EXISTS automation_recovery_reviews_owner_time ON public.automation_recovery_reviews USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_runs_owner_recent ON public.automation_runs USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_schedule_outputs_expiry ON public.automation_schedule_outputs USING btree (expires_at);
CREATE INDEX IF NOT EXISTS automation_quarantine_owner_time ON public.automation_schedule_quarantines USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_schedules_owner_idx ON public.automation_schedules USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_schedules_due_idx ON public.automation_schedules USING btree (next_run_at, id) WHERE (enabled = true);
CREATE INDEX IF NOT EXISTS automation_webhook_owner_idx ON public.automation_webhook_triggers USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_preview_owner_time ON public.automation_workflow_previews USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS automation_workflows_owner_updated ON public.automation_workflows USING btree (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS credit_ledger_user_created_idx ON public.credit_ledger USING btree (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS credit_ledger_user_type_idx ON public.credit_ledger USING btree (user_id, transaction_type, created_at DESC);
CREATE INDEX IF NOT EXISTS ctf_hosted_spend_rolling_24h_idx ON public.ctf_hosted_spend_reservations USING btree (reserved_at);
CREATE INDEX IF NOT EXISTS ctf_range_access_grants_session_idx ON public.ctf_range_access_grants USING btree (session_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS ctf_range_access_grants_user_rate_idx ON public.ctf_range_access_grants USING btree (user_id, issued_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS ctf_range_sessions_one_active_per_user ON public.ctf_range_sessions USING btree (user_id) WHERE (status = ANY (ARRAY['queued'::text, 'provisioning'::text, 'running'::text, 'stopping'::text]));
CREATE INDEX IF NOT EXISTS ctf_range_sessions_queue_idx ON public.ctf_range_sessions USING btree (requested_at, id) WHERE (status = 'queued'::text);
CREATE INDEX IF NOT EXISTS ctf_range_sessions_user_recent_idx ON public.ctf_range_sessions USING btree (user_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS ctf_range_sessions_claimed_24h_idx ON public.ctf_range_sessions USING btree (claimed_at) WHERE (claimed_at IS NOT NULL);
CREATE INDEX IF NOT EXISTS ctf_verified_solves_user_time_idx ON public.ctf_verified_solves USING btree (user_id, solved_at DESC);
CREATE INDEX IF NOT EXISTS docker_agent_enrollment_events_owner_idx ON public.docker_agent_enrollment_events USING btree (owner_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS docker_agent_registrations_owner_idx ON public.docker_agent_registrations USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS docker_agent_registrations_workspace_idx ON public.docker_agent_registrations USING btree (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS docker_agent_report_events_agent_idx ON public.docker_agent_report_events USING btree (agent_id, id DESC);
CREATE INDEX IF NOT EXISTS docker_agent_reports_owner_idx ON public.docker_agent_reports USING btree (owner_id, last_received_at DESC);
CREATE INDEX IF NOT EXISTS docker_command_claims_agent_active ON public.docker_command_claims USING btree (agent_id, state, expires_at);
CREATE INDEX IF NOT EXISTS docker_command_claims_owner_recent ON public.docker_command_claims USING btree (owner_id, claimed_at DESC);
CREATE INDEX IF NOT EXISTS docker_command_nonces_seen ON public.docker_command_nonces USING btree (seen_at);
CREATE INDEX IF NOT EXISTS docker_control_events_owner_recent ON public.docker_control_events USING btree (owner_id, id DESC);
CREATE INDEX IF NOT EXISTS docker_control_requests_owner_recent ON public.docker_control_requests USING btree (owner_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS docker_control_requests_agent_state ON public.docker_control_requests USING btree (agent_id, state, expires_at);
CREATE INDEX IF NOT EXISTS docker_identity_workspaces_owner_idx ON public.docker_identity_workspaces USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS docker_lab_incident_events_recent ON public.docker_lab_incident_events USING btree (owner_id, id DESC);
CREATE INDEX IF NOT EXISTS docker_lab_incidents_owner_recent ON public.docker_lab_incidents USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS docker_release_review_events_recent ON public.docker_release_review_events USING btree (owner_id, id DESC);
CREATE INDEX IF NOT EXISTS docker_release_reviewer_assignments_reviewers ON public.docker_release_reviewer_assignments USING btree (reviewer_id, invited_at DESC);
CREATE INDEX IF NOT EXISTS docker_release_reviews_recent ON public.docker_release_reviews USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS education_lms_enrollments_user ON public.education_lms_enrollments USING btree (user_id, course_id) WHERE active;
CREATE INDEX IF NOT EXISTS security_case_assets_engagement_idx ON public.security_case_assets USING btree (owner_id, engagement_id, created_at DESC);
CREATE INDEX IF NOT EXISTS security_case_finding_evidence_lookup_idx ON public.security_case_finding_evidence USING btree (owner_id, engagement_id, finding_id);
CREATE INDEX IF NOT EXISTS security_case_finding_history_timeline_idx ON public.security_case_finding_history USING btree (owner_id, engagement_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS security_case_findings_asset_idx ON public.security_case_findings USING btree (owner_id, engagement_id, asset_id, created_at DESC);
CREATE INDEX IF NOT EXISTS security_case_findings_triage_idx ON public.security_case_findings USING btree (owner_id, engagement_id, status, severity, due_date);
CREATE INDEX IF NOT EXISTS service_brief_amendments_request_recent_idx ON public.service_brief_amendments USING btree (request_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS service_brief_amendments_pending_idx ON public.service_brief_amendments USING btree (request_id) WHERE (status = 'pending'::text);
CREATE INDEX IF NOT EXISTS service_brief_amendments_author_recent_idx ON public.service_brief_amendments USING btree (request_id, author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_activity_owner_recent_idx ON public.workspace_activity USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_import_sessions_owner_recent_idx ON public.workspace_import_sessions USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_revisions_item_recent_idx ON public.workspace_item_revisions USING btree (owner_id, item_id, revision DESC);
CREATE INDEX IF NOT EXISTS workspace_items_owner_project_idx ON public.workspace_items USING btree (owner_id, project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_projects_owner_updated_idx ON public.workspace_projects USING btree (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS workspace_projects_owner_pinned_updated_idx ON public.workspace_projects USING btree (owner_id, pinned DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS workspace_reconciliation_receipts_recent_idx ON public.workspace_reconciliation_receipts USING btree (owner_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS workspace_task_steps_owner_task_idx ON public.workspace_task_steps USING btree (owner_id, task_id, created_at, id);
CREATE INDEX IF NOT EXISTS workspace_tasks_owner_project_idx ON public.workspace_tasks USING btree (owner_id, project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_tasks_owner_focus_idx ON public.workspace_tasks USING btree (owner_id, status, due_on, priority, project_id);
CREATE INDEX IF NOT EXISTS workspace_team_events_recent_idx ON public.workspace_team_events USING btree (space_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS workspace_team_events_space_id_idx ON public.workspace_team_events USING btree (space_id, id DESC);
CREATE INDEX IF NOT EXISTS workspace_team_invites_space_idx ON public.workspace_team_invites USING btree (space_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS workspace_team_one_owner_idx ON public.workspace_team_members USING btree (space_id) WHERE (role = 'owner'::text);
CREATE INDEX IF NOT EXISTS workspace_team_members_user_idx ON public.workspace_team_members USING btree (user_id, space_id);
CREATE INDEX IF NOT EXISTS workspace_team_spaces_owner_idx ON public.workspace_team_spaces USING btree (owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS workspace_team_comments_task_recent_idx ON public.workspace_team_task_comments USING btree (task_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS workspace_team_steps_task_recent_idx ON public.workspace_team_task_steps USING btree (task_id, created_at, id);
CREATE INDEX IF NOT EXISTS workspace_team_tasks_recent_idx ON public.workspace_team_tasks USING btree (space_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS workspace_team_tasks_assignee_idx ON public.workspace_team_tasks USING btree (assignee_id, status, due_on);

-- TRIGGERS
DROP TRIGGER IF EXISTS automation_planned_incident_reopen_gate ON public.automation_incidents;
CREATE TRIGGER automation_planned_incident_reopen_gate BEFORE UPDATE OF status ON public.automation_incidents FOR EACH ROW EXECUTE FUNCTION automation_guard_planned_reopen();
DROP TRIGGER IF EXISTS automation_planned_incident_resolution_gate ON public.automation_incidents;
CREATE TRIGGER automation_planned_incident_resolution_gate BEFORE UPDATE OF status ON public.automation_incidents FOR EACH ROW EXECUTE FUNCTION automation_guard_planned_resolution();
DROP TRIGGER IF EXISTS automation_run_classification_guard ON public.automation_runs;
CREATE TRIGGER automation_run_classification_guard BEFORE UPDATE OF trigger_type ON public.automation_runs FOR EACH ROW EXECUTE FUNCTION automation_guard_run_classification();
DROP TRIGGER IF EXISTS ctf_range_revoke_access_on_status_change ON public.ctf_range_sessions;
CREATE TRIGGER ctf_range_revoke_access_on_status_change AFTER UPDATE OF status ON public.ctf_range_sessions FOR EACH ROW EXECUTE FUNCTION ctf_range_revoke_access_after_stop();
DROP TRIGGER IF EXISTS labs_runtime_binding ON public.ctf_range_sessions;
CREATE TRIGGER labs_runtime_binding AFTER UPDATE OF status ON public.ctf_range_sessions FOR EACH ROW WHEN (((old.status = 'provisioning'::text) AND (new.status = 'running'::text))) EXECUTE FUNCTION eternyx_labs_assessment_private.bind_runtime_access();
DROP TRIGGER IF EXISTS docker_release_history_compute_hash ON public.docker_release_review_events;
CREATE TRIGGER docker_release_history_compute_hash BEFORE INSERT ON public.docker_release_review_events FOR EACH ROW EXECUTE FUNCTION docker_release_event_before_insert();
DROP TRIGGER IF EXISTS docker_release_history_no_updates ON public.docker_release_review_events;
CREATE TRIGGER docker_release_history_no_updates BEFORE DELETE OR UPDATE ON public.docker_release_review_events FOR EACH ROW EXECUTE FUNCTION docker_release_event_prevent_mutation();
DROP TRIGGER IF EXISTS education_block_grade_truncate ON public.education_final_grades;
CREATE TRIGGER education_block_grade_truncate BEFORE TRUNCATE ON public.education_final_grades FOR EACH STATEMENT EXECUTE FUNCTION education_block_final_grade_bulk_erasure();
DROP TRIGGER IF EXISTS education_immutable_final_grade_row ON public.education_final_grades;
CREATE TRIGGER education_immutable_final_grade_row BEFORE DELETE OR UPDATE ON public.education_final_grades FOR EACH ROW EXECUTE FUNCTION education_block_final_grade_ledger_rewrite();
DROP TRIGGER IF EXISTS education_lock_final_review ON public.education_written_reviews;
CREATE TRIGGER education_lock_final_review BEFORE INSERT OR DELETE OR UPDATE ON public.education_written_reviews FOR EACH ROW EXECUTE FUNCTION education_reject_finalized_review_change();
DROP TRIGGER IF EXISTS security_case_guard_asset_scope_trg ON public.security_case_assets;
CREATE TRIGGER security_case_guard_asset_scope_trg BEFORE INSERT OR UPDATE ON public.security_case_assets FOR EACH ROW EXECUTE FUNCTION security_case_guard_asset_scope();
DROP TRIGGER IF EXISTS security_case_record_evidence_link_trg ON public.security_case_finding_evidence;
CREATE TRIGGER security_case_record_evidence_link_trg AFTER INSERT ON public.security_case_finding_evidence FOR EACH ROW EXECUTE FUNCTION security_case_record_evidence_link();
DROP TRIGGER IF EXISTS security_case_guard_finding_scope_trg ON public.security_case_findings;
CREATE TRIGGER security_case_guard_finding_scope_trg BEFORE INSERT OR UPDATE ON public.security_case_findings FOR EACH ROW EXECUTE FUNCTION security_case_guard_finding_scope();
DROP TRIGGER IF EXISTS security_case_record_finding_history_trg ON public.security_case_findings;
CREATE TRIGGER security_case_record_finding_history_trg AFTER INSERT OR UPDATE ON public.security_case_findings FOR EACH ROW EXECUTE FUNCTION security_case_record_finding_history();
DROP TRIGGER IF EXISTS service_brief_amendment_burst_guard ON public.service_brief_amendments;
CREATE TRIGGER service_brief_amendment_burst_guard BEFORE INSERT ON public.service_brief_amendments FOR EACH ROW EXECUTE FUNCTION eternyx_private.guard_service_brief_amendment_burst();
DROP TRIGGER IF EXISTS service_brief_amendment_stamp_review ON public.service_brief_amendments;
CREATE TRIGGER service_brief_amendment_stamp_review BEFORE UPDATE OF status ON public.service_brief_amendments FOR EACH ROW EXECUTE FUNCTION eternyx_private.stamp_service_brief_review();
DROP TRIGGER IF EXISTS workspace_import_checkpoint_batches ON public.workspace_import_batches;
CREATE TRIGGER workspace_import_checkpoint_batches AFTER INSERT ON public.workspace_import_batches FOR EACH ROW EXECUTE FUNCTION workspace_import_advance_checkpoint();
DROP TRIGGER IF EXISTS workspace_import_checkpoint_registered_files ON public.workspace_import_files;
CREATE TRIGGER workspace_import_checkpoint_registered_files AFTER UPDATE OF registered ON public.workspace_import_files FOR EACH ROW EXECUTE FUNCTION workspace_import_advance_checkpoint();
DROP TRIGGER IF EXISTS workspace_import_checkpoint_session ON public.workspace_import_sessions;
CREATE TRIGGER workspace_import_checkpoint_session AFTER INSERT ON public.workspace_import_sessions FOR EACH ROW EXECUTE FUNCTION workspace_import_set_initial_checkpoint();
DROP TRIGGER IF EXISTS workspace_import_status_transition_guard ON public.workspace_import_sessions;
CREATE TRIGGER workspace_import_status_transition_guard BEFORE UPDATE OF status ON public.workspace_import_sessions FOR EACH ROW EXECUTE FUNCTION workspace_import_status_transition_guard();
DROP TRIGGER IF EXISTS workspace_items_activity ON public.workspace_items;
CREATE TRIGGER workspace_items_activity AFTER INSERT OR DELETE ON public.workspace_items FOR EACH ROW EXECUTE FUNCTION workspace_record_activity();
DROP TRIGGER IF EXISTS workspace_items_activity_update ON public.workspace_items;
CREATE TRIGGER workspace_items_activity_update AFTER UPDATE ON public.workspace_items FOR EACH ROW EXECUTE FUNCTION workspace_record_activity();
DROP TRIGGER IF EXISTS workspace_items_limits_before_insert ON public.workspace_items;
CREATE TRIGGER workspace_items_limits_before_insert BEFORE INSERT ON public.workspace_items FOR EACH ROW EXECUTE FUNCTION workspace_enforce_owner_limits();
DROP TRIGGER IF EXISTS workspace_items_verify_upload ON public.workspace_items;
CREATE TRIGGER workspace_items_verify_upload BEFORE INSERT ON public.workspace_items FOR EACH ROW EXECUTE FUNCTION workspace_verify_file_upload();
DROP TRIGGER IF EXISTS workspace_items_version_before_update ON public.workspace_items;
CREATE TRIGGER workspace_items_version_before_update BEFORE UPDATE ON public.workspace_items FOR EACH ROW EXECUTE FUNCTION workspace_save_item_revision();
DROP TRIGGER IF EXISTS workspace_projects_activity ON public.workspace_projects;
CREATE TRIGGER workspace_projects_activity AFTER INSERT OR UPDATE ON public.workspace_projects FOR EACH ROW EXECUTE FUNCTION workspace_record_activity();
DROP TRIGGER IF EXISTS workspace_projects_archive_guard_before_update ON public.workspace_projects;
CREATE TRIGGER workspace_projects_archive_guard_before_update BEFORE UPDATE ON public.workspace_projects FOR EACH ROW EXECUTE FUNCTION workspace_project_archive_guard();
DROP TRIGGER IF EXISTS workspace_projects_limits_before_insert ON public.workspace_projects;
CREATE TRIGGER workspace_projects_limits_before_insert BEFORE INSERT ON public.workspace_projects FOR EACH ROW EXECUTE FUNCTION workspace_enforce_owner_limits();
DROP TRIGGER IF EXISTS workspace_projects_touch ON public.workspace_projects;
CREATE TRIGGER workspace_projects_touch BEFORE UPDATE ON public.workspace_projects FOR EACH ROW EXECUTE FUNCTION workspace_touch_updated_at();
DROP TRIGGER IF EXISTS workspace_task_steps_insert_limit ON public.workspace_task_steps;
CREATE TRIGGER workspace_task_steps_insert_limit BEFORE INSERT ON public.workspace_task_steps FOR EACH ROW EXECUTE FUNCTION workspace_check_step_limit();
DROP TRIGGER IF EXISTS workspace_task_steps_touch ON public.workspace_task_steps;
CREATE TRIGGER workspace_task_steps_touch BEFORE UPDATE ON public.workspace_task_steps FOR EACH ROW EXECUTE FUNCTION workspace_touch_updated_at();
DROP TRIGGER IF EXISTS workspace_task_completion_clock ON public.workspace_tasks;
CREATE TRIGGER workspace_task_completion_clock BEFORE INSERT OR UPDATE ON public.workspace_tasks FOR EACH ROW EXECUTE FUNCTION workspace_task_completion_clock();
DROP TRIGGER IF EXISTS workspace_tasks_activity ON public.workspace_tasks;
CREATE TRIGGER workspace_tasks_activity AFTER INSERT OR DELETE OR UPDATE ON public.workspace_tasks FOR EACH ROW EXECUTE FUNCTION workspace_record_activity();
DROP TRIGGER IF EXISTS workspace_tasks_limits_before_insert ON public.workspace_tasks;
CREATE TRIGGER workspace_tasks_limits_before_insert BEFORE INSERT ON public.workspace_tasks FOR EACH ROW EXECUTE FUNCTION workspace_enforce_owner_limits();
DROP TRIGGER IF EXISTS workspace_tasks_touch ON public.workspace_tasks;
CREATE TRIGGER workspace_tasks_touch BEFORE UPDATE ON public.workspace_tasks FOR EACH ROW EXECUTE FUNCTION workspace_touch_updated_at();
DROP TRIGGER IF EXISTS workspace_team_task_assignment_event ON public.workspace_team_tasks;
CREATE TRIGGER workspace_team_task_assignment_event AFTER UPDATE OF assignee_id ON public.workspace_team_tasks FOR EACH ROW EXECUTE FUNCTION workspace_team_assignment_event();

-- RLS
ALTER TABLE public.automation_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_audit_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_bulk_workflow_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_case_audit_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_case_audit_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_case_audit_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_github_issue_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_github_issue_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_github_issue_status_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_incident_closure_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_incident_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_incident_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_incident_reopen_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_investigation_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_investigation_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_provider_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_provider_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_recovery_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_schedule_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_schedule_quarantines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_scheduler_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_template_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_template_instantiations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_webhook_triggers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_workflow_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_workflow_previews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_workflows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_capacity_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_capacity_recovery ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_provider_connection_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cloud_resource_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_hosted_spend_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_hosted_spend_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_http_assessment_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_http_assessment_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_http_assessment_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_range_access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_range_provider ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_range_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_range_worker_lease ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_verified_solves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ctf_verify_rate ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_agent_enrollment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_agent_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_agent_report_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_agent_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_command_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_command_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_control_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_control_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_control_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_identity_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_lab_incident_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_lab_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_release_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_release_reviewer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.docker_release_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_final_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_instructor_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_lms_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_lms_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_lms_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_publication_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_test_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_worker_grade_retry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_worker_requeue_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.education_written_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_case_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_case_finding_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_case_finding_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_case_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_evidence_gateway_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_evidence_gateway_digests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_evidence_gateway_global_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_evidence_gateway_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_scanner_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_brief_amendments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_request_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_import_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_import_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_import_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_item_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_reconciliation_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_task_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_read_cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_task_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_team_tasks ENABLE ROW LEVEL SECURITY;

-- POLICIES
DROP POLICY IF EXISTS "Read only owned automation runs" ON public.automation_runs;
CREATE POLICY "Read only owned automation runs" ON public.automation_runs AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Read only owned automation workflows" ON public.automation_workflows;
CREATE POLICY "Read only owned automation workflows" ON public.automation_workflows AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS cloud_hold_owner_read ON public.cloud_capacity_holds;
CREATE POLICY cloud_hold_owner_read ON public.cloud_capacity_holds AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_recovery_owner_read ON public.cloud_capacity_recovery;
CREATE POLICY cloud_recovery_owner_read ON public.cloud_capacity_recovery AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_intent_owner_delete ON public.cloud_provider_connection_intents;
CREATE POLICY cloud_intent_owner_delete ON public.cloud_provider_connection_intents AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_intent_owner_insert ON public.cloud_provider_connection_intents;
CREATE POLICY cloud_intent_owner_insert ON public.cloud_provider_connection_intents AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_intent_owner_select ON public.cloud_provider_connection_intents;
CREATE POLICY cloud_intent_owner_select ON public.cloud_provider_connection_intents AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_plan_owner_delete ON public.cloud_resource_plans;
CREATE POLICY cloud_plan_owner_delete ON public.cloud_resource_plans AS PERMISSIVE FOR DELETE TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_plan_owner_insert ON public.cloud_resource_plans;
CREATE POLICY cloud_plan_owner_insert ON public.cloud_resource_plans AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS cloud_plan_owner_select ON public.cloud_resource_plans;
CREATE POLICY cloud_plan_owner_select ON public.cloud_resource_plans AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) AND (( SELECT (auth.jwt() ->> 'is_anonymous'::text)) IS DISTINCT FROM 'true'::text)));
DROP POLICY IF EXISTS labs_rehearsal_observation_insert ON public.ctf_http_assessment_observations;
CREATE POLICY labs_rehearsal_observation_insert ON public.ctf_http_assessment_observations AS PERMISSIVE FOR INSERT TO eternyx_labs_observe_owner WITH CHECK (true);
DROP POLICY IF EXISTS labs_rehearsal_observation_read ON public.ctf_http_assessment_observations;
CREATE POLICY labs_rehearsal_observation_read ON public.ctf_http_assessment_observations AS PERMISSIVE FOR SELECT TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true);
DROP POLICY IF EXISTS labs_rehearsal_lock_only ON public.ctf_http_assessment_policy;
CREATE POLICY labs_rehearsal_lock_only ON public.ctf_http_assessment_policy AS PERMISSIVE FOR UPDATE TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true) WITH CHECK (false);
DROP POLICY IF EXISTS labs_rehearsal_lock_read ON public.ctf_http_assessment_policy;
CREATE POLICY labs_rehearsal_lock_read ON public.ctf_http_assessment_policy AS PERMISSIVE FOR SELECT TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true);
DROP POLICY IF EXISTS labs_rehearsal_result_insert ON public.ctf_http_assessment_results;
CREATE POLICY labs_rehearsal_result_insert ON public.ctf_http_assessment_results AS PERMISSIVE FOR INSERT TO eternyx_labs_grade_owner WITH CHECK (true);
DROP POLICY IF EXISTS labs_rehearsal_result_read ON public.ctf_http_assessment_results;
CREATE POLICY labs_rehearsal_result_read ON public.ctf_http_assessment_results AS PERMISSIVE FOR SELECT TO eternyx_labs_grade_owner USING (true);
DROP POLICY IF EXISTS labs_rehearsal_lock_only ON public.ctf_range_access_grants;
CREATE POLICY labs_rehearsal_lock_only ON public.ctf_range_access_grants AS PERMISSIVE FOR UPDATE TO eternyx_labs_grade_owner USING (true) WITH CHECK (false);
DROP POLICY IF EXISTS labs_rehearsal_lock_read ON public.ctf_range_access_grants;
CREATE POLICY labs_rehearsal_lock_read ON public.ctf_range_access_grants AS PERMISSIVE FOR SELECT TO eternyx_labs_grade_owner USING (true);
DROP POLICY IF EXISTS runtime_ingress_read ON public.ctf_range_access_grants;
CREATE POLICY runtime_ingress_read ON public.ctf_range_access_grants AS PERMISSIVE FOR SELECT TO eternyx_labs_ingress_owner USING (true);
DROP POLICY IF EXISTS labs_rehearsal_lock_only ON public.ctf_range_provider;
CREATE POLICY labs_rehearsal_lock_only ON public.ctf_range_provider AS PERMISSIVE FOR UPDATE TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true) WITH CHECK (false);
DROP POLICY IF EXISTS labs_rehearsal_lock_read ON public.ctf_range_provider;
CREATE POLICY labs_rehearsal_lock_read ON public.ctf_range_provider AS PERMISSIVE FOR SELECT TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true);
DROP POLICY IF EXISTS runtime_ingress_read ON public.ctf_range_provider;
CREATE POLICY runtime_ingress_read ON public.ctf_range_provider AS PERMISSIVE FOR SELECT TO eternyx_labs_ingress_owner USING (true);
DROP POLICY IF EXISTS "Range users read only their own sessions" ON public.ctf_range_sessions;
CREATE POLICY "Range users read only their own sessions" ON public.ctf_range_sessions AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS labs_rehearsal_lock_only ON public.ctf_range_sessions;
CREATE POLICY labs_rehearsal_lock_only ON public.ctf_range_sessions AS PERMISSIVE FOR UPDATE TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true) WITH CHECK (false);
DROP POLICY IF EXISTS labs_rehearsal_lock_read ON public.ctf_range_sessions;
CREATE POLICY labs_rehearsal_lock_read ON public.ctf_range_sessions AS PERMISSIVE FOR SELECT TO eternyx_labs_grade_owner, eternyx_labs_observe_owner USING (true);
DROP POLICY IF EXISTS runtime_ingress_read ON public.ctf_range_sessions;
CREATE POLICY runtime_ingress_read ON public.ctf_range_sessions AS PERMISSIVE FOR SELECT TO eternyx_labs_ingress_owner USING (true);
DROP POLICY IF EXISTS labs_rehearsal_lock_only ON public.ctf_range_worker_lease;
CREATE POLICY labs_rehearsal_lock_only ON public.ctf_range_worker_lease AS PERMISSIVE FOR UPDATE TO eternyx_labs_observe_owner USING (true) WITH CHECK (false);
DROP POLICY IF EXISTS labs_rehearsal_lock_read ON public.ctf_range_worker_lease;
CREATE POLICY labs_rehearsal_lock_read ON public.ctf_range_worker_lease AS PERMISSIVE FOR SELECT TO eternyx_labs_observe_owner USING (true);
DROP POLICY IF EXISTS runtime_ingress_read ON public.ctf_range_worker_lease;
CREATE POLICY runtime_ingress_read ON public.ctf_range_worker_lease AS PERMISSIVE FOR SELECT TO eternyx_labs_ingress_owner USING (true);
DROP POLICY IF EXISTS "CTF users read only their verified solves" ON public.ctf_verified_solves;
CREATE POLICY "CTF users read only their verified solves" ON public.ctf_verified_solves AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = user_id));
DROP POLICY IF EXISTS "Docker enrollment event owner read" ON public.docker_agent_enrollment_events;
CREATE POLICY "Docker enrollment event owner read" ON public.docker_agent_enrollment_events AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker agent owner read" ON public.docker_agent_registrations;
CREATE POLICY "Docker agent owner read" ON public.docker_agent_registrations AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Read owned Docker report audit" ON public.docker_agent_report_events;
CREATE POLICY "Read owned Docker report audit" ON public.docker_agent_report_events AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Read owned Docker agent reports" ON public.docker_agent_reports;
CREATE POLICY "Read owned Docker agent reports" ON public.docker_agent_reports AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker signed dispatch claims owned" ON public.docker_command_claims;
CREATE POLICY "Docker signed dispatch claims owned" ON public.docker_command_claims AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker operation event owner read" ON public.docker_control_events;
CREATE POLICY "Docker operation event owner read" ON public.docker_control_events AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker control policy owner read" ON public.docker_control_policies;
CREATE POLICY "Docker control policy owner read" ON public.docker_control_policies AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker operation request owner read" ON public.docker_control_requests;
CREATE POLICY "Docker operation request owner read" ON public.docker_control_requests AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker workspace owner read" ON public.docker_identity_workspaces;
CREATE POLICY "Docker workspace owner read" ON public.docker_identity_workspaces AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Owner may read Docker incident history" ON public.docker_lab_incident_events;
CREATE POLICY "Owner may read Docker incident history" ON public.docker_lab_incident_events AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Owner may read Docker incident cases" ON public.docker_lab_incidents;
CREATE POLICY "Owner may read Docker incident cases" ON public.docker_lab_incidents AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker release review events: owner reads only" ON public.docker_release_review_events;
CREATE POLICY "Docker release review events: owner reads only" ON public.docker_release_review_events AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Docker release reviewer invitees and owners read only" ON public.docker_release_reviewer_assignments;
CREATE POLICY "Docker release reviewer invitees and owners read only" ON public.docker_release_reviewer_assignments AS PERMISSIVE FOR SELECT TO authenticated USING (((( SELECT auth.uid() AS uid) = owner_id) OR (( SELECT auth.uid() AS uid) = reviewer_id)));
DROP POLICY IF EXISTS "Docker release reviews: owner reads only" ON public.docker_release_reviews;
CREATE POLICY "Docker release reviews: owner reads only" ON public.docker_release_reviews AS PERMISSIVE FOR SELECT TO authenticated USING ((( SELECT auth.uid() AS uid) = owner_id));
DROP POLICY IF EXISTS "Owned security case assets insert" ON public.security_case_assets;
CREATE POLICY "Owned security case assets insert" ON public.security_case_assets AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS "Owned security case assets read" ON public.security_case_assets;
CREATE POLICY "Owned security case assets read" ON public.security_case_assets AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS "Owned security case assets update" ON public.security_case_assets;
CREATE POLICY "Owned security case assets update" ON public.security_case_assets AS PERMISSIVE FOR UPDATE TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS wave20_live_session ON public.security_case_assets;
CREATE POLICY wave20_live_session ON public.security_case_assets AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session)) WITH CHECK (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session));
DROP POLICY IF EXISTS "Owned security evidence references insert" ON public.security_case_finding_evidence;
CREATE POLICY "Owned security evidence references insert" ON public.security_case_finding_evidence AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM ((security_case_findings f
     JOIN security_case_assets a ON (((a.owner_id = f.owner_id) AND (a.engagement_id = f.engagement_id) AND (a.id = f.asset_id))))
     JOIN pentest_engagements e ON (((e.owner_id = a.owner_id) AND (e.id = a.engagement_id))))
  WHERE ((f.id = security_case_finding_evidence.finding_id) AND (f.owner_id = security_case_finding_evidence.owner_id) AND (f.engagement_id = security_case_finding_evidence.engagement_id) AND (e.authorization_attested = true) AND (e.authorization_attested_at IS NOT NULL) AND (e.status = ANY (ARRAY['authorized'::text, 'in_progress'::text, 'on_hold'::text, 'completed'::text])) AND (a.target = ANY (e.scope_targets)) AND (NOT (a.target = ANY (e.excluded_targets))))))));
DROP POLICY IF EXISTS "Owned security evidence references read" ON public.security_case_finding_evidence;
CREATE POLICY "Owned security evidence references read" ON public.security_case_finding_evidence AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS wave20_live_session ON public.security_case_finding_evidence;
CREATE POLICY wave20_live_session ON public.security_case_finding_evidence AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session)) WITH CHECK (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session));
DROP POLICY IF EXISTS "Owned security finding history read" ON public.security_case_finding_history;
CREATE POLICY "Owned security finding history read" ON public.security_case_finding_history AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS wave20_live_session ON public.security_case_finding_history;
CREATE POLICY wave20_live_session ON public.security_case_finding_history AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session)) WITH CHECK (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session));
DROP POLICY IF EXISTS "Owned security case findings insert" ON public.security_case_findings;
CREATE POLICY "Owned security case findings insert" ON public.security_case_findings AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS "Owned security case findings read" ON public.security_case_findings;
CREATE POLICY "Owned security case findings read" ON public.security_case_findings AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS "Owned security case findings update" ON public.security_case_findings;
CREATE POLICY "Owned security case findings update" ON public.security_case_findings AS PERMISSIVE FOR UPDATE TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS wave20_live_session ON public.security_case_findings;
CREATE POLICY wave20_live_session ON public.security_case_findings AS RESTRICTIVE FOR ALL TO authenticated USING (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session)) WITH CHECK (( SELECT cybersecurity_session_private.has_live_session() AS has_live_session));
DROP POLICY IF EXISTS service_brief_amendments_admin_review ON public.service_brief_amendments;
CREATE POLICY service_brief_amendments_admin_review ON public.service_brief_amendments AS PERMISSIVE FOR UPDATE TO authenticated USING (( SELECT is_admin() AS is_admin)) WITH CHECK (( SELECT is_admin() AS is_admin));
DROP POLICY IF EXISTS service_brief_amendments_owner_insert ON public.service_brief_amendments;
CREATE POLICY service_brief_amendments_owner_insert ON public.service_brief_amendments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((author_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM service_requests r
  WHERE ((r.id = service_brief_amendments.request_id) AND (r.user_id = ( SELECT auth.uid() AS uid)))))));
DROP POLICY IF EXISTS service_brief_amendments_participant_read ON public.service_brief_amendments;
CREATE POLICY service_brief_amendments_participant_read ON public.service_brief_amendments AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM service_requests r
  WHERE ((r.id = service_brief_amendments.request_id) AND ((r.user_id = ( SELECT auth.uid() AS uid)) OR ( SELECT is_admin() AS is_admin))))));
DROP POLICY IF EXISTS workspace_activity_read ON public.workspace_activity;
CREATE POLICY workspace_activity_read ON public.workspace_activity AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_import_batches_owner_read ON public.workspace_import_batches;
CREATE POLICY workspace_import_batches_owner_read ON public.workspace_import_batches AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM workspace_import_sessions s
  WHERE ((s.id = workspace_import_batches.session_id) AND (s.owner_id = ( SELECT auth.uid() AS uid))))));
DROP POLICY IF EXISTS workspace_import_files_owner_read ON public.workspace_import_files;
CREATE POLICY workspace_import_files_owner_read ON public.workspace_import_files AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM workspace_import_sessions s
  WHERE ((s.id = workspace_import_files.session_id) AND (s.owner_id = ( SELECT auth.uid() AS uid))))));
DROP POLICY IF EXISTS workspace_import_sessions_owner_read ON public.workspace_import_sessions;
CREATE POLICY workspace_import_sessions_owner_read ON public.workspace_import_sessions AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_revisions_read ON public.workspace_item_revisions;
CREATE POLICY workspace_revisions_read ON public.workspace_item_revisions AS PERMISSIVE FOR SELECT TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_items i
  WHERE ((i.id = workspace_item_revisions.item_id) AND (i.owner_id = ( SELECT auth.uid() AS uid)))))));
DROP POLICY IF EXISTS workspace_items_delete ON public.workspace_items;
CREATE POLICY workspace_items_delete ON public.workspace_items AS PERMISSIVE FOR DELETE TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_items.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_items_insert ON public.workspace_items;
CREATE POLICY workspace_items_insert ON public.workspace_items AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_items.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_items_read ON public.workspace_items;
CREATE POLICY workspace_items_read ON public.workspace_items AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_items_update ON public.workspace_items;
CREATE POLICY workspace_items_update ON public.workspace_items AS PERMISSIVE FOR UPDATE TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (kind = ANY (ARRAY['note'::text, 'link'::text])) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_items.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text)))))) WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (kind = ANY (ARRAY['note'::text, 'link'::text])) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_items.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_projects_insert ON public.workspace_projects;
CREATE POLICY workspace_projects_insert ON public.workspace_projects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_projects_read ON public.workspace_projects;
CREATE POLICY workspace_projects_read ON public.workspace_projects AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_projects_update ON public.workspace_projects;
CREATE POLICY workspace_projects_update ON public.workspace_projects AS PERMISSIVE FOR UPDATE TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_reconciliation_receipts_owner_read ON public.workspace_reconciliation_receipts;
CREATE POLICY workspace_reconciliation_receipts_owner_read ON public.workspace_reconciliation_receipts AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_task_steps_delete ON public.workspace_task_steps;
CREATE POLICY workspace_task_steps_delete ON public.workspace_task_steps AS PERMISSIVE FOR DELETE TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (workspace_tasks t
     JOIN workspace_projects p ON (((p.id = t.project_id) AND (p.owner_id = t.owner_id))))
  WHERE ((t.id = workspace_task_steps.task_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_task_steps_insert ON public.workspace_task_steps;
CREATE POLICY workspace_task_steps_insert ON public.workspace_task_steps AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (workspace_tasks t
     JOIN workspace_projects p ON (((p.id = t.project_id) AND (p.owner_id = t.owner_id))))
  WHERE ((t.id = workspace_task_steps.task_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_task_steps_select ON public.workspace_task_steps;
CREATE POLICY workspace_task_steps_select ON public.workspace_task_steps AS PERMISSIVE FOR SELECT TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_tasks t
  WHERE ((t.id = workspace_task_steps.task_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)))))));
DROP POLICY IF EXISTS workspace_task_steps_update ON public.workspace_task_steps;
CREATE POLICY workspace_task_steps_update ON public.workspace_task_steps AS PERMISSIVE FOR UPDATE TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (workspace_tasks t
     JOIN workspace_projects p ON (((p.id = t.project_id) AND (p.owner_id = t.owner_id))))
  WHERE ((t.id = workspace_task_steps.task_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text)))))) WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM (workspace_tasks t
     JOIN workspace_projects p ON (((p.id = t.project_id) AND (p.owner_id = t.owner_id))))
  WHERE ((t.id = workspace_task_steps.task_id) AND (t.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_tasks_delete ON public.workspace_tasks;
CREATE POLICY workspace_tasks_delete ON public.workspace_tasks AS PERMISSIVE FOR DELETE TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_tasks.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_tasks_insert ON public.workspace_tasks;
CREATE POLICY workspace_tasks_insert ON public.workspace_tasks AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_tasks.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_tasks_read ON public.workspace_tasks;
CREATE POLICY workspace_tasks_read ON public.workspace_tasks AS PERMISSIVE FOR SELECT TO authenticated USING ((owner_id = ( SELECT auth.uid() AS uid)));
DROP POLICY IF EXISTS workspace_tasks_update ON public.workspace_tasks;
CREATE POLICY workspace_tasks_update ON public.workspace_tasks AS PERMISSIVE FOR UPDATE TO authenticated USING (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_tasks.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text)))))) WITH CHECK (((owner_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1
   FROM workspace_projects p
  WHERE ((p.id = workspace_tasks.project_id) AND (p.owner_id = ( SELECT auth.uid() AS uid)) AND (p.status = 'active'::text))))));
DROP POLICY IF EXISTS workspace_team_event_read ON public.workspace_team_events;
CREATE POLICY workspace_team_event_read ON public.workspace_team_events AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(space_id) IS NOT NULL));
DROP POLICY IF EXISTS workspace_team_invite_owner_read ON public.workspace_team_invites;
CREATE POLICY workspace_team_invite_owner_read ON public.workspace_team_invites AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(space_id) = 'owner'::text));
DROP POLICY IF EXISTS workspace_team_member_read ON public.workspace_team_members;
CREATE POLICY workspace_team_member_read ON public.workspace_team_members AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(space_id) IS NOT NULL));
DROP POLICY IF EXISTS workspace_team_read_cursor_self ON public.workspace_team_read_cursors;
CREATE POLICY workspace_team_read_cursor_self ON public.workspace_team_read_cursors AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) AND (workspace_team_role(space_id) IS NOT NULL)));
DROP POLICY IF EXISTS workspace_team_space_read ON public.workspace_team_spaces;
CREATE POLICY workspace_team_space_read ON public.workspace_team_spaces AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(id) IS NOT NULL));
DROP POLICY IF EXISTS workspace_team_comments_read ON public.workspace_team_task_comments;
CREATE POLICY workspace_team_comments_read ON public.workspace_team_task_comments AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(space_id) IS NOT NULL));
DROP POLICY IF EXISTS workspace_team_steps_read ON public.workspace_team_task_steps;
CREATE POLICY workspace_team_steps_read ON public.workspace_team_task_steps AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(space_id) IS NOT NULL));
DROP POLICY IF EXISTS workspace_team_task_read ON public.workspace_team_tasks;
CREATE POLICY workspace_team_task_read ON public.workspace_team_tasks AS PERMISSIVE FOR SELECT TO authenticated USING ((workspace_team_role(space_id) IS NOT NULL));

-- REVOKE DEFAULT-ACL ANON ACCESS
REVOKE ALL ON public.automation_approval_requests FROM anon;
REVOKE ALL ON public.automation_audit_exports FROM anon;
REVOKE ALL ON public.automation_bulk_workflow_receipts FROM anon;
REVOKE ALL ON public.automation_case_audit_handoffs FROM anon;
REVOKE ALL ON public.automation_case_audit_packages FROM anon;
REVOKE ALL ON public.automation_case_audit_reviews FROM anon;
REVOKE ALL ON public.automation_github_issue_connections FROM anon;
REVOKE ALL ON public.automation_github_issue_drafts FROM anon;
REVOKE ALL ON public.automation_github_issue_status_checks FROM anon;
REVOKE ALL ON public.automation_incident_closure_decisions FROM anon;
REVOKE ALL ON public.automation_incident_events FROM anon;
REVOKE ALL ON public.automation_incident_evidence FROM anon;
REVOKE ALL ON public.automation_incident_reopen_decisions FROM anon;
REVOKE ALL ON public.automation_incidents FROM anon;
REVOKE ALL ON public.automation_investigation_events FROM anon;
REVOKE ALL ON public.automation_investigation_plans FROM anon;
REVOKE ALL ON public.automation_provider_calls FROM anon;
REVOKE ALL ON public.automation_provider_policies FROM anon;
REVOKE ALL ON public.automation_recovery_reviews FROM anon;
REVOKE ALL ON public.automation_runs FROM anon;
REVOKE ALL ON public.automation_schedule_outputs FROM anon;
REVOKE ALL ON public.automation_schedule_quarantines FROM anon;
REVOKE ALL ON public.automation_scheduler_config FROM anon;
REVOKE ALL ON public.automation_schedules FROM anon;
REVOKE ALL ON public.automation_template_catalog FROM anon;
REVOKE ALL ON public.automation_template_instantiations FROM anon;
REVOKE ALL ON public.automation_webhook_triggers FROM anon;
REVOKE ALL ON public.automation_workflow_policies FROM anon;
REVOKE ALL ON public.automation_workflow_previews FROM anon;
REVOKE ALL ON public.automation_workflows FROM anon;
REVOKE ALL ON public.cloud_capacity_holds FROM anon;
REVOKE ALL ON public.cloud_capacity_recovery FROM anon;
REVOKE ALL ON public.cloud_provider_connection_intents FROM anon;
REVOKE ALL ON public.cloud_resource_plans FROM anon;
REVOKE ALL ON public.credit_accounts FROM anon;
REVOKE ALL ON public.credit_ledger FROM anon;
REVOKE ALL ON public.ctf_hosted_spend_policy FROM anon;
REVOKE ALL ON public.ctf_hosted_spend_reservations FROM anon;
REVOKE ALL ON public.ctf_http_assessment_observations FROM anon;
REVOKE ALL ON public.ctf_http_assessment_policy FROM anon;
REVOKE ALL ON public.ctf_http_assessment_results FROM anon;
REVOKE ALL ON public.ctf_range_access_grants FROM anon;
REVOKE ALL ON public.ctf_range_provider FROM anon;
REVOKE ALL ON public.ctf_range_sessions FROM anon;
REVOKE ALL ON public.ctf_range_worker_lease FROM anon;
REVOKE ALL ON public.ctf_verified_solves FROM anon;
REVOKE ALL ON public.ctf_verify_rate FROM anon;
REVOKE ALL ON public.docker_agent_enrollment_events FROM anon;
REVOKE ALL ON public.docker_agent_registrations FROM anon;
REVOKE ALL ON public.docker_agent_report_events FROM anon;
REVOKE ALL ON public.docker_agent_reports FROM anon;
REVOKE ALL ON public.docker_command_claims FROM anon;
REVOKE ALL ON public.docker_command_nonces FROM anon;
REVOKE ALL ON public.docker_control_events FROM anon;
REVOKE ALL ON public.docker_control_policies FROM anon;
REVOKE ALL ON public.docker_control_requests FROM anon;
REVOKE ALL ON public.docker_identity_workspaces FROM anon;
REVOKE ALL ON public.docker_lab_incident_events FROM anon;
REVOKE ALL ON public.docker_lab_incidents FROM anon;
REVOKE ALL ON public.docker_release_review_events FROM anon;
REVOKE ALL ON public.docker_release_reviewer_assignments FROM anon;
REVOKE ALL ON public.docker_release_reviews FROM anon;
REVOKE ALL ON public.education_final_grades FROM anon;
REVOKE ALL ON public.education_instructor_grants FROM anon;
REVOKE ALL ON public.education_lms_courses FROM anon;
REVOKE ALL ON public.education_lms_enrollments FROM anon;
REVOKE ALL ON public.education_lms_progress FROM anon;
REVOKE ALL ON public.education_publication_requests FROM anon;
REVOKE ALL ON public.education_test_enrollments FROM anon;
REVOKE ALL ON public.education_worker_grade_retry FROM anon;
REVOKE ALL ON public.education_worker_requeue_receipts FROM anon;
REVOKE ALL ON public.education_written_reviews FROM anon;
REVOKE ALL ON public.plan_entitlements FROM anon;
REVOKE ALL ON public.security_case_assets FROM anon;
REVOKE ALL ON public.security_case_finding_evidence FROM anon;
REVOKE ALL ON public.security_case_finding_history FROM anon;
REVOKE ALL ON public.security_case_findings FROM anon;
REVOKE ALL ON public.security_evidence_gateway_budget FROM anon;
REVOKE ALL ON public.security_evidence_gateway_digests FROM anon;
REVOKE ALL ON public.security_evidence_gateway_global_budget FROM anon;
REVOKE ALL ON public.security_evidence_gateway_receipts FROM anon;
REVOKE ALL ON public.security_scanner_budget FROM anon;
REVOKE ALL ON public.service_brief_amendments FROM anon;
REVOKE ALL ON public.tool_request_claims FROM anon;
REVOKE ALL ON public.workspace_activity FROM anon;
REVOKE ALL ON public.workspace_import_batches FROM anon;
REVOKE ALL ON public.workspace_import_files FROM anon;
REVOKE ALL ON public.workspace_import_sessions FROM anon;
REVOKE ALL ON public.workspace_item_revisions FROM anon;
REVOKE ALL ON public.workspace_items FROM anon;
REVOKE ALL ON public.workspace_projects FROM anon;
REVOKE ALL ON public.workspace_reconciliation_receipts FROM anon;
REVOKE ALL ON public.workspace_task_steps FROM anon;
REVOKE ALL ON public.workspace_tasks FROM anon;
REVOKE ALL ON public.workspace_team_events FROM anon;
REVOKE ALL ON public.workspace_team_invites FROM anon;
REVOKE ALL ON public.workspace_team_members FROM anon;
REVOKE ALL ON public.workspace_team_read_cursors FROM anon;
REVOKE ALL ON public.workspace_team_spaces FROM anon;
REVOKE ALL ON public.workspace_team_task_comments FROM anon;
REVOKE ALL ON public.workspace_team_task_steps FROM anon;
REVOKE ALL ON public.workspace_team_tasks FROM anon;

-- GRANTS
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_approval_requests TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_audit_exports TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_bulk_workflow_receipts TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_case_audit_handoffs TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_case_audit_packages TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_case_audit_reviews TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_github_issue_connections TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_github_issue_drafts TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_github_issue_status_checks TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_incident_closure_decisions TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_incident_events TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_incident_evidence TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_incident_reopen_decisions TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_incidents TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_investigation_events TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_investigation_plans TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_provider_calls TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_provider_policies TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_recovery_reviews TO service_role;
GRANT SELECT ON public.automation_runs TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_runs TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_schedule_outputs TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_schedule_quarantines TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_scheduler_config TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_schedules TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_template_catalog TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_template_instantiations TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_webhook_triggers TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_workflow_policies TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_workflow_previews TO service_role;
GRANT SELECT ON public.automation_workflows TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.automation_workflows TO service_role;
GRANT SELECT ON public.cloud_capacity_holds TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cloud_capacity_holds TO service_role;
GRANT SELECT ON public.cloud_capacity_recovery TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cloud_capacity_recovery TO service_role;
GRANT DELETE, SELECT ON public.cloud_provider_connection_intents TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cloud_provider_connection_intents TO service_role;
GRANT DELETE, SELECT ON public.cloud_resource_plans TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.cloud_resource_plans TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_hosted_spend_policy TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_hosted_spend_reservations TO service_role;
GRANT SELECT ON public.ctf_http_assessment_observations TO eternyx_labs_grade_owner;
GRANT INSERT, SELECT ON public.ctf_http_assessment_observations TO eternyx_labs_observe_owner;
GRANT SELECT ON public.ctf_http_assessment_policy TO eternyx_labs_grade_owner;
GRANT SELECT ON public.ctf_http_assessment_policy TO eternyx_labs_observe_owner;
GRANT INSERT, SELECT ON public.ctf_http_assessment_results TO eternyx_labs_grade_owner;
GRANT SELECT ON public.ctf_range_access_grants TO eternyx_labs_grade_owner;
GRANT SELECT ON public.ctf_range_access_grants TO eternyx_labs_ingress_owner;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_range_access_grants TO service_role;
GRANT SELECT ON public.ctf_range_provider TO eternyx_labs_grade_owner;
GRANT SELECT ON public.ctf_range_provider TO eternyx_labs_ingress_owner;
GRANT SELECT ON public.ctf_range_provider TO eternyx_labs_observe_owner;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_range_provider TO service_role;
GRANT SELECT ON public.ctf_range_sessions TO eternyx_labs_grade_owner;
GRANT SELECT ON public.ctf_range_sessions TO eternyx_labs_ingress_owner;
GRANT SELECT ON public.ctf_range_sessions TO eternyx_labs_observe_owner;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_range_sessions TO service_role;
GRANT SELECT ON public.ctf_range_worker_lease TO eternyx_labs_ingress_owner;
GRANT SELECT ON public.ctf_range_worker_lease TO eternyx_labs_observe_owner;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_range_worker_lease TO service_role;
GRANT SELECT ON public.ctf_verified_solves TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_verified_solves TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.ctf_verify_rate TO service_role;
GRANT SELECT ON public.docker_agent_enrollment_events TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_agent_enrollment_events TO service_role;
GRANT SELECT ON public.docker_agent_registrations TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_agent_registrations TO service_role;
GRANT SELECT ON public.docker_agent_report_events TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_agent_report_events TO service_role;
GRANT SELECT ON public.docker_agent_reports TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_agent_reports TO service_role;
GRANT SELECT ON public.docker_command_claims TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_command_claims TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_command_nonces TO service_role;
GRANT SELECT ON public.docker_control_events TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_control_events TO service_role;
GRANT SELECT ON public.docker_control_policies TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_control_policies TO service_role;
GRANT SELECT ON public.docker_control_requests TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_control_requests TO service_role;
GRANT SELECT ON public.docker_identity_workspaces TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_identity_workspaces TO service_role;
GRANT SELECT ON public.docker_lab_incident_events TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_lab_incident_events TO service_role;
GRANT SELECT ON public.docker_lab_incidents TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_lab_incidents TO service_role;
GRANT SELECT ON public.docker_release_review_events TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_release_review_events TO service_role;
GRANT SELECT ON public.docker_release_reviewer_assignments TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_release_reviewer_assignments TO service_role;
GRANT SELECT ON public.docker_release_reviews TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.docker_release_reviews TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.education_publication_requests TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.education_test_enrollments TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.education_written_reviews TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.plan_entitlements TO service_role;
GRANT SELECT ON public.security_case_assets TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.security_case_assets TO service_role;
GRANT SELECT ON public.security_case_finding_evidence TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.security_case_finding_evidence TO service_role;
GRANT SELECT ON public.security_case_finding_history TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.security_case_finding_history TO service_role;
GRANT SELECT ON public.security_case_findings TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.security_case_findings TO service_role;
GRANT INSERT, SELECT, UPDATE ON public.security_evidence_gateway_budget TO service_role;
GRANT INSERT, SELECT ON public.security_evidence_gateway_digests TO service_role;
GRANT INSERT, SELECT, UPDATE ON public.security_evidence_gateway_global_budget TO service_role;
GRANT DELETE, INSERT, SELECT ON public.security_evidence_gateway_receipts TO service_role;
GRANT INSERT, SELECT, UPDATE ON public.security_scanner_budget TO service_role;
GRANT SELECT ON public.service_brief_amendments TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.service_brief_amendments TO service_role;
GRANT SELECT ON public.workspace_activity TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_activity TO service_role;
GRANT SELECT ON public.workspace_import_batches TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_import_batches TO service_role;
GRANT SELECT ON public.workspace_import_files TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_import_files TO service_role;
GRANT SELECT ON public.workspace_import_sessions TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_import_sessions TO service_role;
GRANT SELECT ON public.workspace_item_revisions TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_item_revisions TO service_role;
GRANT DELETE, SELECT ON public.workspace_items TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_items TO service_role;
GRANT SELECT ON public.workspace_projects TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_projects TO service_role;
GRANT SELECT ON public.workspace_reconciliation_receipts TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_reconciliation_receipts TO service_role;
GRANT DELETE, SELECT ON public.workspace_task_steps TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_task_steps TO service_role;
GRANT DELETE, SELECT ON public.workspace_tasks TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_tasks TO service_role;
GRANT SELECT ON public.workspace_team_events TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_events TO service_role;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_invites TO service_role;
GRANT SELECT ON public.workspace_team_members TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_members TO service_role;
GRANT SELECT ON public.workspace_team_read_cursors TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_read_cursors TO service_role;
GRANT SELECT ON public.workspace_team_spaces TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_spaces TO service_role;
GRANT SELECT ON public.workspace_team_task_comments TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_task_comments TO service_role;
GRANT SELECT ON public.workspace_team_task_steps TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_task_steps TO service_role;
GRANT SELECT ON public.workspace_team_tasks TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.workspace_team_tasks TO service_role;
GRANT SELECT ON public.service_admin_amendment_queue TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.service_admin_amendment_queue TO service_role;
GRANT SELECT ON public.service_customer_amendment_queue TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.service_customer_amendment_queue TO service_role;
GRANT SELECT ON public.service_request_journal TO authenticated;
GRANT DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON public.service_request_journal TO service_role;

-- COMMENTS
COMMENT ON TABLE public.automation_approval_requests IS 'Signed webhook requests pending owner approval. Inputs are AES ciphertext only; 24h expiration and 10 live pending/account.';
COMMENT ON TABLE public.automation_runs IS 'Actual authenticated server-run trace metadata (no raw input/output), maximum 30/account/24h.';
COMMENT ON TABLE public.automation_schedule_outputs IS 'Only AES-GCM ciphertext is retained for seven days; owner decrypts via authenticated Edge Function.';
COMMENT ON TABLE public.automation_scheduler_config IS 'Scheduler is off by default. No cron/timer is installed by this migration.';
COMMENT ON TABLE public.automation_webhook_triggers IS 'Disabled by default. AES-GCM encrypted signing keys, owner-only server operations, maximum five per account.';
COMMENT ON TABLE public.automation_workflows IS 'Saved, validated deterministic text workflows; manual only, maximum 20/account. No background runner.';
COMMENT ON TABLE public.credit_accounts IS 'Server-managed current credit balances; browser roles have no access.';
COMMENT ON TABLE public.credit_ledger IS 'Append-only server-managed credit grants, spends, and one-time refunds.';
COMMENT ON TABLE public.ctf_hosted_spend_policy IS 'Default-off singleton soft USD reservation policy; NOT a cloud billing spending guarantee.';
COMMENT ON TABLE public.ctf_hosted_spend_reservations IS 'Append-only preauthorization receipts, one per fenced session and unique quote nonce; no automatic refund/expiry clearing.';
COMMENT ON TABLE public.ctf_range_access_grants IS 'Opaque 256-bit access grants stored only by hash. Tokens never stored, returned in list APIs, or sent to vulnerable targets.';
COMMENT ON TABLE public.ctf_range_provider IS 'Disabled-by-default provider, independently approved secure ingress and heartbeat; only trusted service role may manage it.';
COMMENT ON TABLE public.ctf_range_sessions IS 'Control-plane reservation records only. No running target or browser terminal is created by this migration.';
COMMENT ON TABLE public.ctf_range_worker_lease IS 'Single active operator-worker coordinator, 180-second lease and UUID fencing generation; service-only.';
COMMENT ON TABLE public.ctf_verified_solves IS 'Server-granted training casefile solves. Not proof of vulnerability exploitation. Clients may view only their own solves and cannot award points.';
COMMENT ON TABLE public.plan_entitlements IS 'Server-managed plan-to-feature policy. Empty by default; no plan grants are invented or enabled before approval.';
COMMENT ON TABLE public.security_case_assets IS 'Owner-scoped relational assets, limited to an attested pentest engagement target. Not an automated discovery inventory.';
COMMENT ON TABLE public.security_case_finding_evidence IS 'Owner-composite references to existing private pentest evidence, never public file URLs.';
COMMENT ON TABLE public.security_case_finding_history IS 'Trigger-written, app-read-only change history; altered field names and status changes only, not full evidence bodies.';
COMMENT ON TABLE public.security_case_findings IS 'Owner-scoped analyst findings; retest and risk acceptance are unverified user-provided records.';
COMMENT ON TABLE public.service_brief_amendments IS 'Append-only customer-requested brief changes. The original request stays unchanged. Admin review is acknowledgement only.';
COMMENT ON TABLE public.tool_request_claims IS 'Server-only idempotency claims for tool requests, including zero-credit entitlements. No feature pricing or plan access is enabled by this migration.';

-- ============================================================
-- 6. PRIVATE FOREIGN KEYS
-- ============================================================
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.observation_challenges ADD CONSTRAINT observation_challenges_session_id_fkey FOREIGN KEY (session_id) REFERENCES ctf_range_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;
DO $sync$ BEGIN
  ALTER TABLE eternyx_labs_assessment_private.runtime_access_binding ADD CONSTRAINT runtime_access_binding_session_id_fkey FOREIGN KEY (session_id) REFERENCES ctf_range_sessions(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object OR duplicate_table OR invalid_table_definition THEN NULL; END $sync$;

