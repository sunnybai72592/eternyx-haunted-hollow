#!/usr/bin/env python3
"""Two fixed offline guests, crashed controllers and separately timed kills."""
import importlib.util
import json
import os
import pathlib
import shutil
import signal
import sys
import time
import traceback
import uuid

HERE=pathlib.Path(__file__).resolve().parent
def load(name,filename):
    spec=importlib.util.spec_from_file_location(name,HERE/filename)
    obj=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(obj)
    return obj

w=load("watchdog","labs-runner-crash-watchdog.py")
d=load("dual","labs-runner-dual-guest.py")
v=w.v
j=w.j
require=j.require
PROFILES=((65534,120),(65533,180))

def validate_order(a,b,observed_b_after_a):
    require(a["killMonotonicNs"]<observed_b_after_a<b["killMonotonicNs"],
            "survivor observation outside independent kill interval")
    require(a["scope"]!=b["scope"] and (a["device"],a["inode"])!=(b["device"],b["inode"]),
            "watchdog scopes not independent")
    return True

class Scope:
    def __init__(self,work,report,index):
        self.work,self.report=work,report
        self.uid,self.seconds=PROFILES[index]
        self.name="ef-"+uuid.uuid4().hex[:20]
        self.cg=j.CGROOT/self.name
        self.net=pathlib.Path("/run/netns")/self.name
        self.root=work/"jails"/"firecracker"/self.name/"root"
        self.path=self.root/"v.sock"
        self.unit=w.unit_name(self.name)
        self.identity=None
        self.controller=None
        self.proof=None
        self.armed=None
        self.observed=None
        self.reaped=False
    def prepare(self):
        require(not self.net.exists() and not self.root.parent.exists(),"foreign diagnostic resource")
        require(all(w.show(self.unit+s,"LoadState")=="not-found" for s in (".timer",".service")),
                "foreign watchdog unit")
        self.cg.mkdir()
        info=self.cg.stat()
        self.identity=(info.st_dev,info.st_ino)
        shutil.copyfile(HERE/"labs-watchdog-expire.py",self.work/"expire.py")
        (self.work/"expire.py").chmod(0o400)
    def start(self):
        require(self.identity is not None and self.controller is None,"invalid controller start")
        hook=w.CrashHook(self.name,self.work,self.identity,self.seconds)
        self.controller=os.fork()
        if self.controller==0:
            try:
                v.exercise(self.work,self.report,name=self.name,watchdog=hook,uid=self.uid)
            except BaseException:
                traceback.print_exc()
            os._exit(1)
    def observe_crash(self):
        code=w.wait_controller(self.controller)
        self.reaped=True
        require(code==-signal.SIGKILL,"controller did not crash as intended")
        self.proof=v.exact_json((self.work/"controller-proof.json").read_bytes())
        self.armed=v.exact_json((self.work/"armed.json").read_bytes())
        require(self.proof["controllerPid"]==self.controller,"controller receipt mismatch")
        self.live()
        self.observed=time.monotonic_ns()
    def live(self):
        w.e.validate_identity(self.cg.stat(),*self.identity)
        require(self.proof is not None and self.proof["guestPid"] in j.members(self.cg),
                "guest absent after controller crash")
        result=d.live_identity(self.path,self.uid)
        require(result["pid"]==self.proof["guestPid"] and result["cgroup"]==self.identity,
                "guest identity changed after crash")
        return result
    def receipt(self):
        deadline=time.monotonic()+self.seconds+20
        p=self.work/"watchdog-receipt.json"
        while time.monotonic()<deadline:
            if p.exists() and w.show(self.unit+".service","ActiveState")=="active":
                break
            time.sleep(.2)
        else:
            raise RuntimeError("independent watchdog receipt missing")
        require(w.show(self.unit+".service","Result")=="success" and
                w.show(self.unit+".service","SubState")=="exited","watchdog service failed")
        result=v.exact_json(p.read_bytes())
        elapsed=w.verify_receipt(self.armed,self.proof,result,self.name,self.identity,
                                 self.observed,self.seconds)
        j.empty_cgroup(self.cg)
        require(j.reap(self.proof["guestPid"],5)==-signal.SIGKILL,"unexpected guest exit")
        require(j.boot.digest(self.root/"rootfs.ext4")==self.report["rootfsSha256"],
                "read-only rootfs changed")
        return result,round(elapsed,3)
    def cleanup(self):
        if self.identity is None:
            return
        if self.controller is not None and not self.reaped:
            try:
                os.kill(self.controller,signal.SIGKILL)
                os.waitpid(self.controller,0)
            except ProcessLookupError:
                os.waitpid(self.controller,0)
            self.reaped=True
        try:
            w.stop_units(self.unit)
        finally:
            if self.cg.exists():
                w.e.validate_identity(self.cg.stat(),*self.identity)
                if (self.cg/"cgroup.kill").is_file():
                    (self.cg/"cgroup.kill").write_text("1")
                j.empty_cgroup(self.cg)
                self.cg.rmdir()
            if self.net.exists():
                j.run("/usr/sbin/ip","netns","delete",self.name)
            if self.root.parent.exists():
                shutil.rmtree(self.root.parent)
            require(not self.cg.exists() and not self.net.exists() and not self.root.parent.exists(),
                    "owned resources remain")
        require(all(w.show(self.unit+s,"ActiveState")=="inactive" for s in (".timer",".service")),
                "watchdog unit active after cleanup")

