#!/usr/bin/env python3
"""Offline developer smoke rootfs construction. No mount, network, VM or source execution."""
import hashlib
import json
import os
import pathlib
import re
import stat
import subprocess
import sys
import tarfile
import tempfile

ROOT=pathlib.Path(__file__).resolve().parents[1]
SOURCE=ROOT/"infrastructure/developer/guest-smoke/init.c"
SMOKE=SOURCE.parent
SIZE=256*1024*1024
MAX_INPUT=160*1024*1024
ENV={"PATH":"/usr/sbin:/usr/bin:/sbin:/bin","LC_ALL":"C"}
HEX=re.compile(r"[a-f0-9]{64}\Z")
LIB=re.compile(r"(?:lib|lib64|usr/lib|usr/lib64)/(?:x86_64-linux-gnu/)?[A-Za-z0-9_.+-]{1,100}\.so(?:\.[A-Za-z0-9_.+-]+)?\Z")

def need(ok,msg):
    if not ok:
        raise RuntimeError(msg)

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f,"sha256").hexdigest()

def command(*args,timeout=60):
    try:
        return subprocess.run(args,check=True,timeout=timeout,env=ENV,stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE,stderr=subprocess.PIPE).stdout
    except subprocess.CalledProcessError as exc:
        # Expose bounded diagnostics for trusted local build tools, but never
        # print archive contents, raw subprocess environment or credentials.
        if args[0]=="/usr/bin/cc":
            raise RuntimeError("fixed guest compilation failed:\n"+
                               (exc.stderr or b"")[-4000:].decode("utf-8",errors="replace")) from exc
        raise

