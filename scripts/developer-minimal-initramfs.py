#!/usr/bin/env python3
"""Minimal fixed-guest initramfs for the disposable 128 MiB diagnostic only."""
import gzip
import os
import pathlib
import re
import stat
import subprocess
import sys

MAX_EXPANDED=16*1024*1024
MAX_COMPRESSED=8*1024*1024
MAX_MODULES=32
DRIVERS=("virtio_pci","virtio_blk","ext4")
ENV={"PATH":"/usr/sbin:/usr/bin:/sbin:/bin","LC_ALL":"C"}
BUSYBOX=pathlib.Path("/usr/bin/busybox")
OUTPUT=pathlib.Path("/tmp/eternyx-developer-fixed-initrd.img")
MODULE=re.compile(r"[A-Za-z0-9_.+-]+\.ko(?:\.(?:xz|zst|gz))?\Z")

def need(ok,msg):
    if not ok: raise RuntimeError(msg)

def command(*args):
    return subprocess.run(args,env=ENV,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE,check=True,timeout=30).stdout

def dependency_paths(lines,root):
    paths=[]
    for line in lines.splitlines():
        fields=line.split()
        if not fields: continue
        if len(fields)==2 and fields[0]=="builtin":
            need(re.fullmatch(r"[A-Za-z0-9_./+-]+",fields[1]) is not None,"invalid builtin module")
            continue
        need(len(fields)==2 and fields[0]=="insmod","unsupported module dependency directive")
        path=pathlib.Path(fields[1])
        need(path.is_absolute() and MODULE.fullmatch(path.name) is not None,"invalid module path")
        path=path.resolve(strict=True)
        need(path.is_relative_to(root) and path.is_file(),"module outside matching kernel tree")
        if path not in paths: paths.append(path)
    return paths

def module_bytes(path):
    need(0<path.stat().st_size<=MAX_EXPANDED,"module size refused")
    suffix=path.suffix
    if suffix in (".xz",".zst",".gz"):
        executable={".xz":"/usr/bin/xz",".zst":"/usr/bin/zstd",".gz":"/usr/bin/gzip"}[suffix]
        data=command(executable,"-dc","--",str(path))
    else: data=path.read_bytes()
    need(0<len(data)<=MAX_EXPANDED and data.startswith(b"\x7fELF"),"expected bounded ELF module")
    return data

def init_script(count):
    need(type(count) is int and 0<=count<=MAX_MODULES,"invalid module count")
    loads="".join(f'/bin/busybox insmod /modules/{i:02d}.ko || fail\n' for i in range(count))
    return ("""#!/bin/busybox sh
export PATH=/bin
fail() {
    echo ETERNYX_FIXED_EARLY_INIT_FAILED
    /bin/busybox poweroff -f
    exit 1
}
echo ETERNYX_FIXED_MINIMAL_INIT_STARTED
/bin/busybox mount -t devtmpfs -o nosuid,noexec devtmpfs /dev || fail
"""+loads+"""i=0
while [ ! -b /dev/vda ]; do
    [ "$i" -lt 10 ] || fail
    /bin/busybox sleep 1
    i=$((i+1))
done
/bin/busybox mount -t ext4 -o ro /dev/vda /newroot || fail
echo 'Mounted root (fixed minimal initramfs)'
/bin/busybox mount -o move /dev /newroot/dev || fail
exec /bin/busybox switch_root /newroot /sbin/init
""").encode("ascii")

def newc(entries):
    out=bytearray()
    def add(name,mode,data,major=0,minor=0):
        name_bytes=name.encode("ascii")+b"\0"
        fields=(len(out)+1,mode,0,0,2 if stat.S_ISDIR(mode) else 1,0,len(data),
                0,0,major,minor,len(name_bytes),0)
        out.extend(b"070701"+b"".join(f"{v:08x}".encode("ascii") for v in fields))
        out.extend(name_bytes);out.extend(b"\0"*((-len(out))%4))
        out.extend(data);out.extend(b"\0"*((-len(out))%4))
        need(len(out)<=MAX_EXPANDED,"expanded initramfs exceeds bound")
    for entry in entries: add(*entry)
    add("TRAILER!!!",0,b"")
    return bytes(out)

