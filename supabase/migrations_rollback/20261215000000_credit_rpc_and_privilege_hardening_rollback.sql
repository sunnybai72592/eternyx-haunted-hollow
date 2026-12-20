-- ROLLBACK for 20261215000000_credit_rpc_and_privilege_hardening.
--
-- OPERATOR USE ONLY. This reintroduces the P0 exposure; run only to undo a bad
-- deploy.
--
-- Exact restore: the forward migration records, for every routine, table and
-- view it changes, the pre-change ACL (aclitem[]: grantees incl. PUBLIC, each
-- privilege and grant options) and view reloptions in the private capture table
-- supabase_migrations.privilege_hardening_acl_20261215000000. This rollback
-- restores those captured values exactly (revoking the current ACL and
-- re-granting the captured privileges), verifies the restored ACLs against the
-- capture, then drops the capture table and the schema_migrations row.
--
-- If the capture table is absent (rollback of an older deploy or after a manual
-- drop), the guarded fallback below restores the historical default posture:
-- GRANT ALL to anon, authenticated and service_role on the affected functions,
-- GRANT ALL to anon on the affected tables, and RESET (security_invoker) on the
-- three views.
--
-- Apply inside a single transaction against the affected database.

BEGIN;

-- Exact restore from the capture table written by the forward migration.
DO $do$
DECLARE
  cap constant text := 'supabase_migrations.privilege_hardening_acl_20261215000000';
  rec record;
  obj_oid oid;
  owner_oid oid;
  cur_acl aclitem[];
  want_acl aclitem[];
  g record;
  role_name text;
  opt text;
  opt_val text;