def extract_runtime(bundle,root,pin):
    need(HEX.fullmatch(pin) is not None,"independent runtime bundle pin required")
    info=bundle.lstat()
    need(stat.S_ISREG(info.st_mode) and info.st_nlink==1 and 0<info.st_size<=MAX_INPUT,
         "bounded regular runtime archive required")
    # Read once into a private bounded copy and hash those exact bytes.
    archive=root.parent/"runtime.tar"
    fd=os.open(bundle,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
    with os.fdopen(fd,"rb") as source,archive.open("xb") as dest:
        opened=os.fstat(source.fileno())
        need(stat.S_ISREG(opened.st_mode) and opened.st_size==info.st_size and
             (opened.st_dev,opened.st_ino)==(info.st_dev,info.st_ino),"runtime archive changed")
        total=0
        h=hashlib.sha256()
        while chunk:=source.read(1048576):
            total+=len(chunk)
            need(total<=MAX_INPUT,"runtime archive exceeds limit")
            h.update(chunk);dest.write(chunk)
        need(total==info.st_size and h.hexdigest()==pin,"runtime bundle pin mismatch")
    paths=set()
    total=0
    with tarfile.open(archive,"r:") as tar:
        for member in tar:
            name=member.name
            need(member.isfile() and not member.sparse and name not in paths and
                 (name=="usr/bin/node" or LIB.fullmatch(name)) and ".." not in name and
                 len(paths)<96 and 0<member.size<=MAX_INPUT,"unsupported runtime archive member")
            total+=member.size
            need(total<=MAX_INPUT,"runtime archive expanded size exceeds limit")
            target=root/name
            target.parent.mkdir(parents=True,exist_ok=True)
            with tar.extractfile(member) as src,target.open("xb") as dst:
                left=member.size
                while left:
                    chunk=src.read(min(left,1048576))
                    need(bool(chunk),"truncated runtime member")
                    dst.write(chunk);left-=len(chunk)
            target.chmod(0o555 if name=="usr/bin/node" or "ld-linux" in name else 0o444)
            paths.add(name)
    need("usr/bin/node" in paths,"Node binary missing")
    elf=command("/usr/bin/readelf","-h","-l",str(root/"usr/bin/node"))
    need(b"Advanced Micro Devices X86-64" in elf and b"ELF64" in elf,"expected x64 Node ELF")
    interp=re.search(rb"Requesting program interpreter: (/[^]\s]+)\]",elf)
    if interp:
        need(interp.group(1).decode("ascii")[1:] in paths,"dynamic loader missing")
    return sorted(paths)

def build(bundle,destination,pin):
    need(sys.platform=="linux" and os.uname().machine=="x86_64","Linux x64 builder required")
    need(destination.is_absolute() and destination.name=="developer-rootfs.ext4" and
         destination.parent.resolve()==destination.parent,"canonical fixed output path required")
    parent=destination.parent.lstat()
    need(stat.S_ISDIR(parent.st_mode) and parent.st_uid==os.getuid() and
         stat.S_IMODE(parent.st_mode)==0o700,"private owned output directory required")
    need(not os.path.lexists(destination),"image already exists")
    with tempfile.TemporaryDirectory(prefix="developer-image-",dir=destination.parent) as tmp:
        work=pathlib.Path(tmp);root=work/"tree";root.mkdir()
        paths=extract_runtime(bundle,root,pin)
        for directory in ("sbin","proc","dev","opt/eternyx-smoke"):
            (root/directory).mkdir(parents=True,exist_ok=True)
        binary=root/"sbin/init"
        command("/usr/bin/cc","-static","-Os","-Wall","-Wextra","-Werror",
                "-D_FORTIFY_SOURCE=2","-fstack-protector-strong","-Wl,-z,noexecstack",str(SOURCE),"-o",str(binary))
        binary.chmod(0o555)
        need(b"INTERP" not in command("/usr/bin/readelf","-l",str(binary)) and
             binary.stat().st_size<=8*1024*1024,"static bounded init required")
        paths.append("sbin/init")
        entries=[]
        for name in ("config.json","main.mjs","math.mjs"):
            data=(SMOKE/name).read_bytes()
            need(0<len(data)<=4096,"invalid fixed fixture")
            path="opt/eternyx-smoke/"+name
            (root/path).write_bytes(data);(root/path).chmod(0o444)
            paths.append(path);entries.append({"name":name,"content":data.decode("utf-8")})
        image=work/"rootfs.ext4"
        with image.open("xb") as f: f.truncate(SIZE)
        command("/usr/sbin/mke2fs","-q","-t","ext4","-F","-m","0","-E","root_owner=0:0","-d",str(root),str(image))
        command("/usr/sbin/e2fsck","-fn",str(image))
        # Verify all embedded files by dumping bytes, without mounting.
        # debugfs command paths contain no whitespace or shell syntax.
        need(re.fullmatch(r"[A-Za-z0-9_./-]+",str(work)) is not None,"unsafe debugfs work path")
        for name in paths:
            dumped=work/"extracted"
            command("/usr/sbin/debugfs","-R",f"dump /{name} {dumped}",str(image))
            need(dumped.is_file() and digest(dumped)==digest(root/name),"embedded file mismatch")
            dumped.unlink()
        image.chmod(0o444);image_hash=digest(image)
        os.link(image,destination)
        need(digest(destination)==image_hash,"published image changed")
        smoke_hash=hashlib.sha256(json.dumps(entries,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()
        return {"schema":"eternyx-developer-rootfs-build-v1","rootfsSha256":image_hash,
                "rootfsBytes":SIZE,"runtimeBundleSha256":pin,"smokeBundleSha256":smoke_hash,
                "embeddedFilesVerified":len(paths),"staticInitVerified":True,"filesystemConsistencyVerified":True,
                "imageBuilt":True,"nodeVersionInsideGuestVerified":False,"guestBootVerified":False,
                "guestIsolationVerified":False,"independentImageApprovalVerified":False,
                "executionAllowed":False,"budgetMicros":0,"productionCertified":False}

if __name__=="__main__":
    try:
        need(len(sys.argv)==4,"expected runtime.tar output/developer-rootfs.ext4 independent-runtime-sha256")
        print(json.dumps(build(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3]),sort_keys=True))
    except Exception:
        print("Developer rootfs build refused or failed; inspect private output before retry.",file=sys.stderr)
        sys.exit(1)
