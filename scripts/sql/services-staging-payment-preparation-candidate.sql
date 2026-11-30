-- Phase53 review candidate; outside automatic migrations. Requires Phase51/52.
-- Provider-independent payment preparation. No live checkout, real money, or
-- fulfillment authorization. Existing subscription billing remains untouched.
CREATE TABLE public.service_payment_intents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE REFERENCES public.service_order_plans(request_id) ON DELETE RESTRICT,
 owner_id uuid NOT NULL REFERENCES auth.users(id),
 quotation_id uuid NOT NULL REFERENCES public.service_quotations(id) ON DELETE RESTRICT,
 amount_minor integer NOT NULL CHECK(amount_minor BETWEEN 1 AND 100000000),
 currency text NOT NULL CHECK(currency='USD'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.service_payment_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_payment_intents FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.service_payment_intents TO authenticated;
GRANT INSERT(request_id,owner_id) ON public.service_payment_intents TO authenticated;
CREATE POLICY service_payment_intent_participant_read ON public.service_payment_intents FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id AND (r.user_id=(SELECT auth.uid()) OR (SELECT public.is_admin()))));
CREATE POLICY service_payment_intent_owner_insert ON public.service_payment_intents FOR INSERT TO authenticated
 WITH CHECK(owner_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id AND r.user_id=(SELECT auth.uid())));
CREATE FUNCTION eternyx_private.guard_service_payment_intent()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE q record;
BEGIN
 IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid() OR NOT EXISTS(
  SELECT 1 FROM public.service_requests r WHERE r.id=NEW.request_id AND r.user_id=auth.uid()) THEN
  RAISE EXCEPTION 'Payment preparation requires request owner' USING ERRCODE='42501';
 END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Payment preparation requires read committed isolation' USING ERRCODE='25000';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('services-commercial-quote:'||NEW.request_id::text,0));
 SELECT p.quotation_id,p.currency,p.amount_minor INTO q FROM public.service_order_plan_register p
 WHERE p.request_id=NEW.request_id AND p.plan_state='awaiting_payment_verification' AND p.acknowledged_at IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payment preparation requires acknowledged open plan' USING ERRCODE='23514'; END IF;
 NEW.quotation_id:=q.quotation_id;
 NEW.amount_minor:=q.amount_minor;
 NEW.currency:=q.currency;
 NEW.created_at:=clock_timestamp();
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION eternyx_private.guard_service_payment_intent() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER service_payment_intent_guard BEFORE INSERT ON public.service_payment_intents
 FOR EACH ROW EXECUTE FUNCTION eternyx_private.guard_service_payment_intent();

-- Idempotent request creation: no client controls amount, currency or quote ID.
-- The invoker owns no additional privileges; trigger and RLS remain authoritative.
CREATE FUNCTION public.prepare_service_payment(p_request_id uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE intent_id uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=p_request_id AND r.user_id=auth.uid()) THEN
  RAISE EXCEPTION 'Payment preparation requires request owner' USING ERRCODE='42501';
 END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Payment preparation requires read committed isolation' USING ERRCODE='25000';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('services-commercial-quote:'||p_request_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.service_order_plan_register p WHERE p.request_id=p_request_id AND p.plan_state='awaiting_payment_verification') THEN
  RAISE EXCEPTION 'Payment preparation requires acknowledged open plan' USING ERRCODE='23514';
 END IF;
 INSERT INTO public.service_payment_intents(request_id,owner_id) VALUES(p_request_id,auth.uid())
 ON CONFLICT(request_id) DO NOTHING;
 SELECT id INTO intent_id FROM public.service_payment_intents WHERE request_id=p_request_id AND owner_id=auth.uid();
 IF intent_id IS NULL THEN RAISE EXCEPTION 'Payment preparation unavailable' USING ERRCODE='23514'; END IF;
 RETURN intent_id;
