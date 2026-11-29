-- CI-only check after applying generated dormant package with historical rows.
DO $$
BEGIN
 IF (SELECT count(*) FROM auth.users)<>2
 OR (SELECT count(*) FROM public.ctf_range_sessions WHERE status='stopped')<>2
 OR (SELECT count(*) FROM public.ctf_range_sessions)<>2
 OR EXISTS (SELECT 1 FROM public.ctf_range_sessions s
   WHERE s.id NOT IN ('123e4567-e89b-42d3-a456-426614174001','123e4567-e89b-42d3-a456-426614174002'))
 THEN RAISE EXCEPTION 'Historical fixtures changed'; END IF;
END $$;
SET ROLE service_role;
DO $$
BEGIN
 IF public.ctf_http_read_assessment('11111111-1111-4111-8111-111111111111','123e4567-e89b-42d3-a456-426614174001')->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Dormant package fabricated results'; END IF;
 IF public.ctf_http_submit_assessment('11111111-1111-4111-8111-111111111111','123e4567-e89b-42d3-a456-426614174001',repeat('a',64),
 '{"authorization-denial":403,"unknown-resource":404,"method-restriction":405,"allowed-method":"GET","cache-policy":"no-store","content-sniffing":"nosniff"}')->>'ok' IS DISTINCT FROM 'false'
 THEN RAISE EXCEPTION 'Dormant package accepted submission'; END IF;
END $$;
RESET ROLE;
SELECT 'PASS: existing users and stopped sessions preserved, dormant assessment refuses writes and results' AS result;
