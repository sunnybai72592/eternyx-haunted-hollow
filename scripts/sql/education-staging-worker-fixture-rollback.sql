-- REVIEW ONLY. Explicit separate authorization required before running on staging.
-- Never run against production. No global worker, live Edge, scheduler or persistent changes.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';
-- Verify that the installed implementation matches the reviewed source body.
DO $verify$ BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure('public.education_worker_expire(integer)')) IS DISTINCT FROM $expiry_source$
DECLARE n integer;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 WITH due AS (
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE a.status='in_progress' AND a.start_time IS NOT NULL AND a.end_time IS NULL
 AND a.score IS NULL AND a.max_score IS NULL
 AND t.is_active IS TRUE AND t.is_published IS TRUE AND t.duration_minutes BETWEEN 1 AND 1440
 AND a.start_time+t.duration_minutes*interval '1 minute'<=statement_timestamp()
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 ORDER BY a.start_time+t.duration_minutes*interval '1 minute',a.id
 LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.user_attempts a SET status='auto_submitted',end_time=clock_timestamp()
 FROM due WHERE a.id=due.id AND a.status='in_progress';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $expiry_source$
 OR (SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure('public.education_worker_grade_batch(integer)')) IS DISTINCT FROM $batch_source$
DECLARE candidate record; state public.education_worker_grade_retry%ROWTYPE;
 receipt jsonb; failures integer; processed integer:=0; graded integer:=0;
 pending integer:=0; failed integer:=0; quarantined_count integer:=0;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 FOR candidate IN
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 LEFT JOIN public.education_worker_grade_retry retry ON retry.attempt_id=a.id
 WHERE coalesce(retry.quarantined,false)=false AND (retry.retry_after IS NULL OR retry.retry_after<=statement_timestamp())
 AND a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 AND a.score IS NULL AND a.max_score IS NULL AND t.is_active IS TRUE AND t.is_published IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=t.id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=t.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points))

 ORDER BY a.end_time,a.id LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 LOOP
  -- Read current retry state again after acquiring the parent lock.
  SELECT * INTO state FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
  IF FOUND AND (state.quarantined OR state.retry_after>clock_timestamp()) THEN CONTINUE; END IF;
  failures:=coalesce(state.failure_count,0);
  processed:=processed+1;
  BEGIN
   receipt:=public.education_finalize_cbt_grade(candidate.id);
   IF receipt->>'attempt_id' IS DISTINCT FROM candidate.id::text THEN RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
   IF receipt->>'status' IN ('finalized','already_finalized') AND (receipt->>'pending_manual_review')::integer=0
     AND (receipt->>'score')::integer BETWEEN 0 AND (receipt->>'max_score')::integer
     AND (receipt->>'max_score')::integer BETWEEN 0 AND 100000 THEN
    DELETE FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
    graded:=graded+1;
   ELSIF receipt->>'status'='pending_review' AND receipt->'score'='null'::jsonb AND receipt->'max_score'='null'::jsonb
     AND (receipt->>'pending_manual_review')::integer>0 THEN
    INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
    VALUES(candidate.id,failures,clock_timestamp()+interval '1 minute',false)
    ON CONFLICT(attempt_id) DO UPDATE SET retry_after=excluded.retry_after,updated_at=clock_timestamp();
    pending:=pending+1;
   ELSE RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
  EXCEPTION WHEN OTHERS THEN
   -- The per-attempt subtransaction undoes any partial grade before recording
   -- a retry. Five failures quarantine for separately approved reconciliation.
   failures:=least(failures+1,5);
   INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
   VALUES(candidate.id,failures,CASE WHEN failures=5 THEN NULL ELSE clock_timestamp()+interval '1 minute'*(1 << (failures-1)) END,failures=5)
   ON CONFLICT(attempt_id) DO UPDATE SET failure_count=excluded.failure_count,retry_after=excluded.retry_after,quarantined=excluded.quarantined,updated_at=clock_timestamp();
   failed:=failed+1;
   IF failures=5 THEN quarantined_count:=quarantined_count+1; END IF;
  END;
 END LOOP;
 RETURN jsonb_build_object('processed',processed,'graded',graded,'pending',pending,'failed',failed,'quarantined',quarantined_count);
