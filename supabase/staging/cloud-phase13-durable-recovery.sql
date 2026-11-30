-- Phase 13 candidate: dormant recovery metadata only. No external worker.
CREATE TABLE public.cloud_capacity_recovery (
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 slot smallint NOT NULL CHECK(slot BETWEEN 1 AND 4),
 plan_instance_id uuid NOT NULL,
 held_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at>held_at AND expires_at<=held_at+interval '60 minutes'),
 released_at timestamptz CHECK(released_at IS NULL OR (released_at>=held_at AND released_at<expires_at)),
 fence integer NOT NULL DEFAULT 0 CHECK(fence BETWEEN 0 AND 3),
 lease_until timestamptz,
 result text CHECK(result IN ('verified','needs_review')),
 PRIMARY KEY(owner_id,request_id),
 UNIQUE(owner_id,plan_instance_id),
 CHECK(lease_until IS NULL OR (fence>0 AND lease_until<=expires_at)),
 CHECK(result IS NULL OR (fence>0 AND lease_until IS NULL))
);
ALTER TABLE public.cloud_capacity_recovery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cloud_capacity_recovery FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.cloud_capacity_recovery TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.cloud_capacity_recovery TO service_role;
CREATE POLICY cloud_recovery_owner_read ON public.cloud_capacity_recovery FOR SELECT TO authenticated
 USING ((SELECT auth.uid())=owner_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
-- Preserve existing accepted hold identities during migration.
INSERT INTO public.cloud_capacity_recovery(owner_id,request_id,slot,plan_instance_id,held_at,expires_at,released_at)
 SELECT owner_id,request_id,slot,plan_instance_id,held_at,expires_at,released_at FROM public.cloud_capacity_holds;

CREATE OR REPLACE FUNCTION public.cloud_rehearse_capacity_hold(p_owner uuid,p_slot smallint,p_plan_instance_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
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
END $fn$;
REVOKE ALL ON FUNCTION public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid) TO service_role;


CREATE OR REPLACE FUNCTION public.cloud_release_capacity_hold(p_owner uuid,p_plan_instance_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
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
END $fn$;
REVOKE ALL ON FUNCTION public.cloud_release_capacity_hold(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cloud_release_capacity_hold(uuid,uuid,uuid) TO service_role;

-- Fences are scoped to owner, request and immutable plan instance.
-- A lease only authorizes synthetic evidence reconciliation, not execution.
CREATE FUNCTION public.cloud_claim_recovery_rehearsal(p_owner uuid,p_request uuid,p_instance uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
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
END $fn$;
REVOKE ALL ON FUNCTION public.cloud_claim_recovery_rehearsal(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cloud_claim_recovery_rehearsal(uuid,uuid,uuid) TO service_role;

CREATE FUNCTION public.cloud_finish_recovery_rehearsal(p_owner uuid,p_request uuid,p_instance uuid,p_fence integer,p_result text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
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
END $fn$;
REVOKE ALL ON FUNCTION public.cloud_finish_recovery_rehearsal(uuid,uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cloud_finish_recovery_rehearsal(uuid,uuid,uuid,integer,text) TO service_role;
