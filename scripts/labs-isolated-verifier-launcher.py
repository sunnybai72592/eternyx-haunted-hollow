"""Root-only, networkless, synthetic verifier process rehearsal.

Not a production launcher. No live secret, public listener or hosted mode.
The caller owns the parent socket and must close this context.
"""
import contextlib
import os
import pathlib
import socket
import stat
import subprocess
import shutil
import tempfile

UID=22003
GID=22003
ENTRY="infrastructure/cyber-range/ingress/fixed-guest-verifier-rehearsal.mjs"
FILES=(ENTRY,
       "infrastructure/cyber-range/ingress/fixed-guest-verifier-broker.mjs",
       "infrastructure/cyber-range/ingress/server.mjs",
       "infrastructure/cyber-range/ingress/runtime-fenced-verifier.mjs",
       "supabase/functions/_shared/ctf-range-access-contract.mjs",
       "supabase/functions/_shared/ctf-range-worker-contract.mjs")
SESSION="123e4567-e89b-42d3-a456-426614174001"

def require(ok):
    if not ok:
        raise RuntimeError("Isolated verifier rehearsal refused")

def trusted(path, directory=False):
    require(path.is_absolute())
    for p in (path,*path.parents):
        info=p.lstat()
        require(info.st_uid==0 and not info.st_mode&0o022)
        if p==path and not directory:
            require(stat.S_ISREG(info.st_mode))
        else:
            require(stat.S_ISDIR(info.st_mode))

@contextlib.contextmanager
def isolated_rehearsal(root,node,*,runtime_fenced=False):
    require(type(runtime_fenced) is bool)
    require(os.geteuid()==0 and isinstance(root,pathlib.Path) and isinstance(node,pathlib.Path))
    trusted(root,True)
    trusted(node)
    for name in FILES:
        trusted(root/name)
    for tool in ("/usr/bin/unshare","/usr/bin/setpriv"):
        trusted(pathlib.Path(tool))
    # Only a fresh synthetic token, never a live environment secret.
    # Child receives the read-only pipe and the connected socket, no
    # other inherited descriptor. Neither token nor credentials in argv/env.
    import secrets
    secret=secrets.token_hex(32).encode("ascii")
    parent,child=socket.socketpair(socket.AF_UNIX,socket.SOCK_STREAM)
    rd,wr=os.pipe2(os.O_CLOEXEC)
    proc=None
    try:
        require(os.write(wr,secret)==64)
        os.close(wr)
        wr=-1
        proc=subprocess.Popen(
            ["/usr/bin/unshare","--net","--","/usr/bin/setpriv",
             "--reuid",str(UID),"--regid",str(GID),"--clear-groups",
             "--no-new-privs","--inh-caps=-all","--ambient-caps=-all","--bounding-set=-all",
             str(node),str(root/ENTRY),str(child.fileno()),str(rd)]+(["--runtime-fenced"] if runtime_fenced else []),
            cwd=root,env={"PATH":"/usr/bin:/bin","LANG":"C"},
            stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
            close_fds=True,pass_fds=(child.fileno(),rd),start_new_session=True)
        child.close()
        os.close(rd)
        rd=-1
        yield parent
    finally:
        parent.close()
        child.close()
        for fd in (rd,wr):
            if fd>=0:
                os.close(fd)
        if proc is not None:
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)
                raise RuntimeError("Isolated verifier failed to exit")
            require(proc.returncode==0)

@contextlib.contextmanager
def prepare_disposable_rehearsal(source,node):
    """CI-only copy of reviewed checkout inputs, not a host provenance claim."""
    require(os.geteuid()==0 and isinstance(source,pathlib.Path) and isinstance(node,pathlib.Path))
    require(source.is_absolute() and node.is_absolute())
    with tempfile.TemporaryDirectory(prefix="eternyx-verifier-",dir="/var/lib") as tmp:
        root=pathlib.Path(tmp)
        root.chmod(0o755)
        for rel in FILES:
            dest=root/rel
            dest.parent.mkdir(parents=True,exist_ok=True,mode=0o755)
            shutil.copyfile(source/rel,dest)
            dest.chmod(0o444)
        executable=root/"node"
        shutil.copyfile(node,executable)
        executable.chmod(0o555)
        yield root,executable