END $fn$;
REVOKE ALL ON FUNCTION public.prepare_service_payment(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.prepare_service_payment(uuid) TO authenticated;

CREATE VIEW public.service_payment_register WITH(security_invoker=true) AS
SELECT i.id,i.request_id,i.quotation_id,i.owner_id,i.amount_minor,i.currency,i.created_at,
 CASE WHEN p.plan_state<>'awaiting_payment_verification' THEN 'closed'
 ELSE 'awaiting_provider_approval' END AS payment_state,
 false AS checkout_enabled,false AS payment_verified
FROM public.service_payment_intents i JOIN public.service_order_plan_register p ON p.request_id=i.request_id;
REVOKE ALL ON public.service_payment_register FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.service_payment_register TO authenticated;

-- Synthetic reconciliation evidence only, inaccessible to all browser roles,
-- including authenticated administrators, and service_role. This is deliberately
-- NOT a payment receipt or a source of customer-visible paid state.
CREATE TABLE eternyx_private.service_payment_rehearsal_events (
 event_id text PRIMARY KEY CHECK(char_length(event_id) BETWEEN 8 AND 128),
 intent_id uuid NOT NULL REFERENCES public.service_payment_intents(id) ON DELETE RESTRICT,
 transaction_id text NOT NULL CHECK(char_length(transaction_id) BETWEEN 8 AND 128),
 event_kind text NOT NULL CHECK(event_kind IN ('capture','refund')),
 amount_minor integer NOT NULL CHECK(amount_minor>0),
 currency text NOT NULL CHECK(currency='USD'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(transaction_id,event_kind)
);
ALTER TABLE eternyx_private.service_payment_rehearsal_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON eternyx_private.service_payment_rehearsal_events FROM PUBLIC,anon,authenticated,service_role;
-- Owner-only deterministic rehearsal primitive. No exposed RPC, no grants,
-- no provider keys and no claimed signature verification. Real adapter must
-- independently authenticate provider, reconcile latest state and bind account.
CREATE FUNCTION eternyx_private.reconcile_service_payment_rehearsal(
 p_event_id text,p_intent_id uuid,p_transaction_id text,p_kind text,p_amount_minor integer,p_currency text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE i public.service_payment_intents%ROWTYPE; e eternyx_private.service_payment_rehearsal_events%ROWTYPE;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Rehearsal requires read committed isolation' USING ERRCODE='25000';
 END IF;
 SELECT * INTO i FROM public.service_payment_intents WHERE id=p_intent_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown payment intent' USING ERRCODE='23514'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('services-commercial-quote:'||i.request_id::text,0));
 IF p_amount_minor IS DISTINCT FROM i.amount_minor OR p_currency IS DISTINCT FROM i.currency
 OR p_kind IS NULL OR p_kind NOT IN ('capture','refund') THEN
  RAISE EXCEPTION 'Rehearsal amount, currency or event type mismatch' USING ERRCODE='23514';
 END IF;
 SELECT * INTO e FROM eternyx_private.service_payment_rehearsal_events WHERE event_id=p_event_id;
 IF FOUND THEN
  IF e.intent_id=p_intent_id AND e.transaction_id=p_transaction_id AND e.event_kind=p_kind
   AND e.amount_minor=p_amount_minor AND e.currency=p_currency THEN RETURN 'synthetic_duplicate'; END IF;
  RAISE EXCEPTION 'Rehearsal event ID collision' USING ERRCODE='23514';
 END IF;
 IF p_kind='capture' THEN
  IF NOT EXISTS(SELECT 1 FROM public.service_order_plan_register p WHERE p.request_id=i.request_id AND p.plan_state='awaiting_payment_verification')
   OR EXISTS(SELECT 1 FROM eternyx_private.service_payment_rehearsal_events x WHERE x.intent_id=i.id AND x.event_kind='capture') THEN
   RAISE EXCEPTION 'Rehearsal capture blocked or already recorded' USING ERRCODE='23514';
  END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM eternyx_private.service_payment_rehearsal_events x WHERE x.intent_id=i.id AND x.transaction_id=p_transaction_id AND x.event_kind='capture') THEN
   RAISE EXCEPTION 'Rehearsal refund requires matching capture' USING ERRCODE='23514';
  END IF;
 END IF;
 INSERT INTO eternyx_private.service_payment_rehearsal_events(event_id,intent_id,transaction_id,event_kind,amount_minor,currency)
 VALUES(p_event_id,p_intent_id,p_transaction_id,p_kind,p_amount_minor,p_currency);
 RETURN CASE p_kind WHEN 'capture' THEN 'synthetic_capture_matched' ELSE 'synthetic_refund_matched' END;
END $fn$;
REVOKE ALL ON FUNCTION eternyx_private.reconcile_service_payment_rehearsal(text,uuid,text,text,integer,text) FROM PUBLIC,anon,authenticated,service_role;
COMMENT ON TABLE public.service_payment_intents IS 'Immutable owner payment preparation priced from acknowledged quotation; not a checkout, receipt or settled order.';
COMMENT ON TABLE eternyx_private.service_payment_rehearsal_events IS 'Synthetic-only isolated reconciliation rehearsal; never a real financial ledger or fulfillment authorization.';
COMMENT ON VIEW public.service_payment_register IS 'Checkout disabled; payment verification false until separately approved provider integration.';
