#!/usr/bin/env python3
"""Fixed developer smoke VM on an independently approved disposable CI runner.
No arbitrary source, networking, host mounts, public endpoint or cloud provisioning.
QEMU TCG is a functional boot test, NOT Firecracker hardware acceptance.
"""
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import selectors
import shutil
import signal
import stat
import subprocess
import sys
import tarfile
import tempfile
import time

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("builder",ROOT/"scripts/developer-build-rootfs.py")
builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
APPROVAL="I_APPROVE_ONE_EPHEMERAL_FIXED_NODE_GUEST"
TARGET_APPROVAL="I_APPROVE_ONE_EPHEMERAL_FIXED_NODE_GUEST_128MIB"
PASS=b"ETERNYX_FIXED_NODE_SMOKE_PASS"
FAIL=b"ETERNYX_FIXED_NODE_SMOKE_FAIL"
RESULT=b'{"schema":"eternyx-developer-fixed-smoke-v1","esm":true,"json":true,"answer":42}'
MAX_CONSOLE=131072
TIMEOUT=90
DIAGNOSTIC_MEMORY_MIB=512
TARGET_MEMORY_MIB=128
MAX_INITRD=64*1024*1024
TARGET_MAX_INITRD=8*1024*1024
INITRD=pathlib.Path("/tmp/eternyx-developer-fixed-initrd.img")
POWER_DOWN=b"reboot: Power down"
LOWMEM_PROFILE=b"ETERNYX_FIXED_LOWMEM_NODE_PROFILE"
MILESTONES={
    "kernel_started":b"Linux version ",
    "minimal_init_started":b"ETERNYX_FIXED_MINIMAL_INIT_STARTED",
    "early_init_failed":b"ETERNYX_FIXED_EARLY_INIT_FAILED",
    "virtio_disk_seen":b"[vda]",
    "root_mounted":b"Mounted root",
    "pid1_started":b"ETERNYX_FIXED_INIT_STARTED",
    "guest_devices_ready":b"ETERNYX_FIXED_DEVICES_READY",
    "node_launch_requested":b"ETERNYX_FIXED_NODE_LAUNCH",
    "lowmem_node_profile":LOWMEM_PROFILE,
    "node_profile_failed":b"ETERNYX_FIXED_PROFILE_FAILED",
    "v8_heap_failure":b"JavaScript heap out of memory",
    "thread_creation_failure":b"uv_thread_create",
    "node_result":RESULT,
    "pid1_pass":PASS,
    "pid1_fail":FAIL,
    "guest_poweroff":POWER_DOWN,
    "kernel_panic":b"Kernel panic",
    "root_device_missing":b"ALERT! /dev/vda does not exist",
    "out_of_memory":b"Out of memory",
    "initramfs_unpack_failed":b"Initramfs unpacking failed",
    "node_exec_failed":b"ETERNYX_FIXED_NODE_EXEC_FAILED",
    "node_child_failed":b"ETERNYX_FIXED_NODE_CHILD_FAILED",
    "guest_mount_failed":b"ETERNYX_FIXED_MOUNT_FAILED",
}
ENV={"PATH":"/usr/sbin:/usr/bin:/sbin:/bin","LC_ALL":"C"}

def need(ok,message):
    if not ok: raise RuntimeError(message)

def approved_memory(approval):
    need(approval in (APPROVAL,TARGET_APPROVAL),"explicit fixed guest profile approval required")
    return TARGET_MEMORY_MIB if approval==TARGET_APPROVAL else DIAGNOSTIC_MEMORY_MIB

