-- DISPOSABLE SYNTHETIC DATABASE ONLY. Never run against hosted accounts.
-- Emits only table counts and deterministic digests of synthetic rows.
SELECT 'auth.users' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM auth.users x
UNION ALL
SELECT 'public.admin_users' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.admin_users x
UNION ALL
SELECT 'public.service_requests' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_requests x
UNION ALL
SELECT 'public.service_scope_reviews' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_scope_reviews x
UNION ALL
SELECT 'public.service_quotations' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_quotations x
UNION ALL
SELECT 'public.service_quote_acceptances' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_quote_acceptances x
UNION ALL
SELECT 'public.service_order_plans' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_order_plans x
UNION ALL
SELECT 'public.service_order_milestones' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_order_milestones x
UNION ALL
SELECT 'public.service_order_plan_acknowledgements' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_order_plan_acknowledgements x
UNION ALL
SELECT 'public.service_payment_intents' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_payment_intents x
UNION ALL
SELECT 'eternyx_private.service_payment_rehearsal_events' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM eternyx_private.service_payment_rehearsal_events x
UNION ALL
SELECT 'public.service_delivery_rehearsal_admissions' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_delivery_rehearsal_admissions x
UNION ALL
SELECT 'public.service_delivery_review_versions' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_delivery_review_versions x
UNION ALL
SELECT 'public.service_delivery_review_responses' AS relation,count(*) AS row_count,encode(sha256(convert_to(coalesce(string_agg(row_to_json(x)::text,'|' ORDER BY row_to_json(x)::text),''),'UTF8')),'hex') AS row_digest FROM public.service_delivery_review_responses x
ORDER BY relation;