def exercise_pair(work_a,report_a,work_b,report_b):
    a,b=Scope(work_a,report_a,0),Scope(work_b,report_b,1)
    try:
        a.prepare()
        b.prepare()
        a.start()
        a.observe_crash()
        b.start()
        b.observe_crash()
        pair=d.verify_pair(a.live(),b.live())
        proof_b=d.fresh(b.path)
        a.live()
        b.live()
        first,elapsed_a=a.receipt()
        # The second guest must still be alive and responsive after the
        # first watchdog has independently killed the first guest.
        b.live()
        require(d.fresh(b.path)!=proof_b,"survivor challenge not fresh")
        b.live()
        survivor=time.monotonic_ns()
        second,elapsed_b=b.receipt()
        validate_order(first,second,survivor)
        result={**pair,"bothControllersKilled":True,"bothGuestsSurvivedControllerCrashes":True,
                "bothIndependentWatchdogsVerified":True,"secondGuestSurvivedFirstWatchdog":True,
                "firstWatchdogElapsedSeconds":elapsed_a,"secondWatchdogElapsedSeconds":elapsed_b}
    finally:
        failures=[]
        for scope in (b,a):
            try:
                scope.cleanup()
            except Exception as error:
                failures.append(str(error))
        # Both owned cgroups have been emptied before reaping adopted children.
        end=time.monotonic()+5
        while time.monotonic()<end:
            try:
                pid,_=os.waitpid(-1,os.WNOHANG)
                if not pid:
                    time.sleep(.05)
            except ChildProcessError:
                break
        else:
            failures.append("adopted children remain")
        require(not failures,"dual watchdog cleanup incomplete: "+"; ".join(failures))
    return result

def run(source):
    headroom=d.inspect_capacity()
    pin=j.boot.digest(source/"bundle.json")
    def validate(work,report):
        require(j.boot.digest(work/"bundle.json")==pin,"diagnostic bundle changed")
    def outer(work_a,report_a):
        def inner(work_b,report_b):
            require(report_a["rootfsSha256"]==report_b["rootfsSha256"],"guest images differ")
            return exercise_pair(work_a,report_a,work_b,report_b)
        return v.main(source,exercise_runner=inner,bundle_validator=validate)
    result=v.main(source,exercise_runner=outer,bundle_validator=validate)
    print(json.dumps({"schema":"eternyx-dual-watchdog-acceptance-v1",**headroom,**result,
        "ownedResourcesCleaned":True,"full900SecondExpiryVerified":False,
        "dedicatedHardwareAcceptanceVerified":False,"learnerSessionAcceptanceVerified":False,
        "providerActivationAllowed":False,"productionReleaseReady":False},sort_keys=True),flush=True)

if __name__=="__main__":
    if len(sys.argv)!=2 or os.geteuid()!=0:
        raise SystemExit("approved disposable dual watchdog diagnostic required")
    run(pathlib.Path(sys.argv[1]).resolve(strict=True))