def boot_argv(kernel,initrd,rootfs,memory_mib=DIAGNOSTIC_MEMORY_MIB):
    need(type(memory_mib) is int and memory_mib in (DIAGNOSTIC_MEMORY_MIB,TARGET_MEMORY_MIB),"unsupported fixed guest memory profile")
    for path in (kernel,initrd,rootfs):
        need(path.is_absolute() and re.fullmatch(r"[A-Za-z0-9_./-]+",str(path)) is not None,"unsafe fixed guest artifact path")
    cmdline="root=/dev/vda rootfstype=ext4 ro rootdelay=10 init=/sbin/init console=ttyS0,115200 earlycon=uart8250,io,0x3f8,115200n8 panic=1 loglevel=6 noresume net.ifnames=0"
    if memory_mib==TARGET_MEMORY_MIB:
        # Reserve 4 MiB for DMA bounce buffers (2048 2 KiB slots).
        # Keep DMA support enabled; never use swiotlb=noforce.
        cmdline+=" swiotlb=2048 eternyx_fixed_lowmem=1"
    return ["/usr/bin/qemu-system-x86_64","-no-user-config","-nodefaults","-machine","q35,accel=tcg",
            "-cpu","max","-smp","1","-m",str(memory_mib)+"M","-display","none","-monitor","none",
            "-serial","stdio","-nic","none","-no-reboot","-kernel",str(kernel),"-initrd",str(initrd),
            "-append",cmdline,
            "-drive",f"file={rootfs},format=raw,if=none,id=rootfs,readonly=on",
            "-device","virtio-blk-pci,drive=rootfs"]

def bounded_number(raw,label,maximum):
    lines=raw.replace(b"\r\n",b"\n").split(b"\n")
    matches=[line[len(label):] for line in lines if line.startswith(label)]
    if len(matches)!=1 or re.fullmatch(rb"[0-9]{1,7}",matches[0]) is None: return None
    value=int(matches[0])
    return value if value<=maximum else None

def child_failure_evidence(raw):
    signal_number=bounded_number(raw,b"ETERNYX_FIXED_CHILD_SIGNAL=",64)
    cpu_ms=bounded_number(raw,b"ETERNYX_FIXED_CHILD_CPU_MS=",90000)
    oom_delta=bounded_number(raw,b"ETERNYX_FIXED_GUEST_OOM_KILL_DELTA=",1048576)
    # A generic reservation warning can be emitted by the kernel before Node starts.
    # Only explicitly V8-specific phrases after the fixed launch marker count.
    launch=b"ETERNYX_FIXED_NODE_LAUNCH"
    child=raw.partition(launch)[2] if launch in raw else b""
    reservation=any(marker in child for marker in
                    (b"Failed to reserve virtual memory for CodeRange",
                     b"Failed to reserve virtual memory for code range",
                     b"Failed to reserve memory for V8 sandbox",
                     b"Failed to reserve virtual memory for V8 sandbox"))
    kernel_oom=any(marker in raw.lower() for marker in
                   (b"out of memory",b"oom-kill:",b"oom_reaper:",b"killed process "))
    return {"childCpuMs":cpu_ms,"guestOomKillDelta":oom_delta,
            "v8_reservation_failure":reservation,"kernelOomEvidence":kernel_oom or (oom_delta is not None and oom_delta>0),
            "cpuHardLimitConsistent":signal_number==9 and cpu_ms is not None and cpu_ms>=4900}

def console_diagnostics(raw):
    # Only fixed vocabulary and bounded numeric child observations, never raw console.
    return {"consoleBytes":len(raw),**{key:marker in raw for key,marker in MILESTONES.items()},
            **child_failure_evidence(raw),
            "childExitCode":bounded_number(raw,b"ETERNYX_FIXED_CHILD_EXIT=",255),
            "childSignal":bounded_number(raw,b"ETERNYX_FIXED_CHILD_SIGNAL=",64),
            "childPeakRssKiB":bounded_number(raw,b"ETERNYX_FIXED_CHILD_MAXRSS_KIB=",1048576),
            "guestMemAvailableBeforeNodeKiB":bounded_number(raw,b"ETERNYX_FIXED_MEM_AVAILABLE_KIB=",1048576)}

