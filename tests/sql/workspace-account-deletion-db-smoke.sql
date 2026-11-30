-- Disposable PG17 only; no hosted Auth or Storage certification.
BEGIN;
RESET ROLE;
DO $probe$
DECLARE o uuid:=gen_random_uuid(); m uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
 s uuid; t uuid; proj uuid; ordinary uuid; reason text;
BEGIN
 INSERT INTO auth.users(id) VALUES(o),(m),(p);
 PERFORM set_config('request.jwt.claim.sub',p::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',p,'role','authenticated')::text,true);
 INSERT INTO public.workspace_projects(owner_id,name) VALUES(p,'Private deletion fixture') RETURNING id INTO proj;
 INSERT INTO public.workspace_tasks(owner_id,project_id,title) VALUES(p,proj,'Ordinary task') RETURNING id INTO ordinary;
 DELETE FROM public.workspace_tasks WHERE id=ordinary;
 IF NOT EXISTS(SELECT 1 FROM public.workspace_activity WHERE owner_id=p AND entity_id=ordinary AND event_type='task_deleted') THEN
  RAISE EXCEPTION 'ordinary deletion lost audit event';
 END IF;
 INSERT INTO public.workspace_tasks(owner_id,project_id,title) VALUES(p,proj,'Synthetic task');
 INSERT INTO public.workspace_items(owner_id,project_id,kind,title,note_text) VALUES(p,proj,'note','Synthetic note','Private content');
 DELETE FROM auth.users WHERE id=p;
 IF EXISTS(SELECT 1 FROM auth.users WHERE id=p) OR EXISTS(SELECT 1 FROM public.workspace_projects WHERE id=proj) OR
 EXISTS(SELECT 1 FROM public.workspace_tasks WHERE owner_id=p) OR EXISTS(SELECT 1 FROM public.workspace_items WHERE owner_id=p) OR
 EXISTS(SELECT 1 FROM public.workspace_activity WHERE owner_id=p) THEN RAISE EXCEPTION 'private account cascade failed'; END IF;
 INSERT INTO public.workspace_team_spaces(owner_id,name) VALUES(o,'Shared deletion fixture') RETURNING id INTO s;
 INSERT INTO public.workspace_team_members(space_id,user_id,role) VALUES(s,o,'owner'),(s,m,'editor');
 INSERT INTO public.workspace_team_tasks(space_id,created_by,assignee_id,title) VALUES(s,m,m,'Synthetic shared task') RETURNING id INTO t;
 BEGIN
  DELETE FROM auth.users WHERE id=m;
  RAISE EXCEPTION 'shared member deletion unexpectedly succeeded';
 EXCEPTION WHEN foreign_key_violation THEN
  GET STACKED DIAGNOSTICS reason=CONSTRAINT_NAME;
  IF reason NOT IN ('workspace_team_tasks_created_by_fkey','workspace_team_tasks_assignee_id_fkey') THEN RAISE; END IF;
 END;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=m) OR NOT EXISTS(SELECT 1 FROM public.workspace_team_tasks WHERE id=t AND created_by=m)
 THEN RAISE EXCEPTION 'shared fixture integrity lost'; END IF;
 IF has_function_privilege('anon','public.workspace_record_activity()','EXECUTE') OR
 has_function_privilege('authenticated','public.workspace_record_activity()','EXECUTE') THEN RAISE EXCEPTION 'trigger became callable'; END IF;
 IF NOT public.workspace_account_delete_readiness() OR
 has_function_privilege('anon','public.workspace_account_delete_readiness()','EXECUTE') OR
 has_function_privilege('authenticated','public.workspace_account_delete_readiness()','EXECUTE') OR
 NOT has_function_privilege('service_role','public.workspace_account_delete_readiness()','EXECUTE') THEN
  RAISE EXCEPTION 'unsafe deletion readiness gate';
 END IF;
 RAISE NOTICE 'Private cascade and ordinary audit verified; shared deletion remains intentionally blocked by FK';
END $probe$;
ROLLBACK;
