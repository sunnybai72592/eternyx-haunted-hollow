DROP FUNCTION IF EXISTS public.disable_rls_vulnerability_scans();
DROP FUNCTION IF EXISTS public.update_user_stats(uuid, text, integer);
DROP FUNCTION IF EXISTS public.update_login_stats(uuid);
DROP FUNCTION IF EXISTS public.increment_project_count(uuid);
ALTER TABLE IF EXISTS public.vulnerability_scans ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='access_level') THEN
    EXECUTE 'REVOKE UPDATE (access_level) ON public.profiles FROM authenticated, anon';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE
  has_access boolean := (to_jsonb(NEW) ? 'access_level');
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.role := 'user';
    IF has_access AND current_user IN ('authenticated','anon') THEN
      NEW := jsonb_populate_record(NEW, jsonb_build_object('access_level', 'basic'));
    END IF;
  ELSE
    NEW.role := OLD.role;
    IF has_access AND current_user IN ('authenticated','anon') THEN
      NEW := jsonb_populate_record(NEW, jsonb_build_object('access_level', to_jsonb(OLD)->'access_level'));
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;