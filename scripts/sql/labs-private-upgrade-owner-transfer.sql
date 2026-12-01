-- Managed PostgreSQL 17: execute after all six definitions and ACLs.
-- No SET ROLE during execution. Give only the current deploying administrator
-- temporary SET membership, never an application role; no inherited access.
DO $transfer$
DECLARE owner_name text; deployer text:=current_user; super_admin boolean;
 owners constant text[]:=ARRAY['eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_ingress_owner'];
BEGIN
 SELECT rolsuper INTO STRICT super_admin FROM pg_roles WHERE rolname=deployer;
 IF NOT super_admin THEN
  FOREACH owner_name IN ARRAY owners LOOP
   -- CREATEROLE supplies ADMIN-only membership in a freshly created role.
   -- Refuse any pre-existing effective access rather than widen it silently.
   IF pg_has_role(deployer,owner_name,'SET') OR pg_has_role(deployer,owner_name,'USAGE')
   THEN RAISE EXCEPTION 'Unexpected pre-transfer role access'; END IF;
   EXECUTE format('GRANT %I TO %I WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY %I',owner_name,deployer,deployer);
   IF NOT pg_has_role(deployer,owner_name,'SET') OR pg_has_role(deployer,owner_name,'USAGE')
   THEN RAISE EXCEPTION 'Temporary role transfer permission missing'; END IF;
  END LOOP;
 END IF;
END $transfer$;
GRANT CREATE ON SCHEMA eternyx_labs_assessment_private TO eternyx_labs_observe_owner,eternyx_labs_grade_owner,eternyx_labs_ingress_owner;
ALTER FUNCTION eternyx_labs_assessment_private.record_fenced(uuid,uuid,text,text,jsonb,text,text,text,uuid) OWNER TO eternyx_labs_observe_owner;
ALTER FUNCTION eternyx_labs_assessment_private.submit_grade(uuid,uuid,text,jsonb) OWNER TO eternyx_labs_grade_owner;
ALTER FUNCTION eternyx_labs_assessment_private.read_grade(uuid,uuid) OWNER TO eternyx_labs_grade_owner;
ALTER FUNCTION eternyx_labs_assessment_private.issue_challenge(uuid,uuid,text,text,uuid) OWNER TO eternyx_labs_observe_owner;
ALTER FUNCTION eternyx_labs_assessment_private.bind_runtime_access() OWNER TO eternyx_labs_ingress_owner;
ALTER FUNCTION eternyx_labs_assessment_private.check_runtime_grant(uuid,uuid,text,text,uuid,text) OWNER TO eternyx_labs_ingress_owner;
REVOKE CREATE ON SCHEMA eternyx_labs_assessment_private FROM eternyx_labs_observe_owner,eternyx_labs_grade_owner,eternyx_labs_ingress_owner;
DO $disarm$
DECLARE owner_name text; deployer text:=current_user; super_admin boolean;
BEGIN
 SELECT rolsuper INTO STRICT super_admin FROM pg_roles WHERE rolname=deployer;
 IF NOT super_admin THEN
  FOREACH owner_name IN ARRAY ARRAY['eternyx_labs_observe_owner','eternyx_labs_grade_owner','eternyx_labs_ingress_owner'] LOOP
   EXECUTE format('REVOKE %I FROM %I GRANTED BY %I',owner_name,deployer,deployer);
   IF pg_has_role(deployer,owner_name,'SET') OR pg_has_role(deployer,owner_name,'USAGE')
   THEN RAISE EXCEPTION 'Temporary role transfer permission remains'; END IF;
  END LOOP;
 END IF;
END $disarm$;
