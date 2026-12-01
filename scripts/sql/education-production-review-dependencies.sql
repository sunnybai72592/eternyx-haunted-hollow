-- Catalog-only dependency inventory. Read-only; no account/grade/answer contents.
-- Execute only through an explicitly approved read-only connection; do not put live credentials in CI.
BEGIN READ ONLY;
SET LOCAL statement_timeout='5s';
WITH target AS (
 SELECT oid,relname FROM pg_class WHERE relnamespace='public'::regnamespace
 AND relname IN ('teachers','tests','questions','options','user_attempts','user_answers','students','users','billing_subscriptions','polar_billing_subscriptions','stripe_webhook_events','polar_webhook_events','plan_entitlements','credit_accounts','credit_ledger')
), views AS (
 SELECT DISTINCT n.nspname AS schema_name,c.relname AS dependent,t.relname AS referenced,c.relkind,
 has_table_privilege('anon',c.oid,'SELECT') AS anon_read,has_table_privilege('authenticated',c.oid,'SELECT') AS auth_read
 FROM pg_depend d JOIN target t ON t.oid=d.refobjid JOIN pg_rewrite r ON d.classid='pg_rewrite'::regclass AND d.objid=r.oid
 JOIN pg_class c ON c.oid=r.ev_class JOIN pg_namespace n ON n.oid=c.relnamespace WHERE d.refclassid='pg_class'::regclass AND c.oid<>t.oid
), fks AS (
 SELECT conrelid::regclass::text AS child,confrelid::regclass::text AS parent,conname,pg_get_constraintdef(oid) AS definition
 FROM pg_constraint WHERE contype='f' AND (conrelid IN(SELECT oid FROM target) OR confrelid IN(SELECT oid FROM target))
), functions AS (
 SELECT n.nspname AS schema_name,p.proname,pg_get_function_identity_arguments(p.oid) AS args,p.prosecdef AS definer,
 has_function_privilege('anon',p.oid,'EXECUTE') AS anon_exec,has_function_privilege('authenticated',p.oid,'EXECUTE') AS auth_exec
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','auth') AND p.prokind='f' AND EXISTS(SELECT 1 FROM target t WHERE p.prosrc ~* ('\m(public\.)?'||t.relname||'\M'))
)
SELECT jsonb_build_object('dependent_views',coalesce((SELECT jsonb_agg(to_jsonb(views)) FROM views),'[]'::jsonb),
 'foreign_keys',coalesce((SELECT jsonb_agg(to_jsonb(fks)) FROM fks),'[]'::jsonb),
 'function_candidates',coalesce((SELECT jsonb_agg(to_jsonb(functions)) FROM functions),'[]'::jsonb)) AS inventory;
ROLLBACK;
