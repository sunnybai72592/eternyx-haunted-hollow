-- STAGING-ONLY operator package, NOT an automatic migration.
-- Independently verify project mhodwvypfbxafamkrgsk before executing.
-- Install while the global scheduler is off. No gate is armed by this file.
CREATE SCHEMA eternyx_automation_staging_private;
REVOKE ALL ON SCHEMA eternyx_automation_staging_private FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA eternyx_automation_staging_private TO service_role;
CREATE TABLE eternyx_automation_staging_private.one_shot (
 singleton smallint PRIMARY KEY CHECK(singleton=1),
 schedule_id uuid NOT NULL REFERENCES public.automation_schedules(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 workflow_id uuid NOT NULL,
 schedule_revision integer NOT NULL,
 workflow_revision integer NOT NULL,
 armed_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 CHECK(expires_at>armed_at AND expires_at<=armed_at+interval '5 minutes')
);
ALTER TABLE eternyx_automation_staging_private.one_shot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON eternyx_automation_staging_private.one_shot FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,UPDATE ON eternyx_automation_staging_private.one_shot TO service_role;
-- Prevent any normal scheduler enable until the acceptance fixture is removed.
CREATE FUNCTION eternyx_automation_staging_private.block_global_enable()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.enabled AND EXISTS(SELECT 1 FROM eternyx_automation_staging_private.one_shot) THEN
  RAISE EXCEPTION 'single schedule acceptance fence exists' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION eternyx_automation_staging_private.block_global_enable() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION eternyx_automation_staging_private.block_global_enable() TO service_role;
CREATE TRIGGER automation_staging_block_global_enable BEFORE INSERT OR UPDATE OF enabled
 ON public.automation_scheduler_config FOR EACH ROW
 EXECUTE FUNCTION eternyx_automation_staging_private.block_global_enable();
-- An ordinary completion, failure, deferral or owner pause releases the lease.
-- Force this exact consumed test fixture dormant in the same transaction.
CREATE FUNCTION eternyx_automation_staging_private.disarm_released_lease()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF OLD.lease_token IS NOT NULL AND NEW.lease_token IS NULL AND EXISTS(
  SELECT 1 FROM eternyx_automation_staging_private.one_shot
  WHERE schedule_id=OLD.id AND consumed_at IS NOT NULL
 ) THEN
  NEW.enabled:=false;
  IF NEW.last_status='retrying' AND NEW.attempt_count>0 THEN NEW.last_status:='failed'; END IF;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION eternyx_automation_staging_private.disarm_released_lease() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION eternyx_automation_staging_private.disarm_released_lease() TO service_role;
CREATE TRIGGER automation_staging_disarm_released_lease BEFORE UPDATE ON public.automation_schedules
 FOR EACH ROW EXECUTE FUNCTION eternyx_automation_staging_private.disarm_released_lease();
-- Operator-only arm: explicit fixture ID, fixed five-minute maximum, dedicated
-- test owner, exact unique workflow naming convention, no other active work.
CREATE FUNCTION eternyx_automation_staging_private.arm(p_schedule_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s public.automation_schedules%ROWTYPE; w public.automation_workflows%ROWTYPE; at_time timestamptz;
BEGIN
 PERFORM 1 FROM public.automation_scheduler_config WHERE singleton_id=1 AND NOT enabled FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM eternyx_automation_staging_private.one_shot) THEN
  RETURN jsonb_build_object('ok',false,'reason','not_dormant_or_already_armed'); END IF;
 SELECT * INTO s FROM public.automation_schedules WHERE id=p_schedule_id FOR UPDATE;
 IF NOT FOUND OR s.enabled OR s.lease_token IS NOT NULL OR s.attempt_count<>0 OR s.last_status<>'never'
 OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=s.user_id AND email='automation-test-a@example.com'
   AND email_confirmed_at IS NOT NULL AND NOT is_anonymous)
 OR EXISTS(SELECT 1 FROM public.automation_schedules WHERE id<>s.id AND (enabled OR lease_token IS NOT NULL))
 THEN RETURN jsonb_build_object('ok',false,'reason','fixture_not_eligible'); END IF;
 SELECT * INTO w FROM public.automation_workflows WHERE id=s.workflow_id AND user_id=s.user_id FOR UPDATE;
 IF NOT FOUND OR NOT w.active OR w.trigger_kind<>'manual'
 OR w.name !~ '^ETERNYX scheduler once [0-9a-f-]{36}$'
 OR EXISTS(SELECT 1 FROM public.automation_runs WHERE workflow_id=w.id)
 THEN RETURN jsonb_build_object('ok',false,'reason','workflow_not_eligible'); END IF;
 at_time:=clock_timestamp();
 INSERT INTO eternyx_automation_staging_private.one_shot
 VALUES(1,s.id,s.user_id,w.id,s.revision,w.revision,at_time,at_time+interval '5 minutes',NULL);
 RETURN jsonb_build_object('ok',true,'expires_at',at_time+interval '5 minutes','global_scheduler_enabled',false);
END;
$$;
REVOKE ALL ON FUNCTION eternyx_automation_staging_private.arm(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- The worker key authenticates this RPC via the staging-only Edge handler.
-- Only this explicit action can claim; ordinary tick remains unchanged.
CREATE FUNCTION public.automation_claim_staging_schedule_once()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE g eternyx_automation_staging_private.one_shot%ROWTYPE; s public.automation_schedules%ROWTYPE; at_time timestamptz;
BEGIN
 PERFORM 1 FROM public.automation_scheduler_config WHERE singleton_id=1 AND NOT enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
 SELECT * INTO g FROM eternyx_automation_staging_private.one_shot WHERE singleton=1 FOR UPDATE;
 IF NOT FOUND OR g.consumed_at IS NOT NULL OR g.expires_at<=clock_timestamp()
 THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
 SELECT * INTO s FROM public.automation_schedules WHERE id=g.schedule_id AND user_id=g.user_id
  AND workflow_id=g.workflow_id AND revision=g.schedule_revision FOR UPDATE;
 IF NOT FOUND OR s.enabled OR s.lease_token IS NOT NULL OR s.attempt_count<>0 OR s.last_status<>'never'
 OR EXISTS(SELECT 1 FROM public.automation_schedules WHERE id<>s.id AND (enabled OR lease_token IS NOT NULL))
 OR NOT EXISTS(SELECT 1 FROM public.automation_workflows WHERE id=g.workflow_id AND user_id=g.user_id
  AND revision=g.workflow_revision AND active AND trigger_kind='manual')
 THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
 at_time:=clock_timestamp();
 IF g.expires_at<=at_time THEN RETURN jsonb_build_object('ok',false,'reason','disabled'); END IF;
 UPDATE eternyx_automation_staging_private.one_shot SET consumed_at=at_time WHERE singleton=1;
 UPDATE public.automation_schedules SET enabled=true,lease_token=gen_random_uuid(),
 lease_expires_at=least(g.expires_at,at_time+interval '90 seconds'),attempt_count=1,
 last_status='processing',updated_at=at_time WHERE id=s.id RETURNING * INTO s;
 RETURN jsonb_build_object('ok',true,'schedule_id',s.id,'user_id',s.user_id,'workflow_id',s.workflow_id,
 'revision',s.revision,'workflow_revision',g.workflow_revision,'request_key',s.run_request_key,'ciphertext',s.input_ciphertext,'nonce',s.input_nonce,'lease_token',s.lease_token);
END;
$$;
REVOKE ALL ON FUNCTION public.automation_claim_staging_schedule_once() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.automation_claim_staging_schedule_once() TO service_role;
