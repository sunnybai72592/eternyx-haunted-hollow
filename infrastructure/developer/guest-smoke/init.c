/* Fixed PID1 for developer smoke only; never accepts guest job input. */
#define _GNU_SOURCE
#include <errno.h>
#include <grp.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/vfs.h>
#include <linux/magic.h>
#include <sys/stat.h>
#include <sys/reboot.h>
#include <sys/resource.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

static void emit(const char *msg) {
    size_t remaining=strlen(msg);
    while (remaining>0) {
        ssize_t written=write(STDOUT_FILENO,msg,remaining);
        if (written<0 && errno==EINTR) continue;
        if (written<=0) break;
        msg+=written;
        remaining-=(size_t)written;
    }
}
static void finish(int ok) {
    emit(ok?"ETERNYX_FIXED_NODE_SMOKE_PASS\n":"ETERNYX_FIXED_NODE_SMOKE_FAIL\n");
    (void)reboot(RB_POWER_OFF);
    for (;;) pause();
}
int main(void) {
    if (getpid()!=1 || geteuid()!=0) return 1;
    emit("ETERNYX_FIXED_INIT_STARTED\n");
    struct statfs fs;
    if ((statfs("/proc",&fs)!=0 || fs.f_type!=PROC_SUPER_MAGIC) &&
        mount("proc","/proc","proc",MS_NOSUID|MS_NODEV|MS_NOEXEC,NULL)!=0) {
        emit("ETERNYX_FIXED_MOUNT_FAILED\n");finish(0);
    }
    if ((statfs("/dev",&fs)!=0 || fs.f_type!=TMPFS_MAGIC) &&
        mount("devtmpfs","/dev","devtmpfs",MS_NOSUID|MS_NOEXEC,NULL)!=0) {
        emit("ETERNYX_FIXED_MOUNT_FAILED\n");finish(0);
    }
    struct stat device;
    if (stat("/dev/null",&device)!=0 || !S_ISCHR(device.st_mode) ||
        stat("/dev/urandom",&device)!=0 || !S_ISCHR(device.st_mode)) {
        emit("ETERNYX_FIXED_MOUNT_FAILED\n");finish(0);
    }
    emit("ETERNYX_FIXED_DEVICES_READY\n");
    pid_t child=fork();
    if (child<0) finish(0);
    if (child==0) {
        struct rlimit cpu={5,5}, files={64,64}, core={0,0};
        if (setrlimit(RLIMIT_CPU,&cpu)||setrlimit(RLIMIT_NOFILE,&files)||
            setrlimit(RLIMIT_CORE,&core)||setgroups(0,NULL)||setgid(65534)||
            setuid(65534)||chdir("/opt/eternyx-smoke")) _exit(126);
        char *const argv[]={"/usr/bin/node","/opt/eternyx-smoke/main.mjs",NULL};
        char *const envp[]={"PATH=/usr/bin","HOME=/nonexistent","LANG=C","UV_THREADPOOL_SIZE=1",NULL};
        emit("ETERNYX_FIXED_NODE_LAUNCH\n");
        execve(argv[0],argv,envp);
        emit("ETERNYX_FIXED_NODE_EXEC_FAILED\n");
        _exit(127);
    }
    int status=0;
    pid_t result;
    do { result=waitpid(child,&status,0); } while(result<0&&errno==EINTR);
    int ok=result==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0;
    if (!ok) emit("ETERNYX_FIXED_NODE_CHILD_FAILED\n");
    finish(ok);
    return 1;
}