BEGIN
  IF to_regclass(cap) IS NULL THEN
    RAISE NOTICE 'capture table % absent; skipping exact restore', cap;
    RETURN;
  END IF;

  -- Functions: restore captured ACL (NULL capture means the owner default).
  FOR rec IN EXECUTE format(
    'SELECT obj_key, acl FROM %s WHERE obj_kind = %L ORDER BY obj_key', cap, 'function'
  ) LOOP
    obj_oid := to_regprocedure(rec.obj_key);
    CONTINUE WHEN obj_oid IS NULL;
    SELECT p.proowner, p.proacl INTO owner_oid, cur_acl
      FROM pg_proc p WHERE p.oid = obj_oid;
    want_acl := COALESCE(rec.acl, acldefault('f', owner_oid));
    FOR g IN
      SELECT DISTINCT ax.grantee
      FROM aclexplode(COALESCE(cur_acl, acldefault('f', owner_oid))) AS ax
    LOOP
      role_name := CASE WHEN g.grantee = 0 THEN 'PUBLIC'
                        ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %s CASCADE',
                     obj_oid::regprocedure, role_name);
    END LOOP;
    FOR g IN
      SELECT ax.grantee, ax.is_grantable,
             string_agg(ax.privilege_type, ', ' ORDER BY ax.privilege_type) AS privs
      FROM aclexplode(want_acl) AS ax
      GROUP BY ax.grantee, ax.is_grantable
    LOOP
      role_name := CASE WHEN g.grantee = 0 THEN 'PUBLIC'
                        ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('GRANT %s ON FUNCTION %s TO %s%s',
                     g.privs, obj_oid::regprocedure, role_name,
                     CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
    END LOOP;
  END LOOP;

  -- Relations (tables and views): restore captured ACL and view reloptions.
  FOR rec IN EXECUTE format(
    'SELECT obj_key, acl, reloptions FROM %s WHERE obj_kind = %L ORDER BY obj_key', cap, 'relation'
  ) LOOP
    obj_oid := to_regclass(rec.obj_key);
    CONTINUE WHEN obj_oid IS NULL;
    SELECT c.relowner, c.relacl INTO owner_oid, cur_acl
      FROM pg_class c WHERE c.oid = obj_oid;
    want_acl := COALESCE(rec.acl, acldefault('r', owner_oid));
    FOR g IN
      SELECT DISTINCT ax.grantee
      FROM aclexplode(COALESCE(cur_acl, acldefault('r', owner_oid))) AS ax
    LOOP
      role_name := CASE WHEN g.grantee = 0 THEN 'PUBLIC'
                        ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('REVOKE ALL ON TABLE %s FROM %s CASCADE',
                     obj_oid::regclass, role_name);
    END LOOP;
    FOR g IN
      SELECT ax.grantee, ax.is_grantable,
             string_agg(ax.privilege_type, ', ' ORDER BY ax.privilege_type) AS privs
      FROM aclexplode(want_acl) AS ax
      GROUP BY ax.grantee, ax.is_grantable
    LOOP
      role_name := CASE WHEN g.grantee = 0 THEN 'PUBLIC'
                        ELSE quote_ident(pg_get_userbyid(g.grantee)) END;
      EXECUTE format('GRANT %s ON TABLE %s TO %s%s',
                     g.privs, obj_oid::regclass, role_name,
                     CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
    END LOOP;
    IF (SELECT c.relkind FROM pg_class c WHERE c.oid = obj_oid) = 'v' THEN
      SELECT u INTO opt FROM unnest(rec.reloptions) AS u
       WHERE u LIKE 'security_invoker=%' LIMIT 1;
      IF opt IS NULL THEN
        EXECUTE format('ALTER VIEW %s RESET (security_invoker)', obj_oid::regclass);
      ELSE
        opt_val := lower(split_part(opt, '=', 2));
        EXECUTE format('ALTER VIEW %s SET (security_invoker = %s)',
                       obj_oid::regclass,
                       CASE WHEN opt_val IN ('true','on','1','yes') THEN 'true' ELSE 'false' END);
      END IF;
    END IF;
  END LOOP;
END
$do$;

-- Verify the restored ACLs and view reloptions match the capture exactly.
DO $do$
DECLARE
  cap constant text := 'supabase_migrations.privilege_hardening_acl_20261215000000';
  rec record;
  obj_oid oid;
  owner_oid oid;
  cur_acl aclitem[];
  want_acl aclitem[];
  bad integer;
  cur_opts text[];
  cap_inv boolean;
  cur_inv boolean;
BEGIN
  IF to_regclass(cap) IS NULL THEN
    RETURN;
  END IF;

  FOR rec IN EXECUTE format(
    'SELECT obj_kind, obj_key, acl FROM %s WHERE obj_kind = %L ORDER BY obj_key', cap, 'function'
  ) LOOP
    obj_oid := to_regprocedure(rec.obj_key);
    CONTINUE WHEN obj_oid IS NULL;
    SELECT p.proowner, p.proacl INTO owner_oid, cur_acl
      FROM pg_proc p WHERE p.oid = obj_oid;
    want_acl := COALESCE(rec.acl, acldefault('f', owner_oid));
    SELECT count(*) INTO bad FROM (
      (SELECT grantee, privilege_type, is_grantable FROM aclexplode(want_acl)
       EXCEPT
       SELECT grantee, privilege_type, is_grantable
         FROM aclexplode(COALESCE(cur_acl, acldefault('f', owner_oid))))
      UNION ALL
      (SELECT grantee, privilege_type, is_grantable
         FROM aclexplode(COALESCE(cur_acl, acldefault('f', owner_oid)))
       EXCEPT
       SELECT grantee, privilege_type, is_grantable FROM aclexplode(want_acl))
    ) AS d;
    IF bad > 0 THEN
      RAISE EXCEPTION 'rollback ACL mismatch for function % (% differing grants)', rec.obj_key, bad;
    END IF;
  END LOOP;

  FOR rec IN EXECUTE format(
    'SELECT obj_kind, obj_key, acl, reloptions FROM %s WHERE obj_kind = %L ORDER BY obj_key', cap, 'relation'
  ) LOOP
    obj_oid := to_regclass(rec.obj_key);
    CONTINUE WHEN obj_oid IS NULL;
    SELECT c.relowner, c.relacl INTO owner_oid, cur_acl
      FROM pg_class c WHERE c.oid = obj_oid;
    want_acl := COALESCE(rec.acl, acldefault('r', owner_oid));
    SELECT count(*) INTO bad FROM (
      (SELECT grantee, privilege_type, is_grantable FROM aclexplode(want_acl)
       EXCEPT
       SELECT grantee, privilege_type, is_grantable
         FROM aclexplode(COALESCE(cur_acl, acldefault('r', owner_oid))))
      UNION ALL
      (SELECT grantee, privilege_type, is_grantable
         FROM aclexplode(COALESCE(cur_acl, acldefault('r', owner_oid)))
       EXCEPT
       SELECT grantee, privilege_type, is_grantable FROM aclexplode(want_acl))
    ) AS d;
    IF bad > 0 THEN
      RAISE EXCEPTION 'rollback ACL mismatch for relation % (% differing grants)', rec.obj_key, bad;
    END IF;
    IF (SELECT c.relkind FROM pg_class c WHERE c.oid = obj_oid) = 'v' THEN
      SELECT COALESCE(bool_or(lower(split_part(u, '=', 2)) IN ('true','on','1','yes')), false)
        INTO cap_inv
        FROM unnest(rec.reloptions) AS u WHERE u LIKE 'security_invoker=%';
      SELECT c.reloptions INTO cur_opts FROM pg_class c WHERE c.oid = obj_oid;
      SELECT COALESCE(bool_or(lower(split_part(u, '=', 2)) IN ('true','on','1','yes')), false)
        INTO cur_inv
        FROM unnest(cur_opts) AS u WHERE u LIKE 'security_invoker=%';
      IF cur_inv IS DISTINCT FROM cap_inv THEN
        RAISE EXCEPTION 'rollback security_invoker mismatch for view % (wanted %, got %)',
          rec.obj_key, cap_inv, cur_inv;
      END IF;
    END IF;
  END LOOP;
END
$do$;
DO $do$
DECLARE r text;
BEGIN
  IF to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000') IS NOT NULL THEN RETURN; END IF;
  FOREACH r IN ARRAY ARRAY[
    'public.grant_tool_credits(uuid,integer,text,text)' ,
    'public.consume_tool_credits(uuid,text,text)' ,
    'public.refund_tool_credits(uuid,uuid)' ,
    'public.get_credit_snapshot(uuid)' ,
    'public.automation_acknowledge_investigation_step(uuid,uuid,integer,text,text,uuid)' ,
    'public.automation_approve_webhook_execution(uuid,uuid,integer,integer,integer,integer,integer,jsonb)' ,
    'public.automation_attest_case_audit_handoff(uuid,uuid,uuid,integer,text,boolean,boolean,boolean,boolean,uuid)' ,
    'public.automation_bulk_operation_usage(uuid)' ,
    'public.automation_bulk_toggle_workflows(uuid,uuid,jsonb,boolean)' ,
    'public.automation_capture_incident_evidence(uuid,uuid,text,uuid,uuid)' ,
    'public.automation_case_audit_handoff_assessment(uuid,uuid)' ,
    'public.automation_case_audit_handoff_history(uuid,uuid)' ,
    'public.automation_case_audit_package_inbox(uuid,uuid)' ,
    'public.automation_case_audit_projection(uuid,uuid,uuid)' ,
    'public.automation_claim_due_schedule()' ,
    'public.automation_claim_github_issue(uuid,uuid,integer)' ,
    'public.automation_clear_resolved_approvals(uuid)' ,
    'public.automation_complete_scheduled_run(uuid,uuid,integer,integer,text,integer,integer,integer,integer,jsonb,text,text)' ,
    'public.automation_connect_github_issues(uuid,text,text,text,text,text)' ,
    'public.automation_create_case_audit_package(uuid,uuid,integer,uuid,uuid)' ,
    'public.automation_create_investigation_plan(uuid,uuid,integer,jsonb,uuid)' ,
    'public.automation_defer_scheduled_run(uuid,uuid,integer)' ,
    'public.automation_delete_schedule(uuid,uuid)' ,
    'public.automation_delete_webhook(uuid,uuid)' ,
    'public.automation_delete_workflow(uuid,uuid)' ,
    'public.automation_disconnect_github_issues(uuid)' ,
    'public.automation_enqueue_webhook_approval(uuid,uuid,uuid,integer,integer,uuid,text,text,text,integer)' ,
    'public.automation_fail_scheduled_run(uuid,uuid,integer)' ,
    'public.automation_finish_github_issue_status(uuid,uuid,text,text)' ,
    'public.automation_finish_github_issue(uuid,uuid,text,integer,text,text)' ,
    'public.automation_finish_github_read(uuid,uuid,boolean,integer,jsonb,text)' ,
    'public.automation_governed_incident_transition(uuid,uuid,integer,text,text,uuid)' ,
    'public.automation_guard_planned_reopen()' ,
    'public.automation_guard_planned_resolution()' ,
    'public.automation_guard_run_classification()' ,
    'public.automation_housekeep_approval_inbox(uuid)' ,
    'public.automation_housekeep_github_issue_status(uuid)' ,
    'public.automation_housekeep_github_issues(uuid)' ,
    'public.automation_incident_audit_trace(uuid,uuid)' ,
    'public.automation_incident_closure_history(uuid,uuid)' ,
    'public.automation_incident_closure_preflight(uuid,uuid)' ,
    'public.automation_incident_coverage_page(uuid,integer,timestamp with time zone,uuid)' ,
    'public.automation_incident_daily_trend(uuid,integer)' ,
    'public.automation_incident_evidence_list(uuid,uuid)' ,
    'public.automation_incident_inbox(uuid,text,text,integer)' ,
    'public.automation_incident_lifecycle_check(uuid,uuid)' ,
    'public.automation_incident_operational_report(uuid,integer)' ,
    'public.automation_incident_readiness_report(uuid)' ,
    'public.automation_incident_recovery_check(uuid,uuid)' ,
    'public.automation_incident_reopen_history(uuid,uuid)' ,
    'public.automation_incident_reopen_preflight(uuid,uuid)' ,
    'public.automation_incident_timeline(uuid,uuid)' ,
    'public.automation_instantiate_template(uuid,text,uuid)' ,
    'public.automation_mark_github_issue_previewed(uuid,uuid,integer)' ,
    'public.automation_observability_snapshot(uuid)' ,
    'public.automation_open_incident(uuid,text,uuid,text,text,text,uuid)' ,
    'public.automation_prepare_audit_export(uuid,uuid,uuid,text)' ,
    'public.automation_prepare_github_issue(uuid,uuid,text,text,text)' ,
    'public.automation_prepare_github_workflow_issue(uuid,uuid,text,text,text,uuid,integer,text)' ,
    'public.automation_preview_usage(uuid)' ,
    'public.automation_prune_audit_recovery(uuid)' ,
    'public.automation_prune_bulk_receipts(uuid)' ,
    'public.automation_prune_github_reads(uuid)' ,
    'public.automation_prune_schedule_outputs()' ,
    'public.automation_prune_template_metadata(uuid)' ,
    'public.automation_quarantine_schedule(uuid,uuid,integer,text,uuid)' ,
    'public.automation_query_run_history(uuid,uuid,text,timestamp with time zone,uuid,integer)' ,
    'public.automation_read_investigation_plan(uuid,uuid)' ,
    'public.automation_record_incident_closure_decision(uuid,uuid,integer,integer,text,text,uuid)' ,
    'public.automation_record_incident_reopen_decision(uuid,uuid,integer,integer,uuid,text,text,text,uuid)' ,
    'public.automation_record_run(uuid,uuid,integer,uuid,text,integer,integer,integer,integer,jsonb)' ,
    'public.automation_record_webhook_run(uuid,uuid,uuid,integer,uuid,text,integer,integer,integer,integer,jsonb,integer)' ,
    'public.automation_record_workflow_preview(uuid,uuid,integer,uuid,text,integer,integer,integer)' ,
    'public.automation_recovery_review_inbox(uuid)' ,
    'public.automation_register_webhook(uuid,uuid,text,text,boolean)' ,
    'public.automation_reject_github_issue(uuid,uuid)' ,
    'public.automation_reject_webhook_approval(uuid,uuid)' ,
    'public.automation_reserve_github_issue_status(uuid,uuid,uuid)' ,
    'public.automation_reserve_github_read(uuid,text,text,uuid)' ,
    'public.automation_review_case_audit_package(uuid,uuid,text,text,boolean,boolean,boolean,uuid)' ,
    'public.automation_review_quarantine(uuid,uuid,text,text,uuid)' ,
    'public.automation_save_schedule(uuid,uuid,integer,text,text,uuid)' ,
    'public.automation_save_workflow(uuid,text,jsonb,uuid)' ,
    'public.automation_set_github_read_policy(uuid,boolean,integer)' ,
    'public.automation_set_webhook_approval(uuid,uuid,boolean)' ,
    'public.automation_set_webhook_enabled(uuid,uuid,boolean)' ,
    'public.automation_set_webhook_limits(uuid,uuid,integer,integer)' ,
    'public.automation_set_workflow_policy(uuid,uuid,integer,integer,integer,boolean,boolean)' ,
    'public.automation_toggle_github_issues(uuid,boolean)' ,
    'public.automation_toggle_schedule(uuid,uuid,boolean)' ,
    'public.automation_toggle_workflow(uuid,uuid,boolean)' ,
    'public.automation_transition_incident(uuid,uuid,integer,text,text,uuid)' ,
    'public.automation_transition_investigation_plan(uuid,uuid,integer,text,text,uuid)' ,
    'public.automation_webhook_usage(uuid)' ,
    'public.automation_workflow_policy_status(uuid,uuid)' ,
    'public.automation_workflow_preflight(uuid,uuid,text,integer,integer)' ,
    'public.calculate_risk_score(uuid)' ,
    'public.check_and_auto_submit_test(uuid)' ,
    'public.cloud_claim_recovery_rehearsal(uuid,uuid,uuid)' ,
    'public.cloud_finish_recovery_rehearsal(uuid,uuid,uuid,integer,text)' ,
    'public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid)' ,
    'public.cloud_release_capacity_hold(uuid,uuid,uuid)' ,
    'public.consume_tool_credits(uuid,text,text)' ,
    'public.ctf_claim_verification_attempt(uuid,text)' ,
    'public.ctf_hosted_reserve_quote(text,uuid,uuid,text,text,bigint,timestamp with time zone)' ,
    'public.ctf_http_read_assessment(uuid,uuid)' ,
    'public.ctf_http_record_fenced_observation(uuid,uuid,text,text,jsonb,text,text,text,uuid)' ,
    'public.ctf_http_record_observation(uuid,uuid,text,text,jsonb,text,text)' ,
    'public.ctf_http_submit_assessment(uuid,uuid,text,jsonb)' ,
    'public.ctf_range_check_access_grant(uuid,uuid,text)' ,
    'public.ctf_range_claim_queued_session()' ,
    'public.ctf_range_issue_access_grant(uuid,uuid,text)' ,
    'public.ctf_range_report_session(uuid,text,text)' ,
    'public.ctf_range_request_session(uuid,text)' ,
    'public.ctf_range_revoke_access_after_stop()' ,
    'public.ctf_range_stop_session(uuid,uuid)' ,
    'public.ctf_range_worker_acquire(text,uuid)' ,
    'public.ctf_range_worker_claim(text,uuid)' ,
    'public.ctf_range_worker_inventory(text,uuid)' ,
    'public.ctf_range_worker_release(text,uuid)' ,
    'public.ctf_range_worker_report(text,uuid,uuid,text,text)' ,
    'public.docker_accept_signed_report(uuid,timestamp with time zone,text,boolean,text,integer)' ,
    'public.docker_command_authorize(uuid,uuid)' ,
    'public.docker_command_claim(uuid)' ,
    'public.docker_command_consume_nonce(uuid,text,timestamp with time zone)' ,
    'public.docker_command_finish(uuid,uuid,text)' ,
    'public.docker_create_control_request(uuid,uuid,uuid,text,text)' ,
    'public.docker_decide_control_request(uuid,uuid,text)' ,
    'public.docker_identity_begin_enrollment(uuid,uuid,text,text,text)' ,
    'public.docker_identity_create_workspace(uuid,text)' ,
    'public.docker_identity_finish_enrollment(uuid,uuid,text)' ,
    'public.docker_identity_revoke_enrollment(uuid,uuid)' ,
    'public.docker_lab_escalate_incident(uuid,uuid,text)' ,
    'public.docker_lab_open_incident(uuid,uuid,text)' ,
    'public.docker_lab_release_incident_hold(uuid,uuid,text)' ,
    'public.docker_lab_triage_incident(uuid,uuid,text,text)' ,
    'public.docker_release_decide_review(uuid,uuid,text,text)' ,
    'public.docker_release_event_before_insert()' ,
    'public.docker_release_event_prevent_mutation()' ,
    'public.docker_release_event_sha256(bigint,uuid,uuid,uuid,text,text,timestamp with time zone,text)' ,
    'public.docker_release_export_audit(uuid,uuid)' ,
    'public.docker_release_invite_reviewer(uuid,uuid,uuid,text)' ,
    'public.docker_release_respond_reviewer(uuid,uuid,text,text,text)' ,
    'public.docker_release_submit_review(uuid,uuid,text,text,text,text,text,text)' ,
    'public.docker_set_control_policy(uuid,boolean,integer)' ,
    'public.education_block_final_grade_bulk_erasure()' ,
    'public.education_block_final_grade_ledger_rewrite()' ,
    'public.education_block_finalized_answer_change()' ,
    'public.education_block_finalized_attempt_change()' ,
    'public.education_finalize_cbt_grade(uuid)' ,
    'public.education_lms_request(uuid)' ,
    'public.education_lms_require_entitlement()' ,
    'public.education_lms_teacher()' ,
    'public.education_lms_validate_content(text,text,jsonb)' ,
    'public.education_publication_ready(uuid)' ,
    'public.education_reject_finalized_review_change()' ,
    'public.education_worker_expire(integer)' ,
    'public.education_worker_grade_batch(integer)' ,
    'public.education_worker_grade_candidates(integer)' ,
    'public.get_credit_snapshot(uuid)' ,
    'public.get_threat_statistics(integer)' ,
    'public.grant_tool_credits(uuid,integer,text,text)' ,
    'public.handle_new_user()' ,
    'public.prevent_profile_role_escalation()' ,
    'public.refund_tool_credits(uuid,uuid)' ,
    'public.security_case_guard_asset_scope()' ,
    'public.security_case_guard_finding_scope()' ,
    'public.security_case_record_evidence_link()' ,
    'public.security_case_record_finding_history()' ,
    'public.security_evidence_gateway_reserve_v2(uuid,uuid,bigint)' ,
    'public.security_evidence_gateway_reserve(uuid,uuid,bigint)' ,
    'public.security_scanner_admit(uuid,uuid)' ,
    'public.set_pentest_engagement_updated_at()' ,
    'public.update_updated_at_column()' ,
    'public.workspace_check_step_limit()' ,
    'public.workspace_enforce_owner_limits()' ,
    'public.workspace_import_advance_checkpoint()' ,
    'public.workspace_import_assert_clean(uuid,uuid)' ,
    'public.workspace_import_project_signature(uuid)' ,
    'public.workspace_import_set_initial_checkpoint()' ,
    'public.workspace_import_status_transition_guard()' ,
    'public.workspace_project_archive_guard()' ,
    'public.workspace_record_activity()' ,
    'public.workspace_save_item_revision()' ,
    'public.workspace_task_completion_clock()' ,
    'public.workspace_team_assignment_event()' ,
    'public.workspace_touch_updated_at()' ,
    'public.workspace_verify_file_upload()'
  ] LOOP
    IF to_regprocedure(r) IS NOT NULL THEN
      EXECUTE format('GRANT ALL ON FUNCTION %s TO anon, authenticated, service_role', r);
    END IF;
  END LOOP;
END
$do$;
DO $do$
DECLARE t text;
BEGIN
  IF to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000') IS NOT NULL THEN RETURN; END IF;
  FOREACH t IN ARRAY ARRAY[
    'public.ai_documents' ,
    'public.ai_security_analysis' ,
    'public.api_keys' ,
    'public.audit_logs' ,
    'public.blog_posts' ,
    'public.chat_history' ,
    'public.contact_submissions' ,
    'public.conversation_sessions' ,
    'public.cyber_profiles' ,
    'public.dashboard_stats' ,
    'public.document_chunks' ,
    'public.encrypted_data' ,
    'public.encryption_keys' ,
    'public.network_traffic_analysis' ,
    'public.notifications' ,
    'public.options' ,
    'public.pricing_plans' ,
    'public.profiles' ,
    'public.project_requests' ,
    'public.projects' ,
    'public.questions' ,
    'public.recent_activities' ,
    'public.security_incidents' ,
    'public.service_admin_amendment_queue' ,
    'public.service_customer_amendment_queue' ,
    'public.service_request_journal' ,
    'public.services' ,
    'public.students' ,
    'public.subscribers' ,
    'public.system_metrics' ,
    'public.teachers' ,
    'public.tests' ,
    'public.threads' ,
    'public.threat_intelligence' ,
    'public.tool_usage' ,
    'public.user_achievements' ,
    'public.user_answers' ,
    'public.user_attempts' ,
    'public.user_profiles' ,
    'public.user_roles' ,
    'public.users' ,
    'public.vulnerability_details'
  ] LOOP
    IF to_regclass(t) IS NOT NULL THEN
      EXECUTE format('GRANT ALL ON TABLE %s TO anon', t);
    END IF;
  END LOOP;
END
$do$;
DO $do$
DECLARE v text;
BEGIN
  IF to_regclass('supabase_migrations.privilege_hardening_acl_20261215000000') IS NOT NULL THEN RETURN; END IF;
  FOREACH v IN ARRAY ARRAY[
    'public.service_admin_amendment_queue' ,
    'public.service_customer_amendment_queue' ,
    'public.service_request_journal'
  ] LOOP
    IF to_regclass(v) IS NOT NULL
       AND (SELECT relkind FROM pg_class WHERE oid = to_regclass(v)) = 'v' THEN
      EXECUTE format('ALTER VIEW %s RESET (security_invoker)', v);
    END IF;
  END LOOP;
END
$do$;
-- Drop the exact-restore capture table (private to supabase_migrations).
DROP TABLE IF EXISTS supabase_migrations.privilege_hardening_acl_20261215000000;
DELETE FROM supabase_migrations.schema_migrations WHERE version = '20261215000000';
COMMIT;