END $batch_source$
 THEN RAISE EXCEPTION 'Deployed worker source does not match review'; END IF;
 IF to_regclass('cron.job') IS NOT NULL THEN RAISE EXCEPTION 'Unexpected cron catalog; review scheduler separately'; END IF;
END $verify$;
-- Store complete preexisting academic rows in a transaction-private snapshot.
-- These rows never leave PostgreSQL; only the final aggregate receipt is returned.
CREATE TEMP TABLE education_worker_fixture_baseline ON COMMIT DROP AS
 SELECT 'tests' AS relation,to_jsonb(t) AS row_value FROM public.tests t
 UNION ALL SELECT 'attempts',to_jsonb(a) FROM public.user_attempts a
 UNION ALL SELECT 'answers',to_jsonb(a) FROM public.user_answers a
 UNION ALL SELECT 'grades',to_jsonb(g) FROM public.education_final_grades g
 UNION ALL SELECT 'retry',to_jsonb(r) FROM public.education_worker_grade_retry r
 UNION ALL SELECT 'requeue',to_jsonb(r) FROM public.education_worker_requeue_receipts r
 UNION ALL SELECT 'questions',to_jsonb(q) FROM public.questions q
 UNION ALL SELECT 'options',to_jsonb(o) FROM public.options o
 UNION ALL SELECT 'enrollments',to_jsonb(e) FROM public.education_test_enrollments e
 UNION ALL SELECT 'publications',to_jsonb(p) FROM public.education_publication_requests p
 UNION ALL SELECT 'reviews',to_jsonb(r) FROM public.education_written_reviews r
 UNION ALL SELECT 'account_ids',jsonb_build_object('id',u.id) FROM auth.users u;
REVOKE ALL ON pg_temp.education_worker_fixture_baseline FROM PUBLIC,anon,authenticated,service_role;
DO $identities$ DECLARE instructor_id uuid; operator_id uuid; student_a uuid; student_b uuid; BEGIN
 -- Offline CI has an explicit synthetic baseline and no email column.
 IF to_regclass('public.education_ci_upgrade_baseline') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='auth.users'::regclass AND attname='email' AND NOT attisdropped) THEN
  instructor_id:='00000000-0000-4000-8000-000000000002';
  operator_id:='00000000-0000-4000-8000-000000000001';
  student_a:='00000000-0000-4000-8000-000000000030';
  student_b:='00000000-0000-4000-8000-000000000031';
 ELSE
  SELECT id INTO STRICT instructor_id FROM auth.users WHERE email='rls-education-instructor@example.com';
  SELECT id INTO STRICT operator_id FROM auth.users WHERE email='rls-education-operator@example.com';
  SELECT id INTO STRICT student_a FROM auth.users WHERE email='rls-education-a@example.com';
  SELECT id INTO STRICT student_b FROM auth.users WHERE email='rls-education-b@example.com';
 END IF;
 IF (SELECT count(DISTINCT x) FROM unnest(ARRAY[instructor_id,operator_id,student_a,student_b]) x)<>4
 OR (SELECT count(*) FROM auth.users WHERE id IN(instructor_id,operator_id,student_a,student_b))<>4
 OR NOT EXISTS(SELECT 1 FROM public.education_instructor_grants WHERE user_id=instructor_id)
 OR NOT EXISTS(SELECT 1 FROM public.admin_users WHERE user_id=operator_id)
 THEN RAISE EXCEPTION 'Dedicated fixture identities unavailable'; END IF;
 PERFORM set_config('eternyx.fixture_instructor',instructor_id::text,true);
 PERFORM set_config('eternyx.fixture_operator',operator_id::text,true);
 PERFORM set_config('eternyx.fixture_student_a',student_a::text,true);
 PERFORM set_config('eternyx.fixture_student_b',student_b::text,true);
