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
/* Only the fixed, host-selected kernel token enables the small Node profile. */
static int low_memory_profile(void) {
    char line[4096];
    FILE *fp=fopen("/proc/cmdline","r");
    if (!fp) return -1;
    int ok=fgets(line,sizeof(line),fp)!=NULL && strchr(line,'\n')!=NULL;
    fclose(fp);
    if (!ok) return -1;
    unsigned matches=0;
    char *save=NULL;
    for (char *word=strtok_r(line," \t\r\n",&save);word;word=strtok_r(NULL," \t\r\n",&save)) {
        if (!strncmp(word,"eternyx_fixed_lowmem=",21)) {
            if (strcmp(word,"eternyx_fixed_lowmem=1")) return -1;
            matches++;
        }
    }
    return matches>1 ? -1 : (int)matches;
}
static void report_number(const char *label, long value) {
    char line[96];
    int n=snprintf(line,sizeof(line),"%s%ld\n",label,value);
    if (n>0 && (size_t)n<sizeof(line)) emit(line);
}
static void report_available_memory(void) {
    FILE *fp=fopen("/proc/meminfo","r");
    if (!fp) return;
    char line[256];
    long kib=0;
    while (fgets(line,sizeof(line),fp)) {
        if (sscanf(line,"MemAvailable: %ld kB",&kib)==1) {
            if (kib>=0 && kib<=1048576) report_number("ETERNYX_FIXED_MEM_AVAILABLE_KIB=",kib);
            break;
        }
    }
    fclose(fp);
}
/* Kernel OOM event counter is independent of console log wording. */
static long oom_kill_count(void) {
    FILE *fp=fopen("/proc/vmstat","r");
    if (!fp) return -1;
    char line[256];
    long value=-1;
    while (fgets(line,sizeof(line),fp)) {
        if (sscanf(line,"oom_kill %ld",&value)==1) break;
    }
    fclose(fp);
    return value>=0 && value<=1048576 ? value : -1;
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
    int lowmem=low_memory_profile();
    if (lowmem<0) { emit("ETERNYX_FIXED_PROFILE_FAILED\n");finish(0); }
    if (lowmem) emit("ETERNYX_FIXED_LOWMEM_NODE_PROFILE\n");
    report_available_memory();
    long oom_before=oom_kill_count();
    pid_t child=fork();
    if (child<0) finish(0);
    if (child==0) {
        struct rlimit cpu={5,5}, files={64,64}, core={0,0};
        if (setrlimit(RLIMIT_CPU,&cpu)||setrlimit(RLIMIT_NOFILE,&files)||
            setrlimit(RLIMIT_CORE,&core)||setgroups(0,NULL)||setgid(65534)||
            setuid(65534)||chdir("/opt/eternyx-smoke")) _exit(126);
        char *const baseline_argv[]={"/usr/bin/node","/opt/eternyx-smoke/main.mjs",NULL};
        char *const lowmem_argv[]={"/usr/bin/node","--jitless","--lite-mode","--max-old-space-size=16",
            "--max-semi-space-size=1","--v8-pool-size=1","/opt/eternyx-smoke/main.mjs",NULL};
        char *const *argv=lowmem?lowmem_argv:baseline_argv;
        char *const envp[]={"PATH=/usr/bin","HOME=/nonexistent","LANG=C","UV_THREADPOOL_SIZE=1",NULL};
        emit("ETERNYX_FIXED_NODE_LAUNCH\n");
        execve(argv[0],argv,envp);
        emit("ETERNYX_FIXED_NODE_EXEC_FAILED\n");
        _exit(127);
    }
    int status=0;
    pid_t result;
    struct rusage usage={0};
    do { result=wait4(child,&status,0,&usage); } while(result<0&&errno==EINTR);
    if (result==child) {
        long cpu_ms=(long)usage.ru_utime.tv_sec*1000L+usage.ru_utime.tv_usec/1000L+
                    (long)usage.ru_stime.tv_sec*1000L+usage.ru_stime.tv_usec/1000L;
        if (cpu_ms>=0 && cpu_ms<=90000) report_number("ETERNYX_FIXED_CHILD_CPU_MS=",cpu_ms);
        long oom_after=oom_kill_count();
        if (oom_before>=0 && oom_after>=oom_before)
            report_number("ETERNYX_FIXED_GUEST_OOM_KILL_DELTA=",oom_after-oom_before);
        if (WIFEXITED(status)) report_number("ETERNYX_FIXED_CHILD_EXIT=",WEXITSTATUS(status));
        if (WIFSIGNALED(status)) report_number("ETERNYX_FIXED_CHILD_SIGNAL=",WTERMSIG(status));
        if (usage.ru_maxrss>=0 && usage.ru_maxrss<=1048576)
            report_number("ETERNYX_FIXED_CHILD_MAXRSS_KIB=",usage.ru_maxrss);
    }
    int ok=result==child&&WIFEXITED(status)&&WEXITSTATUS(status)==0;
    if (!ok) emit("ETERNYX_FIXED_NODE_CHILD_FAILED\n");
    finish(ok);
    return 1;
}
