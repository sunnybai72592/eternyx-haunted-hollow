#!/usr/bin/env python3
"""Fixed offline exercise acceptance over the existing isolated vsock transport."""
import base64
import importlib.util
import json
import pathlib
import re
import secrets
import sys
import time
import uuid

HERE=pathlib.Path(__file__).resolve().parent
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    obj=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj

v=load("live","labs-runner-fixed-vsock.py")
e=load("exercise","labs-http-exercise-check.py")
broker=load("private_verifier","labs-fixed-guest-verifier.py")
PROFILE="http-security-exercise-v1"
BODIES=({"status":"ready"},{"role":"learner","data":"synthetic"},
        {"error":"forbidden"},{"error":"not_found"},{"error":"method_not_allowed"})

def receive_closed(sock,deadline,limit=1024):
    data=bytearray()
    while True:
        remaining=deadline-time.monotonic()
        v.require(remaining>0,"HTTP exercise response deadline")
        sock.settimeout(remaining)
        chunk=sock.recv(min(512,limit+1-len(data)))
        if not chunk:
            return bytes(data)
        data.extend(chunk)
        v.require(len(data)<=limit,"HTTP exercise response exceeds bound")

def transact(path,payload,deadline):
    with v.connect_probe(path,min(deadline,time.monotonic()+3)) as sock:
        end=min(deadline,time.monotonic()+5)
        v.require(end>time.monotonic(),"HTTP exercise deadline exhausted")
        sock.settimeout(end-time.monotonic())
        sock.sendall(payload)
        return receive_closed(sock,end)

def verify_transcript(responses):
    v.require(len(responses)==len(e.ROUTES),"incomplete live exercise transcript")
    for i,raw in enumerate(responses):
        row=e.parse(raw)
        v.require(row["status"]==e.ROUTES[i][2] and row["body"]==BODIES[i],
                  "unexpected synthetic response")
        v.require(row["cache-control"]=="no-store" and
                  row["x-content-type-options"]=="nosniff","security header mismatch")
        if row["status"]==405:
            v.require(row["allow"]=="GET","incorrect method restriction")
    # These are fixed acceptance assertions, not learner answers or grades.
    result=e.evaluate(responses,{q[0]:q[3] for q in e.QUESTIONS})
    v.require(result["correct"]==len(e.QUESTIONS),"exercise assertion mismatch")
    return {"fixedAssertionsPassed":result["correct"],
            "fixedAssertionsTotal":result["total"],
            "routeStatusCodes":[r[2] for r in e.ROUTES],
            "responseSha256":result["transcriptSha256"]}

def mission(path,attest,exchange=transact,*,capture=None):
    deadline=time.monotonic()+45
    responses=[]
    for method,route,_ in e.ROUTES:
        attest()
        responses.append(exchange(path,e.request(method,route),deadline))
        attest()
    result=verify_transcript(responses)
    # Exact synthetic invalid request; no scanning or arbitrary target.
    invalid=e.request("GET","/api/profile").replace(b"Host: lab",b"Host: other")
    attest()
    v.require(exchange(path,invalid,deadline)==b"","invalid host unexpectedly received a response")
    attest()
    # Verify the refusal did not terminate or corrupt the guest service.
    recovery=exchange(path,e.request("GET","/health"),deadline)
    v.require(e.parse(recovery)["body"]==BODIES[0] and e.parse(recovery)["status"]==200,
              "guest failed post-rejection health check")
    attest()
    # Fixed synthetic response bytes, kept in controller memory. Only publish
    # the handoff after the enclosing runner confirms resource cleanup.
    if capture is not None:
        capture(tuple(responses))
    return {**result,"invalidSyntheticHostRejected":True,"postRejectionHealthVerified":True,
            "liveHttpExchangesVerified":6}

class FixedAccessDenied(Exception):
    """Sanitized denial; never include credentials or guest response bytes."""


