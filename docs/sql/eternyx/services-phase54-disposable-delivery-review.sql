-- Disposable PG17 only; genuine SQL roles and rollback, no provider calls.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
UPDATE public.service_requests SET status='proposal_sent' WHERE id='33333333-3333-4333-8333-333333333333';
SELECT id AS scope FROM public.service_scope_reviews WHERE request_id='33333333-3333-4333-8333-333333333333' LIMIT 1 \gset
INSERT INTO public.service_quotations(request_id,scope_review_id,author_id,amount_minor,terms,valid_until)
VALUES('33333333-3333-4333-8333-333333333333',:'scope',auth.uid(),25000,'Synthetic quotation for payment preparation; no actual charge is authorized.',clock_timestamp()+interval '1 day') RETURNING id AS quote \gset
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
INSERT INTO public.service_quote_acceptances(request_id,quotation_id,owner_id,acknowledged)
VALUES('33333333-3333-4333-8333-333333333333',:'quote',auth.uid(),true) RETURNING id AS accepted \gset
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
INSERT INTO public.service_order_plans(request_id,acceptance_id,prepared_by,plan_summary)
VALUES('33333333-3333-4333-8333-333333333333',:'accepted',auth.uid(),'Synthetic order preparation; no payment or work authorization.');
INSERT INTO public.service_order_milestones(request_id,author_id,title,acceptance_criteria)
VALUES('33333333-3333-4333-8333-333333333333',auth.uid(),'Synthetic plan','Synthetic criteria for payment preparation only.');
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $t$ BEGIN
 BEGIN
  PERFORM public.prepare_service_payment('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase53 unacknowledged plan prepared';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
INSERT INTO public.service_order_plan_acknowledgements(request_id,owner_id,milestone_count,acknowledged)
VALUES('33333333-3333-4333-8333-333333333333',auth.uid(),1,true);
SELECT public.prepare_service_payment('33333333-3333-4333-8333-333333333333') AS intent \gset
SELECT id AS milestone FROM public.service_order_milestones WHERE request_id='33333333-3333-4333-8333-333333333333' LIMIT 1 \gset
SELECT set_config('eternyx.phase54.milestone',:'milestone',true) \gset
DO $t$ BEGIN
 BEGIN
  INSERT INTO public.service_delivery_rehearsal_admissions(request_id) VALUES('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase54 customer admitted own rehearsal';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
DO $t$ BEGIN
 BEGIN
  INSERT INTO public.service_delivery_rehearsal_admissions(request_id) VALUES('33333333-3333-4333-8333-333333333333');
  RAISE EXCEPTION 'Phase54 administrator admitted rehearsal';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.service_delivery_review_versions(request_id,milestone_id,author_id,title,body)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,auth.uid(),'Synthetic version','Synthetic rehearsal artifact without admission.');
  RAISE EXCEPTION 'Phase54 unadmitted artifact published';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
RESET ROLE;
-- Explicit disposable operator admission, never seeded by the candidate.
INSERT INTO public.service_delivery_rehearsal_admissions(request_id) VALUES('33333333-3333-4333-8333-333333333333');
SET LOCAL ROLE authenticated;
INSERT INTO public.service_delivery_review_versions(request_id,milestone_id,author_id,title,body)
VALUES('33333333-3333-4333-8333-333333333333',:'milestone',auth.uid(),'Synthetic version one','Synthetic rehearsal artifact for review, not paid work.') RETURNING id AS v1 \gset
SELECT set_config('eternyx.phase54.v1',:'v1',true) \gset
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.service_delivery_review_register WHERE version_id=current_setting('eternyx.phase54.v1')::uuid AND revision=1 AND review_state='awaiting_review' AND NOT real_delivery_authorized AND NOT completion_verified) THEN RAISE EXCEPTION 'Phase54 first review missing'; END IF;
 BEGIN
  INSERT INTO public.service_delivery_review_versions(request_id,milestone_id,author_id,title,body)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,auth.uid(),'Synthetic extra version','Synthetic unrequested revision must be denied.');
  RAISE EXCEPTION 'Phase54 unrequested revision published';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.service_delivery_review_responses(request_id,milestone_id,version_id,owner_id,decision,note)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,current_setting('eternyx.phase54.v1')::uuid,auth.uid(),'accept_rehearsal','Synthetic forged customer response.');
  RAISE EXCEPTION 'Phase54 admin impersonated owner';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $t$ BEGIN
 IF EXISTS(SELECT 1 FROM public.service_delivery_review_register) OR EXISTS(SELECT 1 FROM public.service_delivery_review_versions) THEN RAISE EXCEPTION 'Phase54 cross-account artifact leak'; END IF;
 BEGIN
  INSERT INTO public.service_delivery_review_responses(request_id,milestone_id,version_id,owner_id,decision,note)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,current_setting('eternyx.phase54.v1')::uuid,auth.uid(),'accept_rehearsal','Synthetic cross-account response.');
  RAISE EXCEPTION 'Phase54 cross-account response allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.service_delivery_review_versions WHERE id=current_setting('eternyx.phase54.v1')::uuid AND content_sha256=encode(sha256(convert_to(body,'UTF8')),'hex')) THEN RAISE EXCEPTION 'Phase54 digest missing'; END IF;
 BEGIN
  INSERT INTO public.service_delivery_review_versions(request_id,milestone_id,author_id,title,body)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,auth.uid(),'Synthetic forged version','Synthetic customer cannot publish administrator artifacts.');
  RAISE EXCEPTION 'Phase54 customer published artifact';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