def verify_console(raw,returncode,memory_mib=DIAGNOSTIC_MEMORY_MIB):
    need(isinstance(raw,bytes) and len(raw)<=MAX_CONSOLE,"console limit exceeded")
    lines=raw.replace(b"\r\n",b"\n").split(b"\n")
    need(returncode==0 and lines.count(PASS)==1 and lines.count(RESULT)==1 and FAIL not in lines,
         "fixed guest result or clean poweroff not established")
    need(lines.index(RESULT)<lines.index(PASS),"guest result ordering refused")
    if memory_mib==TARGET_MEMORY_MIB:
        need(lines.count(LOWMEM_PROFILE)==1 and lines.index(LOWMEM_PROFILE)<lines.index(RESULT),"fixed low-memory Node profile not established")
        need(bounded_number(raw,b"ETERNYX_FIXED_CHILD_EXIT=",255)==0 and
             not any(line.startswith(b"ETERNYX_FIXED_CHILD_SIGNAL=") for line in lines),"fixed child clean exit not established")
    need(raw.count(POWER_DOWN)==1 and raw.index(POWER_DOWN)>raw.index(PASS),"guest poweroff marker not established")
    need(not any(marker in raw for marker in (b"Kernel panic",b"not syncing:",b"VFS: Unable to mount root",b"reboot: Restarting system",b"Out of memory",b"ETERNYX_FIXED_EARLY_INIT_FAILED",b"ETERNYX_FIXED_PROFILE_FAILED",b"ETERNYX_FIXED_NODE_CHILD_FAILED")),"guest kernel failure")
    evidence=child_failure_evidence(raw)
    need(not evidence["kernelOomEvidence"],"guest OOM evidence refused")
    return {"fixedNodeGuestBootVerified":True,"fixedEsmAndJsonVerified":True,"guestPoweroffObserved":True,
            "arbitraryCodeExecuted":False,"firecrackerBootVerified":False,"hardwareAcceptanceVerified":False,
            "hostIsolationVerified":False,"executionAllowed":False,"budgetMicros":0,"productionCertified":False,
            "lowMemoryNodeProfileObserved":memory_mib==TARGET_MEMORY_MIB}

def execute_fixed(argv,memory_mib=DIAGNOSTIC_MEMORY_MIB):
    raw=bytearray()
    p=subprocess.Popen(argv,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                       env=ENV,start_new_session=True)
    try:
        deadline=time.monotonic()+TIMEOUT
        with selectors.DefaultSelector() as sel:
            sel.register(p.stdout,selectors.EVENT_READ)
            while sel.get_map():
                remaining=deadline-time.monotonic()
                need(remaining>0,"fixed guest exceeded external timeout")
                events=sel.select(min(remaining,0.5))
                for key,_ in events:
                    data=os.read(key.fileobj.fileno(),4096)
                    if not data: sel.unregister(key.fileobj);continue
                    raw.extend(data)
                    need(len(raw)<=MAX_CONSOLE,"fixed guest console exceeded bound")
        need(time.monotonic()<deadline,"fixed guest deadline exceeded")
        return verify_console(bytes(raw),p.wait(timeout=max(0.1,deadline-time.monotonic())),memory_mib)
    except Exception:
        print("Fixed guest diagnostics: "+json.dumps(console_diagnostics(bytes(raw)),sort_keys=True),file=sys.stderr,flush=True)
        raise
    finally:
        if p.poll() is None:
            try: os.killpg(p.pid,signal.SIGKILL)
            except ProcessLookupError: pass
            p.wait(timeout=5)
        p.stdout.close()