def fixed_guest_gateway(path,attest,verifier,bound_session,deadline,*,exchange=transact):
    """In-process fixed-target adapter, not a public proxy or Auth implementation.

    The host controller owns the socket, attestation callback, session binding
    and verifier. A caller can choose only one exact exercise route, never a
    socket, host, port, HTTP headers, body, or raw request bytes.
    """
    v.require(str(uuid.UUID(bound_session))==bound_session and callable(attest)
              and callable(verifier) and callable(exchange),"invalid trusted gateway setup")
    v.require(time.monotonic()<deadline<=time.monotonic()+45,"invalid gateway deadline")
    routes={(method,route):i for i,(method,route,_) in enumerate(e.ROUTES)}

    def fresh(session,grant,jwt):
        if time.monotonic()>=deadline:
            raise FixedAccessDenied("Fixed guest access expired")
        try:
            authorized=verifier(session,grant,jwt)
        except Exception:
            raise FixedAccessDenied("Fixed guest access unavailable") from None
        if authorized is not True or time.monotonic()>=deadline:
            raise FixedAccessDenied("Fixed guest access denied")

    def request(session,grant,jwt,method,route):
        if (session!=bound_session or not isinstance(grant,str)
            or not re.fullmatch(r"rx_[a-f0-9]{64}",grant)
            or not isinstance(jwt,str) or not 64<=len(jwt)<=8192
            or not re.fullmatch(r"[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+",jwt)
            or not isinstance(method,str) or not isinstance(route,str)
            or (method,route) not in routes):
            raise FixedAccessDenied("Fixed guest access denied")
        fresh(session,grant,jwt)
        attest()
        if time.monotonic()>=deadline:
            raise FixedAccessDenied("Fixed guest access expired")
        # Only host-constructed request bytes reach the isolated guest.
        # The credentials are used by the verifier, not the guest transport.
        raw=exchange(path,e.request(method,route),deadline)
        attest()
        fresh(session,grant,jwt)
        index=routes[(method,route)]
        row=e.parse(raw)
        v.require(row["status"]==e.ROUTES[index][2] and row["body"]==BODIES[index]
                  and row["cache-control"]=="no-store"
                  and row["x-content-type-options"]=="nosniff"
                  and (row["status"]!=405 or row["allow"]=="GET"),
                  "fixed guest response rejected")
        if time.monotonic()>=deadline:
            raise FixedAccessDenied("Fixed guest access expired")
        return raw
    return request


def fixed_guest_broker_gateway(path,attest,connection,bound_session,deadline,*,exchange=transact):
    # The operator-owned broker socket is inherited, never created from a
    # learner-provided path. The caller owns and closes its lifetime.
    verifier=broker.BrokerVerifier(connection,bound_session,deadline)
    return fixed_guest_gateway(path,attest,verifier,bound_session,deadline,exchange=exchange)


def protected_guest_diagnostic(path,attest,*,exchange=transact):
    """Use synthetic credentials only, on the same ephemeral fixed guest.

    This proves the adapter/guest path, not real Supabase authentication,
    independent host identity, or a live learner session.
    """
    session=str(uuid.uuid4())
    other=str(uuid.uuid4())
    grant="rx_"+secrets.token_hex(32)
    jwt=".".join(secrets.token_hex(16) for _ in range(3))
    other_jwt=".".join(secrets.token_hex(16) for _ in range(3))
    live=True
    revoke_on_exchange=False
    exchanges=0
    checks=0
    def verify(session_id,token,identity):
        nonlocal checks
        checks+=1
        return (live and session_id==session and token==grant and identity==jwt)
    def audited_exchange(socket_path,payload,deadline):
        nonlocal exchanges,live
        exchanges+=1
        v.require(payload in tuple(e.request(m,r) for m,r,_ in e.ROUTES),
                  "unexpected protected request")
        v.require(grant.encode() not in payload and jwt.encode() not in payload,
                  "credential reached guest request")
        raw=exchange(socket_path,payload,deadline)
        if revoke_on_exchange:
            live=False
        return raw
    gateway=fixed_guest_gateway(path,attest,verify,session,time.monotonic()+45,exchange=audited_exchange)
    def deny(*args):
        try:
            gateway(*args)
        except FixedAccessDenied:
            return
        raise RuntimeError("unauthorized fixed guest request succeeded")
    deny(other,grant,jwt,"GET","/health")
    deny(session,grant,other_jwt,"GET","/health")
    deny(session,"rx_"+secrets.token_hex(32),jwt,"GET","/health")
    deny(session,grant,jwt,"GET","/health?unexpected=1")
    v.require(exchanges==0,"denied request reached guest")
    for method,route,_ in e.ROUTES:
        gateway(session,grant,jwt,method,route)
    v.require(exchanges==5,"missing protected guest exchanges")
    revoke_on_exchange=True
    deny(session,grant,jwt,"GET","/api/profile")
    v.require(exchanges==6,"response-stage revocation probe missing")
    deny(session,grant,jwt,"GET","/health")
    v.require(exchanges==6 and checks==15,"revoked request reached guest or checks missing")
    return {"protectedFixedGuestExchanges":5,"syntheticCrossSessionDenied":True,
            "syntheticForeignCredentialDenied":True,"nonAllowlistedRouteDenied":True,
            "revocationResponseSuppressed":True,"postRevocationForwardDenied":True,
            "guestCredentialsForwarded":False,"realLearnerAuthVerified":False,
            "publicIngressVerified":False}


