#!/usr/bin/env python3
"""Actual concurrent PostgreSQL acceptance, only in disposable named CI container."""
import concurrent.futures
import json
import re
import subprocess
import sys
import time

NAME=sys.argv[1] if len(sys.argv)==2 else ""
if not re.fullmatch(r"eternyx-spend-race-[0-9]+-[0-9]+",NAME):
    raise SystemExit("expected disposable CI container")
A="11111111-1111-4111-8111-111111111111"
B="22222222-2222-4222-8222-222222222222"
S1="123e4567-e89b-42d3-a456-426614174001"
S2="123e4567-e89b-42d3-a456-426614174002"
FENCE="123e4567-e89b-42d3-a456-426614174099"
OWNER="operator-hosted-ci"

def require(ok,msg):
    if not ok:
        raise RuntimeError(msg)

def cmd(app="labs-observer"):
    return ["docker","exec","-i","-e","PGAPPNAME="+app,NAME,"psql","-X","-qAt",
            "-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"]

def sql(query,app="labs-observer"):
    return subprocess.run(cmd(app),input=query+"\n",text=True,capture_output=True,
                          check=True,timeout=30).stdout.strip()

def rpc(expr,app="labs-client"):
    return json.loads(sql("SET ROLE service_role; SELECT "+expr+";",app))

def fixture(cap=2,budget=30000,count=2,claimed=True):
    sql(f"""
    TRUNCATE public.ctf_hosted_spend_reservations,public.ctf_range_sessions;
    UPDATE public.ctf_range_provider SET enabled=true,ingress_approved=true,
      max_active_sessions={cap},max_starts_per_24h=2,max_reserved_minutes_per_24h=30,
      last_heartbeat_at=clock_timestamp();
    UPDATE public.ctf_range_worker_lease SET owner_id='{OWNER}',fence_id='{FENCE}',
      expires_at=clock_timestamp()+interval '120 seconds';
    UPDATE public.ctf_hosted_spend_policy SET enabled=true,max_single_session_micro_usd=20000,
      max_24h_micro_usd={budget},max_reservations_per_24h={count};
    """)
    if claimed:
        sql(f"""INSERT INTO public.ctf_range_sessions(id,user_id,status,claimed_at,worker_fence_id)
            VALUES ('{S1}','{A}','provisioning',now(),'{FENCE}'),
                   ('{S2}','{B}','provisioning',now(),'{FENCE}');""")

def quote(session,nonce,seconds=60):
    return (f"public.ctf_hosted_reserve_quote('{OWNER}','{FENCE}','{session}',"
        f"repeat('{nonce}',32),repeat('c',64),17063,clock_timestamp()+interval '{seconds} seconds')")

def wait_for(query):
    deadline=time.monotonic()+8
    while time.monotonic()<deadline:
        if sql(query)=="t":
            return
        time.sleep(.05)
    raise RuntimeError("expected live PostgreSQL lock state not observed")

def held_jobs(expressions,expire=False,lock="advisory"):
    # Keep a separate real transaction open until contenders are observed blocked.
    holder=subprocess.Popen(cmd("labs-holder"),stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,
                            stderr=subprocess.PIPE,text=True)
    futures=[]
    try:
        stmt=("SELECT pg_advisory_xact_lock(20261122,340);" if lock=="advisory" else
              "SELECT singleton_id FROM public.ctf_hosted_spend_policy FOR UPDATE;")
        holder.stdin.write("BEGIN; "+stmt+"\n")
        holder.stdin.flush()
        wait_for("SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='labs-holder' AND state='idle in transaction');")
        with concurrent.futures.ThreadPoolExecutor(max_workers=len(expressions)) as pool:
            try:
                for i,expr in enumerate(expressions):
                    futures.append(pool.submit(rpc,expr,"labs-contender-"+str(i)))
                wait_for("SELECT count(*)="+str(len(expressions))+" FROM pg_stat_activity WHERE application_name LIKE 'labs-contender-%' AND wait_event_type='Lock';")
                if expire:
                    time.sleep(4)
            finally:
                holder.stdin.write("COMMIT;\n\\q\n")
                holder.stdin.flush()
                holder.stdin.close()
                require(holder.wait(timeout=10)==0,"lock holder failed")
            return [f.result(timeout=15) for f in futures]
    finally:
        if holder.poll() is None:
            holder.kill()
            holder.wait(timeout=5)

