/* Fixed PID1 for developer smoke only; never accepts guest job input. */
#define _GNU_SOURCE
#include <errno.h>
#include <grp.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mount.h>
#include <sys/reboot.h>
#include <sys/resource.h>
#include <sys/types.h>
#include <sys/wait.h>
#include <unistd.h>

static void finish(int ok) {
    const char *msg=ok?"ETERNYX_FIXED_NODE_SMOKE_PASS\n":"ETERNYX_FIXED_NODE_SMOKE_FAIL\n";
    size_t remaining=strlen(msg);
    while (remaining>0) {
        ssize_t written=write(STDOUT_FILENO,msg,remaining);
        if (written<0 && errno==EINTR) continue;
        if (written<=0) break;
        msg+=written;
        remaining-=(size_t)written;
    }
    (void)reboot(RB_POWER_OFF);
    for (;;) pause();
}
int main(void) {
    if (getpid()!=1 || geteuid()!=0) return 1;
    if (mount("proc","/proc","proc",MS_NOSUID|MS_NODEV|MS_NOEXEC,NULL)!=0) finish(0);
    pid_t child=fork();
    if (child<0) finish(0);
    if (child==0) {
        struct rlimit cpu={5,5}, files={64,64}, core={0,0};
        if (setrlimit(RLIMIT_CPU,&cpu)||setrlimit(RLIMIT_NOFILE,&files)||
            setrlimit(RLIMIT_CORE,&core)||setgroups(0,NULL)||setgid(65534)||
            setuid(65534)||chdir("/opt/eternyx-smoke")) _exit(126);
        char *const argv[]={"/usr/bin/node","/opt/eternyx-smoke/main.mjs",NULL};
        char *const envp[]={"PATH=/usr/bin","HOME=/nonexistent","LANG=C","UV_THREADPOOL_SIZE=1",NULL};
        execve(argv[0],argv,envp);
        _exit(127);
    }
    int status=0;
    pid_t result;
    do { result=waitpid(child,&status,0); } while(result<0&&errno==EINTR);
    finish(result==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0);
    return 1;
}