def isolated_broker_guest_diagnostic(path,attest,node,*,exchange=transact):
    """One combined synthetic verifier and guest path; no actual Auth call."""
    launcher=load("isolated_launcher","labs-isolated-verifier-launcher.py")
    grant="rx_"+"a"*64
    jwt=".".join(["x"*32]*3)
    calls=[]
    def audited_exchange(socket_path,payload,deadline):
        v.require(socket_path==path and payload==e.request("GET","/health"),
                  "unexpected composed guest request")
        v.require(grant.encode() not in payload and jwt.encode() not in payload,
                  "credential reached composed guest")
        calls.append(payload)
        return exchange(socket_path,payload,deadline)
    with launcher.prepare_disposable_rehearsal(HERE.parent,node) as (root,executable):
        with launcher.isolated_rehearsal(root,executable,runtime_fenced=True) as connection:
            gateway=fixed_guest_broker_gateway(path,attest,connection,launcher.SESSION,
                                               time.monotonic()+12,exchange=audited_exchange)
            args=(launcher.SESSION,grant,jwt,"GET","/health")
            def deny(*values):
                try:
                    gateway(*values)
                except FixedAccessDenied:
                    return
                raise RuntimeError("Unauthorized composed guest response")
            deny("223e4567-e89b-42d3-a456-426614174001",grant,jwt,"GET","/health")
            deny(launcher.SESSION,grant,jwt,"GET","/health?unexpected=1")
            v.require(not calls,"invalid composed request forwarded")
            row=e.parse(gateway(*args))
            v.require(row["status"]==200 and row["body"]==BODIES[0],
                      "composed guest response missing")
            # The broker's third check authorizes forwarding, fourth denies
            # release, and fifth denies the subsequent request. Child exit
            # verifies all five checks, so a dead broker cannot fake success.
            deny(*args)
            v.require(len(calls)==2,"response revocation exchange missing")
            deny(*args)
            v.require(len(calls)==2,"post-revocation request forwarded")
        v.require(connection.fileno()==-1,"private connection still open")
    v.require(not root.exists(),"owned verifier workspace remains")
    return {"isolatedBrokerGuestExchangeVerified":True,
            "isolatedBrokerRuntimeFencedAdapterExercised":True,
            "isolatedBrokerResponseRevocationVerified":True,
            "isolatedBrokerCrossSessionDenied":True,
            "isolatedBrokerNonAllowlistedRouteDenied":True,
            "isolatedBrokerResourcesCleaned":True,
            "isolatedBrokerGuestCredentialsForwarded":False,
            "isolatedBrokerRealAuthVerified":False,
            "isolatedBrokerGuestExchanges":2}


def transcript_handoff(captured,bundle,result):
    v.require(len(captured)==1 and len(bundle)==1,"exactly one cleaned transcript required")
    v.require(isinstance(result,dict) and result.get("fixedAssertionsPassed")==6 and
              result.get("invalidSyntheticHostRejected") is True and
              result.get("postRejectionHealthVerified") is True,
              "exercise result incomplete")
    # The caller must have returned from the isolated runner and its cleanup.
    checked=verify_transcript(captured[0])
    v.require(checked["responseSha256"]==result["responseSha256"],"captured digest differs")
    return "ETERNYX_FIXED_TRANSCRIPT "+json.dumps({
        "schema":"eternyx-fixed-transcript-handoff-v1","bundleSha":bundle[0],
        "responses":[base64.b64encode(x).decode("ascii") for x in captured[0]],
        "responseSha256":checked["responseSha256"],
        "ownedResourcesCleaned":True,"diagnosticOnly":True
    },separators=(",",":"))

def main(source,*,transcript_bridge=False,isolated_broker_node=None):
    v.require(isolated_broker_node is None or transcript_bridge,"composed diagnostic requires transcript bridge")
    captured=[]
    bundle=[]
    def run(work,report):
        bundle.append(v.j.boot.digest(work/"bundle.json"))
        def exercise_mission(path,attest):
            result=mission(path,attest,capture=captured.append if transcript_bridge else None)
            if transcript_bridge:
                result.update(protected_guest_diagnostic(path,attest))
            if isolated_broker_node is not None:
                result.update(isolated_broker_guest_diagnostic(path,attest,isolated_broker_node))
            return result
        return v.exercise(work,report,mission=exercise_mission)
    result=v.main(source,exercise_runner=run,profile=PROFILE)
    v.require(isinstance(result,dict) and result.get("fixedAssertionsPassed")==6,
              "exercise results missing")
    print(json.dumps({"schema":"eternyx-live-http-exercise-acceptance-v1",**result,
        "authenticatedGuestExerciseVerified":True,"ownedResourcesCleaned":True,
        "serverGradeVerified":False,"accountProgressSaved":False,
        "dedicatedHardwareAcceptanceVerified":False,"providerActivationAllowed":False,
        "productionReleaseReady":False},sort_keys=True),flush=True)
    if transcript_bridge:
        print(transcript_handoff(captured,bundle,result),flush=True)

if __name__=="__main__":
    args=sys.argv[1:]
    if len(args) not in (1,2,4) or (len(args)>=2 and args[1]!="--transcript-bridge") or (len(args)==4 and args[2]!="--isolated-broker-node"):
        raise SystemExit("expected same-run fixed exercise bundle [--transcript-bridge [--isolated-broker-node ABSOLUTE_NODE]]")
    node=None
    if len(args)==4:
        node=pathlib.Path(args[3])
        v.require(node.is_absolute(),"absolute node executable required")
        node=node.resolve(strict=True)
    main(pathlib.Path(args[0]).resolve(strict=True),transcript_bridge=len(args)>=2,isolated_broker_node=node)
