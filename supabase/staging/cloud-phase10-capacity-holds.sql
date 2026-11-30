-- Reviewed candidate only. No provider capacity, execution, billing or worker.
-- One irreversible hold lifecycle per immutable plan instance; deletion cascades
-- planning metadata only. Every new plan instance has a generated UUID.
ALTER TABLE public.cloud_resource_plans ADD COLUMN plan_instance_id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.cloud_resource_plans ADD CONSTRAINT cloud_plan_instance_unique UNIQUE(owner_id,slot,plan_instance_id);
CREATE TABLE public.cloud_capacity_holds (
 owner_id uuid NOT NULL,
 slot smallint NOT NULL,
 plan_instance_id uuid NOT NULL,
 request_id uuid NOT NULL,
 held_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 released_at timestamptz,
 PRIMARY KEY(owner_id,slot),
 UNIQUE(owner_id,request_id),
 FOREIGN KEY(owner_id,slot,plan_instance_id) REFERENCES public.cloud_resource_plans(owner_id,slot,plan_instance_id) ON DELETE CASCADE,
 CHECK(expires_at>held_at AND expires_at<=held_at+interval '60 minutes'),
 CHECK(released_at IS NULL OR (released_at>=held_at AND released_at<expires_at))
);
ALTER TABLE public.cloud_capacity_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cloud_capacity_holds FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.cloud_capacity_holds TO authenticated;
GRANT SELECT,INSERT,UPDATE ON public.cloud_capacity_holds TO service_role;
GRANT SELECT ON public.cloud_resource_plans TO service_role;
CREATE POLICY cloud_hold_owner_read ON public.cloud_capacity_holds
 FOR SELECT TO authenticated USING ((SELECT auth.uid())=owner_id AND
 (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');

-- Only a future trusted service may call this rehearsal RPC after authenticating
-- its owner. No HTTP adapter or activation switch is introduced.
CREATE FUNCTION public.cloud_rehearse_capacity_hold(p_owner uuid,p_slot smallint,p_plan_instance_id timestamptz,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE p public.cloud_resource_plans%ROWTYPE; h public.cloud_capacity_holds%ROWTYPE;
 t timestamptz; n integer; cpu integer; mem integer; disk integer;
BEGIN
 IF p_owner IS NULL OR p_slot IS NULL OR p_slot NOT BETWEEN 1 AND 4 OR p_plan_instance_id IS NULL OR p_request_id IS NULL THEN
  RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261130,pg_catalog.hashtext(p_owner::text));
 IF pg_catalog.current_setting('transaction_isolation')<>'read committed' THEN RETURN jsonb_build_object('ok',false,'reason','unsupported_isolation'); END IF;
 t:=pg_catalog.clock_timestamp();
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
 INSERT INTO public.cloud_capacity_holds(owner_id,slot,plan_instance_id,request_id,held_at,expires_at)
 VALUES(p_owner,p_slot,p_plan_instance_id,p_request_id,t,t+pg_catalog.make_interval(mins=>p.duration_minutes));
 RETURN jsonb_build_object('ok',true,'reused',false,'request_id',p_request_id,'state','held','expires_at',t+pg_catalog.make_interval(mins=>p.duration_minutes),'execution_authorized',false,'actual_capacity_reserved',false);
EXCEPTION WHEN foreign_key_violation THEN
 RETURN jsonb_build_object('ok',false,'reason','not_found');
END $fn$;
REVOKE ALL ON FUNCTION public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cloud_rehearse_capacity_hold(uuid,smallint,uuid,uuid) TO service_role;

CREATE FUNCTION public.cloud_release_capacity_hold(p_owner uuid,p_plan_instance_id uuid,p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE h public.cloud_capacity_holds%ROWTYPE; t timestamptz;
BEGIN
 IF p_owner IS NULL OR p_plan_instance_id IS NULL OR p_request_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','invalid_request'); END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(20261130,pg_catalog.hashtext(p_owner::text));
 SELECT * INTO h FROM public.cloud_capacity_holds WHERE owner_id=p_owner AND plan_instance_id=p_plan_instance_id AND request_id=p_request_id FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
 t:=pg_catalog.clock_timestamp();
 IF h.released_at IS NOT NULL THEN RETURN jsonb_build_object('ok',true,'reused',true,'state','released','actual_capacity_reserved',false,'execution_authorized',false); END IF;
 IF h.expires_at<=t THEN RETURN jsonb_build_object('ok',true,'reused',true,'state','expired','actual_capacity_reserved',false,'execution_authorized',false); END IF;
 UPDATE public.cloud_capacity_holds SET released_at=t WHERE owner_id=p_owner AND request_id=p_request_id;
 RETURN jsonb_build_object('ok',true,'reused',false,'state','released','actual_capacity_reserved',false,'execution_authorized',false);
END $fn$;
REVOKE ALL ON FUNCTION public.cloud_release_capacity_hold(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cloud_release_capacity_hold(uuid,uuid,uuid) TO service_role;
