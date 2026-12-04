-- Only appended before rollback inside disposable CI.
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
INSERT INTO public.pentest_engagements(owner_id,engagement_name) VALUES('11111111-1111-4111-8111-111111111111','Disposable ACL rehearsal');
UPDATE public.pentest_engagements SET updated_at='2000-01-01' WHERE engagement_name='Disposable ACL rehearsal';
DO $check$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.pentest_engagements WHERE engagement_name='Disposable ACL rehearsal' AND updated_at>now()-interval '1 minute') THEN RAISE EXCEPTION 'Pentest timestamp trigger failed'; END IF;
END $check$;
SET LOCAL request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
DO $check$ BEGIN IF EXISTS(SELECT 1 FROM public.pentest_engagements WHERE engagement_name='Disposable ACL rehearsal') THEN RAISE EXCEPTION 'Pentest isolation failed'; END IF; END $check$;
RESET ROLE;
SET LOCAL ROLE service_role;
DO $check$
DECLARE r jsonb; rid uuid; first_hash text; last_hash text;
BEGIN
 r:=public.docker_release_submit_review('11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',repeat('a',40),repeat('b',64),repeat('c',64),repeat('d',64),repeat('s',20),'Disposable permission rehearsal');
 IF r->>'ok'<>'true' THEN RAISE EXCEPTION 'Docker submit failed'; END IF;
 rid:=(r->>'review_id')::uuid;
 r:=public.docker_release_decide_review('11111111-1111-4111-8111-111111111111',rid,'in_review','Disposable permission rehearsal');
 IF r->>'ok'<>'true' THEN RAISE EXCEPTION 'Docker transition failed'; END IF;
 SELECT entry_sha256 INTO first_hash FROM public.docker_release_review_events WHERE review_id=rid ORDER BY id LIMIT 1;
 SELECT previous_sha256 INTO last_hash FROM public.docker_release_review_events WHERE review_id=rid ORDER BY id DESC LIMIT 1;
 IF first_hash IS NULL OR first_hash IS DISTINCT FROM last_hash THEN RAISE EXCEPTION 'Docker hash chain failed'; END IF;
END $check$;
RESET ROLE;
DO $check$
DECLARE blocked boolean:=false;
BEGIN
 BEGIN UPDATE public.docker_release_review_events SET note='Attempted disposable mutation';
 EXCEPTION WHEN raise_exception THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Docker mutation trigger failed'; END IF;
END $check$;
