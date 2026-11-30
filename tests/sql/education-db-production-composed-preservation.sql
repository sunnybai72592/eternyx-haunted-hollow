-- The exact historical rows and existing billing projections must remain unchanged.
DO $$ DECLARE actual jsonb; BEGIN
 SELECT jsonb_build_object(
 'test',(SELECT to_jsonb(t) FROM public.tests t WHERE id='10000000-0000-4000-8000-000000000001'),
 'attempt',(SELECT to_jsonb(a) FROM public.user_attempts a WHERE id='20000000-0000-4000-8000-000000000001'),
 'question',(SELECT to_jsonb(q) FROM public.questions q WHERE id='40000000-0000-4000-8000-000000000001'),
 'option',(SELECT to_jsonb(o) FROM public.options o WHERE id='50000000-0000-4000-8000-000000000001'),
 'answer',(SELECT to_jsonb(a) FROM public.user_answers a WHERE id='60000000-0000-4000-8000-000000000001'),
 'student',(SELECT to_jsonb(s) FROM public.students s WHERE id='30000000-0000-4000-8000-000000000001')) INTO actual;
 IF actual IS DISTINCT FROM (SELECT receipt FROM public.education_ci_upgrade_baseline) OR EXISTS(SELECT 1 FROM public.education_final_grades WHERE attempt_id='20000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Historical record changed or legacy grade promoted'; END IF;
 IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY stripe_subscription_id) FROM public.billing_subscriptions s) IS DISTINCT FROM (SELECT stripe_rows FROM public.education_ci_billing_baseline)
 OR (SELECT jsonb_agg(to_jsonb(s) ORDER BY polar_subscription_id) FROM public.polar_billing_subscriptions s) IS DISTINCT FROM (SELECT polar_rows FROM public.education_ci_billing_baseline) THEN RAISE EXCEPTION 'Existing billing projection changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.plan_entitlements WHERE feature_key='education.lms') OR EXISTS(SELECT 1 FROM public.education_lms_courses) OR EXISTS(SELECT 1 FROM public.credit_accounts) OR EXISTS(SELECT 1 FROM public.credit_ledger) THEN RAISE EXCEPTION 'Unexpected live-style activation'; END IF;
END $$;
\echo PASS: historical records and billing projections identical; no LMS policy or credit activation
