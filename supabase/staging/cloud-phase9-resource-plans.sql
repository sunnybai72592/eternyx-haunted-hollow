-- Reviewed staging SQL candidate. Requires Phase 8 provider intents.
-- Plans are NOT reservations, jobs, compute, entitlement or billing records.
-- Finite slots plus per-row CHECKs enforce aggregate upper bounds under concurrency.
CREATE TABLE public.cloud_resource_plans (
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 4),
 provider text NOT NULL,
 environment text NOT NULL,
 workload text NOT NULL CHECK (workload IN ('container','namespace')),
 cpu_cores smallint NOT NULL CHECK (cpu_cores BETWEEN 1 AND 2),
 memory_mib integer NOT NULL CHECK (memory_mib BETWEEN 256 AND 2048 AND memory_mib % 256 = 0),
 storage_gib smallint NOT NULL CHECK (storage_gib BETWEEN 1 AND 10),
 duration_minutes smallint NOT NULL CHECK (duration_minutes BETWEEN 15 AND 60 AND duration_minutes % 15 = 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,slot),
 FOREIGN KEY(owner_id,provider,environment)
  REFERENCES public.cloud_provider_connection_intents(owner_id,provider,environment) ON DELETE CASCADE,
 CHECK (workload <> 'namespace' OR provider = 'kubernetes'),
 CHECK (provider NOT IN ('cloudflare','kubernetes') OR
   (provider = 'kubernetes' AND workload = 'namespace'))
);
ALTER TABLE public.cloud_resource_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cloud_resource_plans FROM PUBLIC,anon,authenticated;
GRANT SELECT,DELETE ON public.cloud_resource_plans TO authenticated;
GRANT INSERT(slot,provider,environment,workload,cpu_cores,memory_mib,storage_gib,duration_minutes)
 ON public.cloud_resource_plans TO authenticated;
CREATE POLICY cloud_plan_owner_select ON public.cloud_resource_plans
 FOR SELECT TO authenticated USING ((SELECT auth.uid())=owner_id AND
 (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY cloud_plan_owner_insert ON public.cloud_resource_plans
 FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid())=owner_id AND
 (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
CREATE POLICY cloud_plan_owner_delete ON public.cloud_resource_plans
 FOR DELETE TO authenticated USING ((SELECT auth.uid())=owner_id AND
 (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true');
-- A deleted provider intent removes only its dependent planning metadata.
-- No UPDATE, status transition, provider credential, executable command, job
-- queue, reservation, worker, cloud API call or infrastructure activation.
