"""Disposable PG rehearsal client. No real guest, account, or remote target."""
import importlib.util
import json
import pathlib
import socket
import sys
import time

ROOT=pathlib.Path(__file__).resolve().parents[1]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
m=load("runner","scripts/labs-runner-http-exercise.py")
fixture=load("fixture","tests/labs-runner-http-exercise-test.py")

def main():
    args=json.loads(sys.stdin.buffer.read(12000))
    assert set(args)=={"session","other","grant","jwt"}
    sid,other,grant,jwt=(args[k] for k in ("session","other","grant","jwt"))
    calls=[]
    def exchange(path,payload,deadline):
        assert path=="fixture" and payload==m.e.request("GET","/health")
        assert grant.encode() not in payload and jwt.encode() not in payload
        calls.append(payload)
        return fixture.response(0)
    with socket.socket(fileno=3) as connection:
        gateway=m.fixed_guest_broker_gateway("fixture",lambda:None,connection,sid,time.monotonic()+12,exchange=exchange)
        def denied(session,route="/health"):
            try:
                gateway(session,grant,jwt,"GET",route)
            except m.FixedAccessDenied:
                return
            raise AssertionError("Unauthorized fixture response")
        denied(other)
        denied(sid,"/health?unexpected=1")
        assert len(calls)==0
        assert gateway(sid,grant,jwt,"GET","/health")==fixture.response(0)
        denied(sid)
        denied(sid)
        assert len(calls)==2
    print("PASS fixed Python guest gateway, fenced broker, response suppression")
if __name__=="__main__":
    main()