END $identities$;
-- Create a fresh unpublished synthetic exam via the real role-bound RPCs.
SET LOCAL ROLE authenticated;
DO $author$ DECLARE exam uuid; BEGIN
 PERFORM set_config('request.jwt.claim.sub',current_setting('eternyx.fixture_instructor'),true);
 exam:=(public.education_instructor_create_draft($bank${"version":1,"title":"ETERNYX rollback-only worker fixture","description":"Synthetic acceptance; never committed","duration_minutes":60,"questions":[{"id":"objective","type":"multiple_choice","text":"Which answer is the synthetic correct option?","points":8,"options":[{"id":"yes","text":"Correct synthetic option","correct":true},{"id":"no","text":"Incorrect synthetic option","correct":false}]},{"id":"written","type":"short_answer","text":"Enter a synthetic written response.","points":2,"options":[]}]}$bank$::jsonb)->>'id')::uuid;
 IF exam IS NULL THEN RAISE EXCEPTION 'Synthetic draft unavailable'; END IF;
 PERFORM set_config('eternyx.worker_fixture_test',exam::text,true);
 IF public.education_request_publication(exam)->>'status' IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Publication request failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',current_setting('eternyx.fixture_operator'),true);
 IF public.education_admin_review_publication(exam,true)->>'status' IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Publication review failed'; END IF;
 IF public.education_admin_enroll_student(exam,current_setting('eternyx.fixture_student_a')::uuid)->>'status' IS DISTINCT FROM 'enrolled'
 OR public.education_admin_enroll_student(exam,current_setting('eternyx.fixture_student_b')::uuid)->>'status' IS DISTINCT FROM 'enrolled' THEN RAISE EXCEPTION 'Fixture enrollment failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',current_setting('eternyx.fixture_student_a'),true);
 PERFORM set_config('eternyx.worker_fixture_a',public.start_cbt_attempt(exam)->>'id',true);
 PERFORM set_config('request.jwt.claim.sub',current_setting('eternyx.fixture_student_b'),true);
 PERFORM set_config('eternyx.worker_fixture_b',public.start_cbt_attempt(exam)->>'id',true);
END $author$;
RESET ROLE;
DO $scope$ BEGIN
 IF current_setting('eternyx.worker_fixture_a')=current_setting('eternyx.worker_fixture_b')
 OR EXISTS(SELECT 1 FROM pg_temp.education_worker_fixture_baseline WHERE relation='tests' AND row_value->>'id'=current_setting('eternyx.worker_fixture_test'))
 OR EXISTS(SELECT 1 FROM pg_temp.education_worker_fixture_baseline WHERE relation='attempts' AND row_value->>'id' IN(current_setting('eternyx.worker_fixture_a'),current_setting('eternyx.worker_fixture_b')))
 OR (SELECT count(*) FROM public.user_attempts WHERE test_id=current_setting('eternyx.worker_fixture_test')::uuid AND id IN(current_setting('eternyx.worker_fixture_a')::uuid,current_setting('eternyx.worker_fixture_b')::uuid))<>2
 THEN RAISE EXCEPTION 'Fixture scope collision'; END IF;
END $scope$;
-- Temporary owner-only copies of exact installed worker logic. The sole
-- behavioral change is the explicit new-exam and two-new-attempt predicate.
CREATE FUNCTION pg_temp.education_fixture_expire(p_limit integer)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE n integer;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 WITH due AS (
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 WHERE a.test_id=current_setting('eternyx.worker_fixture_test')::uuid AND a.id IN (current_setting('eternyx.worker_fixture_a')::uuid,current_setting('eternyx.worker_fixture_b')::uuid)
 AND a.status='in_progress' AND a.start_time IS NOT NULL AND a.end_time IS NULL
 AND a.score IS NULL AND a.max_score IS NULL
 AND t.is_active IS TRUE AND t.is_published IS TRUE AND t.duration_minutes BETWEEN 1 AND 1440
 AND a.start_time+t.duration_minutes*interval '1 minute'<=statement_timestamp()
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 ORDER BY a.start_time+t.duration_minutes*interval '1 minute',a.id
 LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 )
 UPDATE public.user_attempts a SET status='auto_submitted',end_time=clock_timestamp()
 FROM due WHERE a.id=due.id AND a.status='in_progress';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $fn$;
