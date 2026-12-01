"""Two independent sessions in the network-disabled disposable CI database."""
import json
import select
import subprocess

CONTAINER = "education-prod-composed-ci"
BASE = ["docker", "exec", "-i", CONTAINER, "psql", "-X", "-qAt", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"]
BAD = "70000000-0000-4000-8000-000000000034"
GOOD = "70000000-0000-4000-8000-000000000035"
def sql(command):
    return subprocess.run(BASE, input=command, text=True, capture_output=True, timeout=20, check=True).stdout.strip()
assert subprocess.check_output(["docker","inspect","--format","{{.HostConfig.NetworkMode}}",CONTAINER],text=True).strip()=="none"
holder = subprocess.Popen(BASE, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
try:
    holder.stdin.write("BEGIN; SET LOCAL idle_in_transaction_session_timeout='30s'; DO $$ BEGIN PERFORM 1 FROM public.user_attempts WHERE id='"+BAD+"'::uuid FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Missing synthetic fixture'; END IF; END $$;\n\\echo LOCK_HELD\n")
    holder.stdin.flush()
    ready,_,_=select.select([holder.stdout],[],[],10)
    assert ready and holder.stdout.readline().strip()=="LOCK_HELD", "row lock not acquired"
    receipt=json.loads(sql("SET ROLE service_role; SELECT public.education_worker_grade_batch(1);"))
    assert receipt=={"processed":1,"graded":1,"pending":0,"failed":0,"quarantined":0},receipt
    assert sql("SELECT count(*) FROM public.education_final_grades WHERE attempt_id='"+GOOD+"'::uuid;")=="1"
    assert sql("SELECT count(*) FROM public.education_worker_grade_retry WHERE attempt_id='"+BAD+"'::uuid;")=="0"
    print("PASS: second session skipped held attempt and finalized independent candidate")
finally:
    if holder.poll() is None:
        try:
            holder.stdin.write("ROLLBACK;\n\\q\n")
            holder.stdin.flush()
            holder.wait(timeout=5)
        except (BrokenPipeError,subprocess.TimeoutExpired):
            holder.kill()
            holder.wait()
