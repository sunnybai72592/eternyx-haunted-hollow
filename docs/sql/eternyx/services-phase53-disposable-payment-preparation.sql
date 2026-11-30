-- Disposable PG17 only; genuine SQL roles and rollback, no provider calls.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
UPDATE public.service_requests SET status='proposal_sent' WHERE id='33333333-3333-4333-8333-333333333333';
SELECT id AS scope FROM public.service_scope_reviews WHERE request_id='33333333-3333-4333-8333-333333333333' LIMIT 1 \gset
INSERT INTO public.service_quotations(request_id,scope_review_id,author_id,amount_minor,terms,valid_until)
VALUES('33333333-3333-4333-8333-333333333333',:'scope',auth.uid(),25000,'Synthetic quotation for payment preparation; no actual charge is authorized.',clock_timestamp()+interval '1 day') RETURNING id AS quote \gset
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
INSERT INTO public.service_quote_acceptances(request_id,quotation_id,owner_id,acknowledged)
VALUES('33333333-3333-4333-8333-333333333333',:'quote',auth.uid(),true) RETURNING id AS accepted \gset
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
INSERT INTO public.service_order_plans(request_id,acceptance_id,prepared_by,plan_summary)
VALUES('33333333-3333-4333-8333-333333333333',:'accepted',auth.uid(),'Synthetic order preparation; no payment or work authorization.');
INSERT INTO public.service_order_milestones(request_id,author_id,title,acceptance_criteria)
VALUES('33333333-3333-4333-8333-333333333333',auth.uid(),'Synthetic plan','Synthetic criteria for payment preparation only.');
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $t$ BEGIN
 BEGIN
  PERFORM public.prepare_service_payment('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase53 unacknowledged plan prepared';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
INSERT INTO public.service_order_plan_acknowledgements(request_id,owner_id,milestone_count,acknowledged)
VALUES('33333333-3333-4333-8333-333333333333',auth.uid(),1,true);
SELECT public.prepare_service_payment('33333333-3333-4333-8333-333333333333') AS intent \gset
SELECT set_config('eternyx.phase53.intent',:'intent',true) \gset
DO $t$ BEGIN
 IF public.prepare_service_payment('33333333-3333-4333-8333-333333333333') IS DISTINCT FROM current_setting('eternyx.phase53.intent')::uuid THEN RAISE EXCEPTION 'Phase53 repeated intent not idempotent'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.service_payment_register WHERE id=current_setting('eternyx.phase53.intent')::uuid AND amount_minor=25000 AND currency='USD' AND NOT checkout_enabled AND NOT payment_verified AND payment_state='awaiting_provider_approval') THEN RAISE EXCEPTION 'Phase53 authoritative amount or dormant state missing'; END IF;
 BEGIN
  INSERT INTO public.service_payment_intents(request_id,owner_id,amount_minor,currency)
  VALUES('33333333-3333-4333-8333-333333333333',auth.uid(),1,'USD');
  RAISE EXCEPTION 'Phase53 client supplied financial amount';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.service_payment_intents SET amount_minor=1 WHERE id=current_setting('eternyx.phase53.intent')::uuid;
  RAISE EXCEPTION 'Phase53 amount mutated';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.service_payment_register) THEN RAISE EXCEPTION 'Phase53 cross-account leak'; END IF;
 BEGIN
  PERFORM public.prepare_service_payment('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase53 cross-account intent allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.service_payment_register WHERE id=current_setting('eternyx.phase53.intent')::uuid) THEN RAISE EXCEPTION 'Phase53 admin reconciliation visibility missing'; END IF;
 BEGIN
  PERFORM public.prepare_service_payment('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase53 admin impersonated owner';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM eternyx_private.reconcile_service_payment_rehearsal('event-capture',current_setting('eternyx.phase53.intent')::uuid,'transaction-one','capture',25000,'USD');
  RAISE EXCEPTION 'Phase53 browser admin forged reconciliation';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
-- Only the disposable database owner may run the synthetic rehearsal.
DO $t$
DECLARE i uuid:=current_setting('eternyx.phase53.intent')::uuid;
BEGIN
 BEGIN
  PERFORM eternyx_private.reconcile_service_payment_rehearsal('event-refund-first',i,'transaction-one','refund',25000,'USD');
  RAISE EXCEPTION 'Phase53 refund before capture';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM eternyx_private.reconcile_service_payment_rehearsal('event-mismatch',i,'transaction-one','capture',1,'USD');
  RAISE EXCEPTION 'Phase53 mismatched amount accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM eternyx_private.reconcile_service_payment_rehearsal('event-currency',i,'transaction-one','capture',25000,'EUR');
  RAISE EXCEPTION 'Phase53 mismatched currency accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF eternyx_private.reconcile_service_payment_rehearsal('event-capture',i,'transaction-one','capture',25000,'USD')<>'synthetic_capture_matched' THEN RAISE EXCEPTION 'Phase53 synthetic capture missing'; END IF;
 IF eternyx_private.reconcile_service_payment_rehearsal('event-capture',i,'transaction-one','capture',25000,'USD')<>'synthetic_duplicate' THEN RAISE EXCEPTION 'Phase53 duplicate event not idempotent'; END IF;
 BEGIN
  PERFORM eternyx_private.reconcile_service_payment_rehearsal('event-capture',i,'transaction-two','capture',25000,'USD');
  RAISE EXCEPTION 'Phase53 colliding event accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  PERFORM eternyx_private.reconcile_service_payment_rehearsal('event-other-capture',i,'transaction-two','capture',25000,'USD');
  RAISE EXCEPTION 'Phase53 duplicate capture allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
 IF eternyx_private.reconcile_service_payment_rehearsal('event-refund',i,'transaction-one','refund',25000,'USD')<>'synthetic_refund_matched' THEN RAISE EXCEPTION 'Phase53 synthetic refund missing'; END IF;
 IF (SELECT count(*) FROM eternyx_private.service_payment_rehearsal_events WHERE intent_id=i)<>2 THEN RAISE EXCEPTION 'Phase53 synthetic event count incorrect'; END IF;
END $t$;
SET LOCAL ROLE authenticated;
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.service_payment_register WHERE payment_verified OR checkout_enabled) THEN RAISE EXCEPTION 'Phase53 synthetic receipt exposed as actual payment'; END IF;
 BEGIN
  UPDATE public.service_requests SET status='in_progress' WHERE id='33333333-3333-4333-8333-333333333333';
  RAISE EXCEPTION 'Phase53 synthetic event bypassed delivery';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
UPDATE public.service_requests SET status='declined' WHERE id='33333333-3333-4333-8333-333333333333';
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.service_payment_register WHERE id=current_setting('eternyx.phase53.intent')::uuid AND payment_state='closed') THEN RAISE EXCEPTION 'Phase53 closed payment preparation missing'; END IF;
 BEGIN
  PERFORM public.prepare_service_payment('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase53 closed request prepared';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $t$ BEGIN
 BEGIN
  PERFORM 1 FROM public.service_payment_register;
  RAISE EXCEPTION 'Phase53 anonymous access allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
SET LOCAL ROLE services_staging_auditor;
DO $t$ BEGIN
 BEGIN
  PERFORM 1 FROM public.service_payment_intents;
  RAISE EXCEPTION 'Phase53 auditor payment access allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS Phase53 immutable payment preparation, owner privacy, synthetic reconciliation and retained fulfillment lock';
