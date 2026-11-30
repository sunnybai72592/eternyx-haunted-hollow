-- Phase54 reviewed candidate, not automatically deployed.
-- Rehearsal only: no actual work, payment or delivery authorization.
-- No browser or service_role may admit a request to delivery rehearsal.
CREATE TABLE public.service_delivery_rehearsal_admissions (
 request_id uuid PRIMARY KEY REFERENCES public.service_order_plans(request_id) ON DELETE RESTRICT,
 admitted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.service_delivery_review_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES public.service_delivery_rehearsal_admissions(request_id) ON DELETE RESTRICT,
 milestone_id uuid NOT NULL REFERENCES public.service_order_milestones(id) ON DELETE RESTRICT,
 author_id uuid NOT NULL REFERENCES auth.users(id),
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 20),
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 8 AND 120),
 body text NOT NULL CHECK(octet_length(body) BETWEEN 20 AND 65536),
 content_sha256 text NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(milestone_id,revision),
 UNIQUE(milestone_id,id)
);
CREATE TABLE public.service_delivery_review_responses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL REFERENCES public.service_delivery_rehearsal_admissions(request_id) ON DELETE RESTRICT,
 milestone_id uuid NOT NULL,
 version_id uuid NOT NULL UNIQUE,
 owner_id uuid NOT NULL REFERENCES auth.users(id),
 decision text NOT NULL CHECK(decision IN ('request_revision','accept_rehearsal')),
 note text NOT NULL CHECK(char_length(btrim(note)) BETWEEN 10 AND 2000),
 responded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(milestone_id,version_id) REFERENCES public.service_delivery_review_versions(milestone_id,id) ON DELETE RESTRICT
);
ALTER TABLE public.service_delivery_rehearsal_admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_delivery_review_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_delivery_review_responses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_delivery_rehearsal_admissions,public.service_delivery_review_versions,public.service_delivery_review_responses FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.service_delivery_rehearsal_admissions,public.service_delivery_review_versions,public.service_delivery_review_responses TO authenticated;
GRANT INSERT(request_id,milestone_id,author_id,title,body) ON public.service_delivery_review_versions TO authenticated;
GRANT INSERT(request_id,milestone_id,version_id,owner_id,decision,note) ON public.service_delivery_review_responses TO authenticated;
CREATE POLICY service_delivery_admission_read ON public.service_delivery_rehearsal_admissions FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id AND (r.user_id=(SELECT auth.uid()) OR (SELECT public.is_admin()))));
CREATE POLICY service_delivery_version_read ON public.service_delivery_review_versions FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id AND (r.user_id=(SELECT auth.uid()) OR (SELECT public.is_admin()))));
CREATE POLICY service_delivery_version_admin_insert ON public.service_delivery_review_versions FOR INSERT TO authenticated
 WITH CHECK(author_id=(SELECT auth.uid()) AND (SELECT public.is_admin()) AND EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id));
CREATE POLICY service_delivery_response_read ON public.service_delivery_review_responses FOR SELECT TO authenticated
 USING(EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id AND (r.user_id=(SELECT auth.uid()) OR (SELECT public.is_admin()))));
CREATE POLICY service_delivery_response_owner_insert ON public.service_delivery_review_responses FOR INSERT TO authenticated
 WITH CHECK(owner_id=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.service_requests r WHERE r.id=request_id AND r.user_id=(SELECT auth.uid())));