def archive(busybox,modules):
    need(isinstance(busybox,bytes) and busybox.startswith(b"\x7fELF"),"expected static BusyBox ELF")
    need(len(modules)<=MAX_MODULES,"too many boot modules")
    dirs=[(name,stat.S_IFDIR|0o755,b"") for name in ("bin","dev","modules","newroot")]
    files=[("bin/busybox",stat.S_IFREG|0o555,busybox),
           ("init",stat.S_IFREG|0o555,init_script(len(modules))),
           ("dev/console",stat.S_IFCHR|0o600,b"",5,1)]
    for i,data in enumerate(modules):
        need(isinstance(data,bytes) and data.startswith(b"\x7fELF"),"invalid boot module")
        files.append((f"modules/{i:02d}.ko",stat.S_IFREG|0o444,data))
    raw=newc(dirs+files)
    compressed=gzip.compress(raw,compresslevel=6,mtime=0)
    need(0<len(compressed)<=MAX_COMPRESSED,"compressed initramfs exceeds bound")
    return compressed,len(raw)

def build():
    need(sys.platform=="linux" and os.uname().machine=="x86_64" and os.geteuid()!=0 and
         os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("GITHUB_REF")=="refs/heads/main" and
         os.environ.get("GITHUB_EVENT_NAME")=="workflow_dispatch" and
         os.environ.get("ETERNYX_FIXED_NODE_BOOT_APPROVAL")=="I_APPROVE_ONE_EPHEMERAL_FIXED_NODE_GUEST_128MIB" and
         "ETERNYX_DEVELOPER_REMOTE_EXECUTION" not in os.environ,"explicit target workflow approval required")
    release=os.uname().release
    need(re.fullmatch(r"[A-Za-z0-9_.+-]+",release) is not None,"unsupported kernel release")
    root=pathlib.Path("/lib/modules",release).resolve(strict=True)
    need(BUSYBOX.is_file() and BUSYBOX.stat().st_size<=4*1024*1024,"bounded BusyBox required")
    need(b"INTERP" not in command("/usr/bin/readelf","-l",str(BUSYBOX)),"static BusyBox required")
    applets=set(command(str(BUSYBOX),"--list").decode("ascii").splitlines())
    need({"sh","mount","insmod","sleep","switch_root","poweroff"}<=applets,"required boot applets unavailable")
    paths=[]
    for driver in DRIVERS:
        lines=command("/usr/sbin/modprobe","--set-version",release,"--ignore-install","--show-depends",driver).decode("ascii")
        need(bool(lines.strip()),"required boot driver missing")
        for path in dependency_paths(lines,root):
            if path not in paths: paths.append(path)
    need(len(paths)<=MAX_MODULES,"boot dependency closure exceeds bound")
    compressed,expanded=archive(BUSYBOX.read_bytes(),[module_bytes(p) for p in paths])
    # Publish in a private directory; the workflow installs it root-owned read-only.
    destination=pathlib.Path(sys.argv[1])
    need(destination.is_absolute() and destination.name=="minimal-initrd.img" and
         destination.parent.stat().st_uid==os.getuid() and
         stat.S_IMODE(destination.parent.stat().st_mode)==0o700,"private output required")
    with destination.open("xb") as out: out.write(compressed)
    print(f"Minimal fixed initramfs: {len(compressed)} compressed bytes, {expanded} expanded bytes, {len(paths)} modules")

if __name__=="__main__":
    try:
        need(len(sys.argv)==2,"expected private output path")
        build()
    except Exception as exc:
        print("Minimal fixed initramfs refused: "+str(exc)[:200],file=sys.stderr)
        sys.exit(1)
