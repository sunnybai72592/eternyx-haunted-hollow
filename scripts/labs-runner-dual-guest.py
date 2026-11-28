#!/usr/bin/env python3
"""Bounded two-guest diagnostic. No user workloads or provider activation."""
import importlib.util
import json
import os
import pathlib
import re
import secrets
import shutil
import stat
import sys
import time
import uuid

HERE=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("http_exercise",HERE/"labs-runner-http-exercise.py")
http=importlib.util.module_from_spec(spec)
spec.loader.exec_module(http)
v=http.v
j=v.j
require=j.require
IDS=(65534,65533)
MIN_AVAILABLE_BYTES=3*1024**3
MIN_DISK_BYTES=4*1024**3

def capacity(cpu,memory,disk):
    require(type(cpu) is int and cpu>=3 and type(memory) is int and memory>=MIN_AVAILABLE_BYTES
            and type(disk) is int and disk>=MIN_DISK_BYTES,"insufficient bounded dual-guest headroom")
    return {"logicalCpus":cpu,"availableMemoryBytes":memory,"availableDiskBytes":disk,
            "configuredGuestVcpus":2,"configuredGuestMemoryMiB":512,
            "sumCgroupMemoryCeilingsBytes":2*int(j.LIMITS["memory.max"])}

def inspect_capacity():
    match=re.search(r"^MemAvailable:\s+(\d+)\s+kB$",pathlib.Path("/proc/meminfo").read_text(),re.M)
    require(match is not None,"host memory observation unavailable")
    return capacity(len(os.sched_getaffinity(0)),int(match[1])*1024,shutil.disk_usage(j.EXEC_BASE).free)

def live_identity(path,uid):
    root=path.parent
    name=root.parent.name
    require(re.fullmatch(r"ef-[a-f0-9]{20}",name),"unexpected fixed guest name")
    cg=j.CGROOT/name
    net=pathlib.Path("/run/netns")/name
    pid=int(j.read(root/"firecracker.pid"))
    j.verify_live(pid,cg,root,net,allowed_socket=path,uid=uid)
    proc=pathlib.Path("/proc")/str(pid)
    def identity(p):
        s=p.stat()
        return (s.st_dev,s.st_ino)
    return {"pid":pid,"uid":uid,"cgroup":identity(cg),"root":identity(root),
            "socket":identity(path),"rootfs":identity(root/"rootfs.ext4"),
            "mount":identity(proc/"ns/mnt"),"network":identity(proc/"ns/net"),
            "pidns":identity(proc/"ns/pid"),
            "memoryCurrentBytes":int(j.read(cg/"memory.current")),
            "pidsCurrent":int(j.read(cg/"pids.current"))}

def verify_pair(a,b):
    require((a["uid"],b["uid"])==IDS,"incorrect dual guest identities")
    for field in ("pid","cgroup","root","socket","rootfs","mount","network","pidns"):
        require(a[field]!=b[field],"shared guest boundary: "+field)
    for item in (a,b):
        require(0<item["memoryCurrentBytes"]<=int(j.LIMITS["memory.max"]) and
                0<item["pidsCurrent"]<=int(j.LIMITS["pids.max"]),"guest resource ceiling exceeded")
    return {"simultaneousGuestsObserved":2,
            "sampledCombinedCgroupMemoryBytes":a["memoryCurrentBytes"]+b["memoryCurrentBytes"],
            "sampledCombinedPids":a["pidsCurrent"]+b["pidsCurrent"],
            "distinctHostUidGidVerified":True,"distinctNamespacesCgroupsAndSocketsVerified":True,
            "distinctRootfsInodesVerified":True}

def fresh(path):
    return v.exchange(path,str(uuid.uuid4()),secrets.token_hex(32),time.monotonic()+5)

def run(source,reviewed_pin=None):
    headroom=inspect_capacity()
    expected_pin=reviewed_pin or j.boot.digest(source/"bundle.json")
    def validate(work,report):
        require(j.boot.digest(work/"bundle.json")==expected_pin,"dual guest bundle changed")
    def outer(work,report):
        def mission_a(path_a,attest_a):
            attest_a()
            a_before=fresh(path_a)
            def inner(work_b,report_b):
                require(report_b["rootfsSha256"]==report["rootfsSha256"],"guest image differs")
                def mission_b(path_b,attest_b):
                    attest_a()
                    attest_b()
                    pair=verify_pair(live_identity(path_a,IDS[0]),live_identity(path_b,IDS[1]))
                    # Both live throughout the alternating HTTP and liveness exchanges.
                    ra=http.mission(path_a,attest_a)
                    attest_b()
                    rb=http.mission(path_b,attest_b)
                    attest_a()
                    require(fresh(path_a)!=fresh(path_b),"fresh proof collision")
                    pair.update(verify_pair(live_identity(path_a,IDS[0]),live_identity(path_b,IDS[1])))
                    require(ra["fixedAssertionsPassed"]==rb["fixedAssertionsPassed"]==6,
                            "exercise acceptance incomplete")
                    return {**pair,"bothHttpExercisesVerified":True}
                return v.exercise(work_b,report_b,mission=mission_b,uid=IDS[1])
            pair=v.main(source,exercise_runner=inner,bundle_validator=validate,profile=http.PROFILE)
            # Inner guest has been killed and its jail/cgroup/namespace removed.
            # Re-attest the surviving outer guest and verify fresh communication.
            attest_a()
            require(a_before!=fresh(path_a),"survivor proof not fresh")
            require(http.e.parse(http.transact(path_a,http.e.request("GET","/health"),
                        time.monotonic()+5))["status"]==200,"surviving guest unavailable")
            attest_a()
            return {**pair,"firstGuestSurvivedSecondTeardown":True}
        return v.exercise(work,report,mission=mission_a,uid=IDS[0])
    result=v.main(source,exercise_runner=outer,bundle_validator=validate,profile=http.PROFILE)
    require(result["firstGuestSurvivedSecondTeardown"] is True,"dual guest evidence missing")
    print(json.dumps({"schema":"eternyx-dual-guest-isolation-v1",**headroom,**result,
        "bothOwnedResourcesCleaned":True,"independentConcurrentCrashWatchdogVerified":False,
        "dedicatedHardwareAcceptanceVerified":False,"providerHardLimitVerified":False,
        "learnerSessionAcceptanceVerified":False,"cloudProvisioningAllowed":False,
        "productionReleaseReady":False},sort_keys=True),flush=True)
    return result

if __name__=="__main__":
    if len(sys.argv)!=2 or os.geteuid()!=0:
        raise SystemExit("expected approved root diagnostic and same-run fixed exercise bundle")
    run(pathlib.Path(sys.argv[1]).resolve(strict=True))