CREATE FUNCTION pg_temp.education_fixture_grade_batch(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE candidate record; state public.education_worker_grade_retry%ROWTYPE;
 receipt jsonb; failures integer; processed integer:=0; graded integer:=0;
 pending integer:=0; failed integer:=0; quarantined_count integer:=0;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid worker batch' USING ERRCODE='22023'; END IF;
 FOR candidate IN
 SELECT a.id FROM public.user_attempts a JOIN public.tests t ON t.id=a.test_id
 JOIN public.education_publication_requests r ON r.test_id=t.id AND r.status='approved'
 JOIN public.education_test_enrollments e ON e.test_id=t.id AND e.user_id=a.user_id
 LEFT JOIN public.education_worker_grade_retry retry ON retry.attempt_id=a.id
 WHERE a.test_id=current_setting('eternyx.worker_fixture_test')::uuid AND a.id IN (current_setting('eternyx.worker_fixture_a')::uuid,current_setting('eternyx.worker_fixture_b')::uuid)
 AND coalesce(retry.quarantined,false)=false AND (retry.retry_after IS NULL OR retry.retry_after<=statement_timestamp())
 AND a.status IN ('submitted','auto_submitted') AND a.end_time IS NOT NULL
 AND a.score IS NULL AND a.max_score IS NULL AND t.is_active IS TRUE AND t.is_published IS TRUE
 AND NOT EXISTS(SELECT 1 FROM public.education_final_grades f WHERE f.attempt_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM public.user_answers b JOIN public.questions q ON q.id=b.question_id
 WHERE b.attempt_id=a.id AND q.test_id=t.id AND q.question_type='short_answer'
 AND char_length(btrim(coalesce(b.short_answer_text,'')))>0
 AND NOT EXISTS(SELECT 1 FROM public.education_written_reviews v
 JOIN public.education_instructor_grants g ON g.user_id=v.reviewer_user_id AND g.teacher_id=t.teacher_id
 JOIN public.teachers teacher ON teacher.id=g.teacher_id AND teacher.user_id=g.user_id
 WHERE v.answer_id=b.id AND v.points_awarded BETWEEN 0 AND q.points))

 ORDER BY a.end_time,a.id LIMIT p_limit FOR UPDATE OF a SKIP LOCKED
 LOOP
  -- Read current retry state again after acquiring the parent lock.
  SELECT * INTO state FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
  IF FOUND AND (state.quarantined OR state.retry_after>clock_timestamp()) THEN CONTINUE; END IF;
  failures:=coalesce(state.failure_count,0);
  processed:=processed+1;
  BEGIN
   receipt:=public.education_finalize_cbt_grade(candidate.id);
   IF receipt->>'attempt_id' IS DISTINCT FROM candidate.id::text THEN RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
   IF receipt->>'status' IN ('finalized','already_finalized') AND (receipt->>'pending_manual_review')::integer=0
     AND (receipt->>'score')::integer BETWEEN 0 AND (receipt->>'max_score')::integer
     AND (receipt->>'max_score')::integer BETWEEN 0 AND 100000 THEN
    DELETE FROM public.education_worker_grade_retry WHERE attempt_id=candidate.id;
    graded:=graded+1;
   ELSIF receipt->>'status'='pending_review' AND receipt->'score'='null'::jsonb AND receipt->'max_score'='null'::jsonb
     AND (receipt->>'pending_manual_review')::integer>0 THEN
    INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
    VALUES(candidate.id,failures,clock_timestamp()+interval '1 minute',false)
    ON CONFLICT(attempt_id) DO UPDATE SET retry_after=excluded.retry_after,updated_at=clock_timestamp();
    pending:=pending+1;
   ELSE RAISE EXCEPTION 'Invalid finalizer receipt'; END IF;
  EXCEPTION WHEN OTHERS THEN
   -- The per-attempt subtransaction undoes any partial grade before recording
   -- a retry. Five failures quarantine for separately approved reconciliation.
   failures:=least(failures+1,5);
   INSERT INTO public.education_worker_grade_retry(attempt_id,failure_count,retry_after,quarantined)
   VALUES(candidate.id,failures,CASE WHEN failures=5 THEN NULL ELSE clock_timestamp()+interval '1 minute'*(1 << (failures-1)) END,failures=5)
   ON CONFLICT(attempt_id) DO UPDATE SET failure_count=excluded.failure_count,retry_after=excluded.retry_after,quarantined=excluded.quarantined,updated_at=clock_timestamp();
   failed:=failed+1;
   IF failures=5 THEN quarantined_count:=quarantined_count+1; END IF;
  END;
 END LOOP;
 RETURN jsonb_build_object('processed',processed,'graded',graded,'pending',pending,'failed',failed,'quarantined',quarantined_count);
END $fn$;
REVOKE ALL ON FUNCTION pg_temp.education_fixture_expire(integer),pg_temp.education_fixture_grade_batch(integer) FROM PUBLIC,anon,authenticated,service_role;
-- Only the freshly created synthetic A is backdated. B remains fresh.
UPDATE public.user_attempts SET start_time=clock_timestamp()-interval '2 hours'
 WHERE id=current_setting('eternyx.worker_fixture_a')::uuid AND test_id=current_setting('eternyx.worker_fixture_test')::uuid;
DO $first$ DECLARE r jsonb; BEGIN
 IF pg_temp.education_fixture_expire(1)<>1 OR pg_temp.education_fixture_expire(1)<>0 THEN RAISE EXCEPTION 'Scoped expiry replay mismatch'; END IF;
 IF (SELECT status FROM public.user_attempts WHERE id=current_setting('eternyx.worker_fixture_b')::uuid) IS DISTINCT FROM 'in_progress' THEN RAISE EXCEPTION 'Fresh fixture changed'; END IF;
 r:=pg_temp.education_fixture_grade_batch(2);
 IF r IS DISTINCT FROM '{"processed":1,"graded":1,"pending":0,"failed":0,"quarantined":0}'::jsonb THEN RAISE EXCEPTION 'Scoped grade receipt mismatch'; END IF;
 IF (SELECT count(*) FROM public.education_final_grades WHERE attempt_id=current_setting('eternyx.worker_fixture_a')::uuid AND score=0 AND max_score=10)<>1 THEN RAISE EXCEPTION 'Expected blank exam grade missing'; END IF;
 IF pg_temp.education_fixture_grade_batch(2)->>'processed' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Duplicate grade processing'; END IF;
END $first$;
SET LOCAL ROLE authenticated;
DO $written$ DECLARE question_id uuid; BEGIN
 PERFORM set_config('request.jwt.claim.sub',current_setting('eternyx.fixture_student_b'),true);
 SELECT id INTO STRICT question_id FROM public.questions WHERE test_id=current_setting('eternyx.worker_fixture_test')::uuid AND question_type='short_answer';
 IF public.save_cbt_answer(current_setting('eternyx.worker_fixture_b')::uuid,question_id,NULL,'Synthetic response')->>'status' IS DISTINCT FROM 'saved' THEN RAISE EXCEPTION 'Written fixture save failed'; END IF;
 IF public.submit_cbt_attempt(current_setting('eternyx.worker_fixture_b')::uuid)->>'status' IS DISTINCT FROM 'submitted' THEN RAISE EXCEPTION 'Written fixture submit failed'; END IF;
END $written$;
RESET ROLE;
DO $pending$ BEGIN
 IF pg_temp.education_fixture_grade_batch(2)->>'processed' IS DISTINCT FROM '0'
 OR EXISTS(SELECT 1 FROM public.education_final_grades WHERE attempt_id=current_setting('eternyx.worker_fixture_b')::uuid)
 THEN RAISE EXCEPTION 'Pending review not excluded'; END IF;
END $pending$;
SET LOCAL ROLE authenticated;
DO $review$ DECLARE answer_id uuid; BEGIN
 PERFORM set_config('request.jwt.claim.sub',current_setting('eternyx.fixture_instructor'),true);
 SELECT (x->>'answer_id')::uuid INTO STRICT answer_id FROM jsonb_array_elements(public.education_instructor_written_review_queue()) x WHERE x->>'attempt_id'=current_setting('eternyx.worker_fixture_b');
 IF public.education_instructor_review_written_answer(answer_id,1)->>'status' IS DISTINCT FROM 'review_recorded' THEN RAISE EXCEPTION 'Fixture review failed'; END IF;
END $review$;
RESET ROLE;
DO $finish$ DECLARE v_receipt jsonb; BEGIN
 -- Execute the volatile worker in its own statement before reading the ledger.
 -- SQL boolean expression evaluation does not guarantee left-to-right order.
 v_receipt:=pg_temp.education_fixture_grade_batch(2);
 IF v_receipt IS DISTINCT FROM '{"processed":1,"graded":1,"pending":0,"failed":0,"quarantined":0}'::jsonb THEN
  RAISE EXCEPTION 'Reviewed fixture batch receipt mismatch: %',v_receipt;
 END IF;
 IF (SELECT count(*) FROM public.education_final_grades WHERE attempt_id=current_setting('eternyx.worker_fixture_b')::uuid AND score=1 AND max_score=10)<>1
 THEN RAISE EXCEPTION 'Reviewed fixture ledger grade mismatch'; END IF;
 IF pg_temp.education_fixture_grade_batch(2)->>'processed' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Final replay processed work'; END IF;
END $finish$;
-- No existing row may be modified or lost, even within this uncommitted test.
DO $preserve$ BEGIN
 IF EXISTS(SELECT relation,row_value FROM pg_temp.education_worker_fixture_baseline EXCEPT ALL (
 SELECT 'tests',to_jsonb(t) FROM public.tests t
 UNION ALL SELECT 'attempts',to_jsonb(a) FROM public.user_attempts a
 UNION ALL SELECT 'answers',to_jsonb(a) FROM public.user_answers a
 UNION ALL SELECT 'grades',to_jsonb(g) FROM public.education_final_grades g
 UNION ALL SELECT 'retry',to_jsonb(r) FROM public.education_worker_grade_retry r
 UNION ALL SELECT 'requeue',to_jsonb(r) FROM public.education_worker_requeue_receipts r
 UNION ALL SELECT 'questions',to_jsonb(q) FROM public.questions q
 UNION ALL SELECT 'options',to_jsonb(o) FROM public.options o
 UNION ALL SELECT 'enrollments',to_jsonb(e) FROM public.education_test_enrollments e
 UNION ALL SELECT 'publications',to_jsonb(p) FROM public.education_publication_requests p
 UNION ALL SELECT 'reviews',to_jsonb(r) FROM public.education_written_reviews r
 UNION ALL SELECT 'account_ids',jsonb_build_object('id',u.id) FROM auth.users u))
 THEN RAISE EXCEPTION 'Preexisting record changed'; END IF;
END $preserve$;
SELECT jsonb_build_object('schema',1,'source_match',true,'scoped_expiry',true,'fresh_preserved',true,'pending_excluded',true,'reviewed_recovered',true,'grades_verified',2,'existing_records_preserved',true,'global_worker_invoked',false,'rollback_required',true) AS receipt;
ROLLBACK;