INSERT INTO public.service_delivery_review_responses(request_id,milestone_id,version_id,owner_id,decision,note)
VALUES('33333333-3333-4333-8333-333333333333',:'milestone',:'v1',auth.uid(),'request_revision','Synthetic requested revision for test only.');
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
INSERT INTO public.service_delivery_review_versions(request_id,milestone_id,author_id,title,body)
VALUES('33333333-3333-4333-8333-333333333333',:'milestone',auth.uid(),'Synthetic version two','Synthetic revised rehearsal artifact for owner review.') RETURNING id AS v2 \gset
SELECT set_config('eternyx.phase54.v2',:'v2',true) \gset
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $t$ BEGIN
 BEGIN
  INSERT INTO public.service_delivery_review_responses(request_id,milestone_id,version_id,owner_id,decision,note)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,current_setting('eternyx.phase54.v1')::uuid,auth.uid(),'accept_rehearsal','Synthetic stale acceptance attempt.');
  RAISE EXCEPTION 'Phase54 stale acceptance allowed';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
INSERT INTO public.service_delivery_review_responses(request_id,milestone_id,version_id,owner_id,decision,note)
VALUES('33333333-3333-4333-8333-333333333333',:'milestone',:'v2',auth.uid(),'accept_rehearsal','Synthetic rehearsal accepted without paid delivery.');
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.service_delivery_review_register WHERE version_id=current_setting('eternyx.phase54.v2')::uuid AND revision=2 AND review_state='rehearsal_accepted' AND NOT real_delivery_authorized AND NOT completion_verified) THEN RAISE EXCEPTION 'Phase54 accepted rehearsal evidence missing'; END IF;
 BEGIN
  INSERT INTO public.service_delivery_review_responses(request_id,milestone_id,version_id,owner_id,decision,note)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,current_setting('eternyx.phase54.v2')::uuid,auth.uid(),'request_revision','Synthetic duplicate response attempt.');
  RAISE EXCEPTION 'Phase54 duplicate response allowed';
 EXCEPTION WHEN unique_violation THEN NULL; END;
END $t$;
SELECT set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',true);
DO $t$ BEGIN
 BEGIN
  INSERT INTO public.service_delivery_review_versions(request_id,milestone_id,author_id,title,body)
  VALUES('33333333-3333-4333-8333-333333333333',current_setting('eternyx.phase54.milestone')::uuid,auth.uid(),'Synthetic extra version','Synthetic accepted artifact cannot be superseded.');
  RAISE EXCEPTION 'Phase54 accepted artifact superseded';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
  UPDATE public.service_delivery_review_versions SET body='Synthetic unauthorized mutation of artifact.' WHERE id=current_setting('eternyx.phase54.v2')::uuid;
  RAISE EXCEPTION 'Phase54 immutable artifact mutated';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  DELETE FROM public.service_delivery_review_responses WHERE version_id=current_setting('eternyx.phase54.v2')::uuid;
  RAISE EXCEPTION 'Phase54 acceptance erased';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE public.service_requests SET status='completed' WHERE id='33333333-3333-4333-8333-333333333333';
  RAISE EXCEPTION 'Phase54 rehearsal bypassed completion gate';
 EXCEPTION WHEN check_violation THEN NULL; END;
END $t$;
UPDATE public.service_requests SET status='declined' WHERE id='33333333-3333-4333-8333-333333333333';
DO $t$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.service_delivery_review_register WHERE version_id=current_setting('eternyx.phase54.v2')::uuid AND review_state='closed' AND NOT completion_verified) THEN RAISE EXCEPTION 'Phase54 closure missing'; END IF;
END $t$;
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
DO $t$ BEGIN
 BEGIN
  PERFORM 1 FROM public.service_delivery_review_register;
  RAISE EXCEPTION 'Phase54 anonymous artifact access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
SET LOCAL ROLE services_staging_auditor;
DO $t$ BEGIN
 BEGIN
  PERFORM 1 FROM public.service_delivery_review_versions;
  RAISE EXCEPTION 'Phase54 auditor artifact access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS Phase54 admitted delivery rehearsal, content integrity, revision and owner acceptance, privacy and retained completion lock';