CREATE FUNCTION eternyx_private.guard_service_delivery_review_version()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE last_version public.service_delivery_review_versions%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NEW.author_id IS DISTINCT FROM auth.uid() OR NOT public.is_admin() THEN
  RAISE EXCEPTION 'Delivery rehearsal publication requires verified administrator' USING ERRCODE='42501';
 END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Delivery rehearsal requires read committed isolation' USING ERRCODE='25000'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('services-commercial-quote:'||NEW.request_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.service_delivery_rehearsal_admissions a JOIN public.service_payment_register p ON p.request_id=a.request_id
  JOIN public.service_order_milestones m ON m.request_id=a.request_id
  WHERE a.request_id=NEW.request_id AND m.id=NEW.milestone_id AND p.payment_state='awaiting_provider_approval' AND NOT p.checkout_enabled AND NOT p.payment_verified) THEN
  RAISE EXCEPTION 'No open admitted delivery rehearsal for this milestone' USING ERRCODE='23514';
 END IF;
 SELECT * INTO last_version FROM public.service_delivery_review_versions WHERE milestone_id=NEW.milestone_id ORDER BY revision DESC LIMIT 1;
 IF FOUND AND NOT EXISTS(SELECT 1 FROM public.service_delivery_review_responses r WHERE r.version_id=last_version.id AND r.decision='request_revision') THEN
  RAISE EXCEPTION 'New version requires revision request; accepted version is frozen' USING ERRCODE='23514';
 END IF;
 NEW.revision:=coalesce(last_version.revision,0)+1;
 NEW.content_sha256:=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(NEW.body,'UTF8')),'hex');
 NEW.published_at:=clock_timestamp();
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION eternyx_private.guard_service_delivery_review_version() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER service_delivery_version_guard BEFORE INSERT ON public.service_delivery_review_versions FOR EACH ROW EXECUTE FUNCTION eternyx_private.guard_service_delivery_review_version();
CREATE FUNCTION eternyx_private.guard_service_delivery_review_response()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE latest uuid;
BEGIN
 IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid() OR NOT EXISTS(
  SELECT 1 FROM public.service_requests r WHERE r.id=NEW.request_id AND r.user_id=auth.uid()) THEN
  RAISE EXCEPTION 'Delivery rehearsal response requires request owner' USING ERRCODE='42501';
 END IF;
 IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'Delivery rehearsal requires read committed isolation' USING ERRCODE='25000'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('services-commercial-quote:'||NEW.request_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.service_delivery_rehearsal_admissions a JOIN public.service_payment_register p ON p.request_id=a.request_id
  JOIN public.service_order_milestones m ON m.request_id=a.request_id
  WHERE a.request_id=NEW.request_id AND m.id=NEW.milestone_id AND p.payment_state='awaiting_provider_approval' AND NOT p.checkout_enabled AND NOT p.payment_verified) THEN
  RAISE EXCEPTION 'No open admitted delivery rehearsal for this milestone' USING ERRCODE='23514';
 END IF;
 SELECT id INTO latest FROM public.service_delivery_review_versions WHERE request_id=NEW.request_id AND milestone_id=NEW.milestone_id ORDER BY revision DESC LIMIT 1;
 IF latest IS NULL OR latest IS DISTINCT FROM NEW.version_id THEN RAISE EXCEPTION 'Response must target latest milestone version' USING ERRCODE='23514'; END IF;
 NEW.responded_at:=clock_timestamp();
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION eternyx_private.guard_service_delivery_review_response() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER service_delivery_response_guard BEFORE INSERT ON public.service_delivery_review_responses FOR EACH ROW EXECUTE FUNCTION eternyx_private.guard_service_delivery_review_response();
CREATE VIEW public.service_delivery_review_register WITH(security_invoker=true) AS
SELECT a.request_id,m.id AS milestone_id,m.position,m.title AS milestone_title,
 v.id AS version_id,v.revision,v.content_sha256,v.published_at,r.decision,r.responded_at,
 CASE WHEN p.payment_state<>'awaiting_provider_approval' THEN 'closed'
 WHEN r.decision='accept_rehearsal' THEN 'rehearsal_accepted'
 WHEN r.decision='request_revision' THEN 'revision_requested'
 WHEN v.id IS NOT NULL THEN 'awaiting_review'
 ELSE 'awaiting_rehearsal_artifact' END AS review_state,
 false AS real_delivery_authorized,false AS completion_verified
FROM public.service_delivery_rehearsal_admissions a
JOIN public.service_order_milestones m ON m.request_id=a.request_id
JOIN public.service_payment_register p ON p.request_id=a.request_id
LEFT JOIN LATERAL (SELECT x.id,x.revision,x.content_sha256,x.published_at FROM public.service_delivery_review_versions x WHERE x.milestone_id=m.id ORDER BY x.revision DESC LIMIT 1) v ON true
LEFT JOIN public.service_delivery_review_responses r ON r.version_id=v.id;
REVOKE ALL ON public.service_delivery_review_register FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.service_delivery_review_register TO authenticated;
COMMENT ON TABLE public.service_delivery_rehearsal_admissions IS 'Operator-only synthetic admission; empty on deployment; no real fulfillment grant.';
COMMENT ON TABLE public.service_delivery_review_versions IS 'Immutable bounded text rehearsal artifacts with server-derived SHA256; not verified work or file storage.';
COMMENT ON VIEW public.service_delivery_review_register IS 'Participant-private rehearsal review state; actual delivery and completion always false.';
