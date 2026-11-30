-- Catalog-only release verdict. No row reads, mutations or claims of hosted acceptance.
WITH relations(schema_name,relation_name,kind,insert_columns) AS (VALUES
 ('public','service_quotations','r',ARRAY['request_id','scope_review_id','author_id','amount_minor','terms','valid_until']),
 ('public','service_quote_acceptances','r',ARRAY['request_id','quotation_id','owner_id','acknowledged']),
 ('public','service_order_plans','r',ARRAY['request_id','acceptance_id','prepared_by','plan_summary']),
 ('public','service_order_milestones','r',ARRAY['request_id','author_id','title','acceptance_criteria']),
 ('public','service_order_plan_acknowledgements','r',ARRAY['request_id','owner_id','milestone_count','acknowledged']),
 ('public','service_payment_intents','r',ARRAY['request_id','owner_id']),
 ('public','service_delivery_rehearsal_admissions','r',ARRAY[]::text[]),
 ('public','service_delivery_review_versions','r',ARRAY['request_id','milestone_id','author_id','title','body']),
 ('public','service_delivery_review_responses','r',ARRAY['request_id','milestone_id','version_id','owner_id','decision','note']),
 ('public','service_quotation_register','v',ARRAY[]::text[]),
 ('public','service_order_plan_register','v',ARRAY[]::text[]),
 ('public','service_payment_register','v',ARRAY[]::text[]),
 ('public','service_delivery_review_register','v',ARRAY[]::text[]),
 ('eternyx_private','service_payment_rehearsal_events','r',ARRAY[]::text[])
), actual AS (
 SELECT e.*,c.oid,c.relkind,c.relrowsecurity,c.reloptions FROM relations e
 LEFT JOIN pg_catalog.pg_namespace n ON n.nspname=e.schema_name
 LEFT JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relname=e.relation_name
), routines(signature,public_rpc) AS (VALUES
 ('eternyx_private.guard_service_quote_publish()',false),
 ('eternyx_private.guard_service_quote_accept()',false),
 ('eternyx_private.serialize_service_commercial_status()',false),
 ('eternyx_private.guard_service_order_plan()',false),
 ('eternyx_private.guard_service_order_milestone()',false),
 ('eternyx_private.guard_service_order_ack()',false),
 ('eternyx_private.guard_service_payment_intent()',false),
 ('public.prepare_service_payment(uuid)',true),
 ('eternyx_private.reconcile_service_payment_rehearsal(text,uuid,text,text,integer,text)',false),
 ('eternyx_private.guard_service_delivery_review_version()',false),
 ('eternyx_private.guard_service_delivery_review_response()',false)
), fn AS (
 SELECT r.*,p.oid,p.prosecdef,p.proconfig,p.provolatile,p.proacl,p.proowner FROM routines r
 LEFT JOIN pg_catalog.pg_proc p ON p.oid=pg_catalog.to_regprocedure(r.signature)
), expected_triggers(relation_name,trigger_name,signature) AS (VALUES
 ('service_quotations','service_quote_publish_guard','eternyx_private.guard_service_quote_publish()'),
 ('service_quote_acceptances','service_quote_accept_guard','eternyx_private.guard_service_quote_accept()'),
 ('service_requests','service_commercial_status_serialize','eternyx_private.serialize_service_commercial_status()'),
 ('service_order_plans','service_order_plan_guard','eternyx_private.guard_service_order_plan()'),
 ('service_order_milestones','service_order_milestone_guard','eternyx_private.guard_service_order_milestone()'),
 ('service_order_plan_acknowledgements','service_order_ack_guard','eternyx_private.guard_service_order_ack()'),
 ('service_payment_intents','service_payment_intent_guard','eternyx_private.guard_service_payment_intent()'),
 ('service_delivery_review_versions','service_delivery_version_guard','eternyx_private.guard_service_delivery_review_version()'),
 ('service_delivery_review_responses','service_delivery_response_guard','eternyx_private.guard_service_delivery_review_response()'),
 ('service_requests','service_requests_delivery_gate','eternyx_private.prevent_unverified_service_delivery()')
), denied_roles(role_name) AS (VALUES ('anon'),('service_role'),('services_staging_auditor')),
facts AS (
 SELECT
 (SELECT count(*)=14 AND bool_and(oid IS NOT NULL AND relkind::text=kind) FROM actual) AS exact_relation_presence,
 (SELECT count(*)=10 AND bool_and(coalesce(relrowsecurity,false)) FROM actual WHERE kind='r') AS tables_rls,
 (SELECT count(*)=4 AND bool_and(coalesce('security_invoker=true'=ANY(reloptions),false)) FROM actual WHERE kind='v') AS views_invoker,
 NOT EXISTS(SELECT 1 FROM actual a CROSS JOIN denied_roles r WHERE a.oid IS NOT NULL AND
  (has_table_privilege(r.role_name,a.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_any_column_privilege(r.role_name,a.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) AS denied_role_relation_access,
 NOT EXISTS(SELECT 1 FROM actual a WHERE a.oid IS NOT NULL AND
  (has_table_privilege('authenticated',a.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
   OR has_any_column_privilege('authenticated',a.oid,'UPDATE,REFERENCES')
   OR has_table_privilege('authenticated',a.oid,'SELECT') IS DISTINCT FROM (a.schema_name='public')
   OR EXISTS(SELECT 1 FROM pg_catalog.pg_attribute x WHERE x.attrelid=a.oid AND x.attnum>0 AND NOT x.attisdropped
     AND has_column_privilege('authenticated',a.oid,x.attnum,'INSERT') IS DISTINCT FROM (x.attname::text=ANY(a.insert_columns))))) AS authenticated_column_boundary,
 (SELECT count(*)=11 AND bool_and(oid IS NOT NULL AND NOT prosecdef AND provolatile='v' AND proconfig IN (ARRAY['search_path='],ARRAY['search_path=""'])) FROM fn) AS invoker_routine_config,
 NOT EXISTS(SELECT 1 FROM fn f CROSS JOIN denied_roles r WHERE f.oid IS NOT NULL AND has_function_privilege(r.role_name,f.oid,'EXECUTE')) AS denied_role_routine_access,
 NOT EXISTS(SELECT 1 FROM fn f WHERE f.oid IS NOT NULL AND (has_function_privilege('authenticated',f.oid,'EXECUTE') IS DISTINCT FROM f.public_rpc
  OR EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(f.proacl,acldefault('f',f.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))) AS exact_routine_execution,
 (SELECT count(*)=10 FROM expected_triggers e JOIN pg_catalog.pg_trigger t ON t.tgrelid=to_regclass('public.'||e.relation_name) AND t.tgname=e.trigger_name AND t.tgfoid=to_regprocedure(e.signature) AND t.tgenabled='O' AND NOT t.tgisinternal) AS enabled_commercial_and_delivery_guards,
 (SELECT count(*)=17 FROM pg_catalog.pg_policy p JOIN actual a ON a.oid=p.polrelid WHERE a.kind='r') AS commercial_policy_count
)
SELECT row_to_json(facts)::text FROM facts;