def trusted_runner_bundle(destination):
    node=pathlib.Path(shutil.which("node")).resolve()
    need(subprocess.check_output([str(node),"-p","process.versions.node.split('.')[0]"],timeout=5).strip()==b"22","trusted CI Node 22 required")
    libs=set()
    for line in subprocess.check_output(["/usr/bin/ldd",str(node)],text=True,timeout=5).splitlines():
        for token in line.split():
            if token.startswith("/") and builder.LIB.fullmatch(token[1:]): libs.add(token)
    with tarfile.open(destination,"w",dereference=True) as tar:
        tar.add(node,arcname="usr/bin/node",recursive=False)
        for lib in sorted(libs): tar.add(pathlib.Path(lib).resolve(),arcname=lib[1:],recursive=False)

def run():
    need(sys.platform=="linux" and os.uname().machine=="x86_64" and os.getuid()!=0 and
         os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("GITHUB_REF")=="refs/heads/main" and
         os.environ.get("GITHUB_EVENT_NAME")=="workflow_dispatch" and
         "ETERNYX_DEVELOPER_REMOTE_EXECUTION" not in os.environ,"explicit standard-runner main-only approval required")
    memory_mib=approved_memory(os.environ.get("ETERNYX_FIXED_NODE_BOOT_APPROVAL"))
    # Kernel comes from the runner's installed package, not an arbitrary URL.
    # The workflow builds a separate matching, bounded initramfs with explicit
    # virtio/ext4 support; never boot the runner\'s ambient initrd.
    kernel=pathlib.Path("/boot/vmlinuz-"+os.uname().release)
    initrd=INITRD
    need(kernel.is_file() and os.access(kernel,os.R_OK),"readable matching runner kernel unavailable")
    info=initrd.lstat()
    initrd_limit=TARGET_MAX_INITRD if memory_mib==TARGET_MEMORY_MIB else MAX_INITRD
    need(stat.S_ISREG(info.st_mode) and info.st_nlink==1 and info.st_uid==0 and (info.st_mode&0o222)==0 and 0<info.st_size<=initrd_limit and os.access(initrd,os.R_OK),"trusted bounded dedicated initrd required")
    with tempfile.TemporaryDirectory(prefix="developer-fixed-boot-") as tmp:
        work=pathlib.Path(tmp)
        bundle=work/"runtime.tar";trusted_runner_bundle(bundle)
        rootfs=work/"developer-rootfs.ext4"
        build=builder.build(bundle,rootfs,builder.digest(bundle))
        # The fixed CI image is freshly built from this checkout; this is not
        # independent production image provenance.
        before=builder.digest(rootfs)
        result=execute_fixed(boot_argv(kernel,initrd,rootfs,memory_mib),memory_mib)
        need(before==builder.digest(rootfs)==build["rootfsSha256"],"read-only guest artifact changed")
        return fixed_boot_receipt(result,memory_mib)

def fixed_boot_receipt(result,memory_mib):
    # Called only after successful bounded boot and immutable rootfs verification.
    need(type(memory_mib) is int and memory_mib in (DIAGNOSTIC_MEMORY_MIB,TARGET_MEMORY_MIB),"unsupported fixed guest memory profile")
    need(result.get("fixedNodeGuestBootVerified") is True and result.get("fixedEsmAndJsonVerified") is True and result.get("guestPoweroffObserved") is True,"fixed guest acceptance missing")
    need(memory_mib!=TARGET_MEMORY_MIB or result.get("lowMemoryNodeProfileObserved") is True,"low-memory Node profile evidence missing")
    return {**result,"readOnlyRootfsHashUnchanged":True,"syntheticOnly":True,"emulator":"qemu-tcg",
            "rootfsBuildVerified":True,"functionalBootMemoryMiB":memory_mib,"target128MiBGuestVerified":memory_mib==TARGET_MEMORY_MIB,"independentImageApprovalVerified":False}

if __name__=="__main__":
    try:
        need(sys.argv[1:]==["--run-fixed"],"invalid command")
        print(json.dumps(run(),sort_keys=True))
    except Exception as exc:
        # Only fixed diagnostics, never dump raw console or environment.
        print("Fixed developer guest boot failed: "+str(exc)[:500],file=sys.stderr)
        sys.exit(1)
