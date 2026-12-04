-- Review candidate for the server-authenticated ai-generation-job-status function.
-- Apply after the durable jobs foundation, under a separately approved rollout.
GRANT SELECT (
  id, user_id, feature_key, status, attempt_count, max_attempts, available_at,
  created_at, updated_at, started_at, completed_at, failure_code
) ON public.ai_generation_jobs TO service_role;
