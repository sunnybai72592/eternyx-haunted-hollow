-- Disposable fixture data only. Real PostgreSQL role enforcement; no provider.
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.plan_entitlements WHERE enabled) THEN
    RAISE EXCEPTION 'Activation must remain dormant';
  END IF;
  IF has_function_privilege('authenticated','public.consume_tool_credits(uuid,text,text)','EXECUTE')
    OR has_function_privilege('anon','public.consume_tool_credits(uuid,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.grant_tool_credits(uuid,integer,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.refund_tool_credits(uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'Credit RPC exposed';
  END IF;
END $$;
SET LOCAL ROLE service_role;
DO $$
BEGIN
  BEGIN
    PERFORM public.consume_tool_credits('11111111-1111-4111-8111-111111111111','ai.chat','dormant');
    RAISE EXCEPTION 'Dormant feature accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%Feature is not enabled%' THEN RAISE; END IF;
  END;
END $$;
INSERT INTO public.ai_documents(id,user_id,file_name,storage_path,file_type,status) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','synthetic.pdf','fixture-a','pdf','ready'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','synthetic.pdf','fixture-b','pdf','ready');
INSERT INTO public.document_chunks(document_id,content,chunk_index) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','fixture A',0),('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','fixture B',0);
INSERT INTO public.conversation_sessions(id,user_id,document_id,title) VALUES
('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
INSERT INTO public.chat_history(user_id,session_id,document_id,role,content) VALUES
('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','user','Synthetic question'),
('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','assistant','Synthetic response');
DO $$
BEGIN
  BEGIN
    INSERT INTO public.chat_history(user_id,session_id,role,content) VALUES
      ('22222222-2222-4222-8222-222222222222','33333333-3333-4333-8333-333333333333','assistant','forged');
    RAISE EXCEPTION 'Cross-owner history accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.conversation_sessions(user_id,document_id,title) VALUES
      ('22222222-2222-4222-8222-222222222222','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','forged');
    RAISE EXCEPTION 'Cross-owner document accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.chat_history)<>2 OR (SELECT count(*) FROM public.conversation_sessions)<>1
     OR (SELECT count(*) FROM public.ai_documents)<>1 OR (SELECT count(*) FROM public.document_chunks)<>1 THEN
    RAISE EXCEPTION 'Owner read isolation failed';
  END IF;
  BEGIN
    INSERT INTO public.chat_history(user_id,session_id,role,content) VALUES
      ('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333','assistant','forged');
    RAISE EXCEPTION 'Browser history forgery accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.chat_history)<>0 OR (SELECT count(*) FROM public.conversation_sessions)<>0
     OR (SELECT count(*) FROM public.ai_documents)<>1 OR (SELECT count(*) FROM public.document_chunks)<>1 THEN
    RAISE EXCEPTION 'Other-account isolation failed';
  END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
BEGIN
  BEGIN
    PERFORM 1 FROM public.chat_history;
    RAISE EXCEPTION 'Anonymous access accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
-- Synthetic paid-per-use credit policy, never applied outside rollback-only fixture.
SET LOCAL ROLE service_role;
INSERT INTO public.plan_entitlements(plan_id,feature_key,enabled,credits_per_use) VALUES ('free','ai.chat',true,1);
DO $$
DECLARE first_call jsonb; replay jsonb; refund jsonb;
BEGIN
  PERFORM public.grant_tool_credits('11111111-1111-4111-8111-111111111111',1,'fixture-grant','rehearsal');
  first_call:=public.consume_tool_credits('11111111-1111-4111-8111-111111111111','ai.chat','fixture-request');
  replay:=public.consume_tool_credits('11111111-1111-4111-8111-111111111111','ai.chat','fixture-request');
  IF first_call->>'already_processed' IS DISTINCT FROM 'false' OR first_call->>'balance' IS DISTINCT FROM '0'
     OR replay->>'already_processed' IS DISTINCT FROM 'true'
     OR replay->>'transaction_id' IS DISTINCT FROM first_call->>'transaction_id' THEN
     RAISE EXCEPTION 'Credit debit/replay incorrect';
  END IF;
  BEGIN
    PERFORM public.consume_tool_credits('11111111-1111-4111-8111-111111111111','ai.chat','second-request');
    RAISE EXCEPTION 'Insufficient balance accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%Insufficient credits%' THEN RAISE; END IF;
  END;
  refund:=public.refund_tool_credits('11111111-1111-4111-8111-111111111111',(first_call->>'transaction_id')::uuid);
  IF refund->>'balance' IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'Credit refund incorrect'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS real SQL rehearsal: RLS, ownership, dormant policy, credits, replay and refund' AS result;
