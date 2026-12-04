import importlib.util
import pathlib
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("boot",ROOT/"scripts/developer-fixed-guest-boot.py")
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
class FixedBootTest(unittest.TestCase):
    def test_fixed_emulator_arguments(self):
        args=b.boot_argv(pathlib.Path("/boot/kernel"),pathlib.Path("/boot/initrd"),pathlib.Path("/tmp/developer-rootfs.ext4"))
        self.assertEqual(args[0],"/usr/bin/qemu-system-x86_64")
        self.assertIn("q35,accel=tcg",args)
        self.assertEqual(args[args.index("-m")+1],"512M")
        self.assertIn("rootfstype=ext4",args[args.index("-append")+1])
        self.assertNotIn("rootwait",args[args.index("-append")+1])
        self.assertIn("file=/tmp/developer-rootfs.ext4,format=raw,if=none,id=rootfs,readonly=on",args)
        self.assertEqual(args[args.index("-nic")+1],"none")
        self.assertEqual(args[args.index("-monitor")+1],"none")
        with self.assertRaises(RuntimeError): b.boot_argv(pathlib.Path("/boot/kernel"),pathlib.Path("/boot/initrd"),pathlib.Path("/tmp/x,readonly=off"))
    def test_approval_profiles_are_exact_and_bounded(self):
        self.assertEqual(b.approved_memory(b.APPROVAL),512)
        self.assertEqual(b.approved_memory(b.TARGET_APPROVAL),128)
        for value in (None,"DENY","128","",b.TARGET_APPROVAL+" ",b.TARGET_APPROVAL.lower()):
            with self.assertRaises(RuntimeError): b.approved_memory(value)
        paths=tuple(map(pathlib.Path,("/boot/kernel","/boot/initrd","/tmp/rootfs.ext4")))
        baseline=b.boot_argv(*paths,512)
        target=b.boot_argv(*paths,128)
        baseline[baseline.index("-m")+1]="128M"
        baseline[baseline.index("-append")+1]+=" swiotlb=4096"
        self.assertEqual(target,baseline)
        self.assertNotIn("swiotlb=noforce",target[target.index("-append")+1])
        for memory in (0,127,129,256,1024,128.0,"128",True):
            with self.assertRaises(RuntimeError): b.boot_argv(*paths,memory)
    def test_receipt_only_accepts_actual_profile(self):
        result=b.verify_console(b.RESULT+b"\n"+b.PASS+b"\n"+b.POWER_DOWN+b"\n",0)
        for memory in (128,512):
            receipt=b.fixed_boot_receipt(result,memory)
            self.assertEqual(receipt["functionalBootMemoryMiB"],memory)
            self.assertEqual(receipt["target128MiBGuestVerified"],memory==128)
            for key in ("executionAllowed","firecrackerBootVerified","hardwareAcceptanceVerified","hostIsolationVerified","productionCertified","independentImageApprovalVerified"):
                self.assertFalse(receipt[key])
        with self.assertRaises(RuntimeError): b.fixed_boot_receipt({},128)
        with self.assertRaises(RuntimeError): b.fixed_boot_receipt(result,256)
    def test_exact_fixed_result_and_poweroff(self):
        raw=b.RESULT+b"\r\n"+b.PASS+b"\r\n[  10.0] "+b.POWER_DOWN+b"\r\n"
        result=b.verify_console(raw,0)
        self.assertTrue(result["fixedNodeGuestBootVerified"])
        for key in ("firecrackerBootVerified","hardwareAcceptanceVerified","hostIsolationVerified","executionAllowed","productionCertified"): self.assertFalse(result[key])
        for output,code in [(raw,1),(b.PASS,0),(raw+b.PASS+b"\n",0),(raw+b.FAIL+b"\n",0),(b.PASS+b"\n"+b.RESULT,0),(raw+b"Kernel panic",0),(raw+b"ETERNYX_FIXED_EARLY_INIT_FAILED",0),(b.RESULT+b"\n"+b.PASS+b"\n",0),(raw+b"reboot: Restarting system",0),(b"x"*(b.MAX_CONSOLE+1),0)]:
            with self.assertRaises(RuntimeError): b.verify_console(output,code)
    def test_diagnostics_are_fixed_vocabulary_only(self):
        result=b.console_diagnostics(b"private raw line\nLinux version 6\nETERNYX_FIXED_INIT_STARTED\n")
        self.assertTrue(result["kernel_started"])
        self.assertTrue(result["pid1_started"])
        self.assertFalse(result["node_result"])
        self.assertNotIn("private",str(result))
        self.assertNotIn("Linux version",str(result))
if __name__=="__main__": unittest.main()
