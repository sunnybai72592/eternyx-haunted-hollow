-- Phase 8 reviewed SQL candidate, NOT auto-deployed. Metadata-only registry.
-- No secret, endpoint, provider account ID, connection status or billing field.
CREATE TABLE public.cloud_provider_connection_intents (
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK (provider IN ('aws','azure','gcp','cloudflare','oracle','kubernetes')),
 environment text NOT NULL CHECK (environment IN ('development','staging')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,provider,environment)
);
ALTER TABLE public.cloud_provider_connection_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cloud_provider_connection_intents FROM PUBLIC,anon,authenticated;
GRANT SELECT,DELETE ON public.cloud_provider_connection_intents TO authenticated;
GRANT INSERT(provider,environment) ON public.cloud_provider_connection_intents TO authenticated;
CREATE POLICY cloud_intent_owner_select ON public.cloud_provider_connection_intents
 FOR SELECT TO authenticated USING (
  (SELECT auth.uid())=owner_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true'
 );
CREATE POLICY cloud_intent_owner_insert ON public.cloud_provider_connection_intents
 FOR INSERT TO authenticated WITH CHECK (
  (SELECT auth.uid())=owner_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true'
 );
CREATE POLICY cloud_intent_owner_delete ON public.cloud_provider_connection_intents
 FOR DELETE TO authenticated USING (
  (SELECT auth.uid())=owner_id AND (SELECT auth.jwt()->>'is_anonymous') IS DISTINCT FROM 'true'
 );
-- Fixed dimensions bound each owner to 12 records, even under concurrency.
-- No UPDATE privilege or executable status exists.