def exactly_one(results,reason):
    require(sum(x.get("ok") is True for x in results)==1,"expected exactly one admission")
    require(sum(x.get("ok") is False and x.get("reason")==reason for x in results)==1,
            "unexpected contention result: "+str(results))

def ledger(n,amount):
    require(sql("SELECT count(*)||':'||coalesce(sum(reserved_micro_usd),0) FROM public.ctf_hosted_spend_reservations;")==f"{n}:{amount}",
            "unexpected reserved amount")

fixture(cap=1,claimed=False)
exactly_one(held_jobs([f"public.ctf_range_request_session('{u}','http-basics-v1')" for u in (A,B)]),"capacity_full")
require(sql("SELECT count(*) FROM public.ctf_range_sessions;")=="1","oversubscribed active slot")
print("PASS simultaneous learner requests: exactly one active slot",flush=True)

fixture()
exactly_one(held_jobs([quote(S1,"a"),quote(S2,"b")]),"hosted_budget_exhausted")
ledger(1,17063)
print("PASS simultaneous quotes: rolling USD ceiling",flush=True)

fixture(budget=40000,count=1)
exactly_one(held_jobs([quote(S1,"a"),quote(S2,"b")]),"hosted_budget_exhausted")
ledger(1,17063)
print("PASS simultaneous quotes: count ceiling",flush=True)

fixture(budget=40000)
exactly_one(held_jobs([quote(S1,"a"),quote(S1,"b")]),"duplicate_session")
ledger(1,17063)
fixture(budget=40000)
exactly_one(held_jobs([quote(S1,"a"),quote(S2,"a")]),"quote_replayed")
ledger(1,17063)
print("PASS simultaneous session and nonce replay",flush=True)

fixture()
result=held_jobs([quote(S1,"a",3)],expire=True)[0]
require(result.get("reason")=="invalid_quote","expired quote accepted after coordinator wait")
ledger(0,0)
fixture()
result=held_jobs([quote(S1,"a",3)],expire=True,lock="policy")[0]
require(result.get("reason")=="invalid_quote","expired quote accepted after row lock wait")
ledger(0,0)
print("PASS quote expiry after advisory and policy lock waits",flush=True)

fixture()
sql("UPDATE public.ctf_range_worker_lease SET expires_at=clock_timestamp()+interval '3 seconds';")
result=held_jobs([quote(S1,"a")],expire=True)[0]
require(result.get("reason")=="lease_lost","expired worker lease accepted")
ledger(0,0)
fixture()
sql("UPDATE public.ctf_range_sessions SET expires_at=clock_timestamp()+interval '3 seconds' WHERE id='"+S1+"';")
result=held_jobs([quote(S1,"a")],expire=True)[0]
require(result.get("reason")=="session_not_claimed","expired provisional claim accepted")
ledger(0,0)
print("PASS expired worker lease and provisional session refused",flush=True)

fixture()
sql("UPDATE public.ctf_hosted_spend_policy SET enabled=false;")
require(rpc(quote(S1,"a")).get("reason")=="hosted_budget_disabled","disabled budget bypassed")
ledger(0,0)
print(json.dumps({"schema":"eternyx-labs-concurrent-spend-rehearsal-v1",
 "concurrentAdmissionVerified":True,"postLockFreshnessVerified":True,
 "simulatedCostsOnly":True,"providerHardLimitVerified":False,
 "dedicatedHostCapacityVerified":False,"cloudProvisioningAllowed":False}))
