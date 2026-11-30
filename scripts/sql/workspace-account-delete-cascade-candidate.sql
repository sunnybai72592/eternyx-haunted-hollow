-- REVIEW CANDIDATE ONLY. Not in the automatic migration chain.
-- Apply only to an isolated disposable PG17 test; approved staging deployment requires a reviewed migration.
CREATE OR REPLACE FUNCTION public.workspace_record_activity()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $workspace_activity$
DECLARE
  v_action text;
  v_owner uuid;
  v_project uuid;
  v_entity uuid;
BEGIN
  v_action := CASE
    WHEN TG_TABLE_NAME = 'workspace_projects' THEN 'project_'
    WHEN TG_TABLE_NAME = 'workspace_tasks' THEN 'task_'
    ELSE 'item_'
  END || CASE WHEN TG_OP = 'INSERT' THEN 'created'
    WHEN TG_OP = 'UPDATE' THEN 'updated' ELSE 'deleted' END;
  v_owner := CASE WHEN TG_OP = 'DELETE' THEN OLD.owner_id ELSE NEW.owner_id END;
  v_entity := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  -- During auth.users ON DELETE CASCADE the parent identity is already absent.
  -- Do not reinsert a referencing audit row for an erased owner.
  -- Ordinary deletion by a still-existing owner continues to record activity.
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_owner) THEN
    RETURN NULL;
  END IF;
  IF TG_TABLE_NAME = 'workspace_projects' THEN
    v_project := v_entity;
  ELSIF TG_OP = 'DELETE' THEN
    v_project := OLD.project_id;
  ELSE
    v_project := NEW.project_id;
  END IF;
  INSERT INTO public.workspace_activity(owner_id, project_id, entity_id, event_type)
    VALUES (v_owner, v_project, v_entity, v_action);
  RETURN NULL;
END;
$workspace_activity$;
REVOKE ALL ON FUNCTION public.workspace_record_activity() FROM PUBLIC, anon, authenticated;

-- Service-only release marker: the endpoint fails closed until the repaired
-- function and its restricted readiness check are installed together.
CREATE OR REPLACE FUNCTION public.workspace_account_delete_readiness()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $ready$
 SELECT EXISTS (
  SELECT 1 FROM pg_catalog.pg_proc p
  WHERE p.oid = 'public.workspace_record_activity()'::pg_catalog.regprocedure
    AND p.prosecdef
    AND ('search_path=""'=ANY(p.proconfig) OR 'search_path='=ANY(p.proconfig))
    AND pg_catalog.strpos(p.prosrc,'NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_owner)')>0
    AND NOT pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
    AND NOT pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
 );
$ready$;
REVOKE ALL ON FUNCTION public.workspace_account_delete_readiness() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_account_delete_readiness() TO service_role;
