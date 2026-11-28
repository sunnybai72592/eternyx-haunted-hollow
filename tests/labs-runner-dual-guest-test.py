import importlib.util
import pathlib
import unittest

spec=importlib.util.spec_from_file_location("dual",pathlib.Path(__file__).resolve().parents[1]/"scripts/labs-runner-dual-guest.py")
d=importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)

def fixture(n):
    return {"pid":n,"uid":d.IDS[n-1],"cgroup":(1,n),"root":(2,n),
        "socket":(3,n),"rootfs":(4,n),"mount":(5,n),"network":(6,n),
        "pidns":(7,n),"memoryCurrentBytes":268435456,"pidsCurrent":8}

class DualTest(unittest.TestCase):
    def test_fixed_headroom_and_aggregate_limits(self):
        x=d.capacity(3,3*1024**3,4*1024**3)
        self.assertEqual(x["sumCgroupMemoryCeilingsBytes"],1536*1024**2)
        self.assertEqual(x["configuredGuestVcpus"],2)
        self.assertEqual(x["configuredGuestMemoryMiB"],512)
        for args in ((2,3*1024**3,4*1024**3),(3,3*1024**3-1,4*1024**3),(3,3*1024**3,4*1024**3-1)):
            with self.assertRaises(RuntimeError):
                d.capacity(*args)
    def test_distinct_live_boundaries(self):
        result=d.verify_pair(fixture(1),fixture(2))
        self.assertEqual(result["simultaneousGuestsObserved"],2)
        self.assertEqual(result["sampledCombinedCgroupMemoryBytes"],512*1024**2)
    def test_every_shared_identity_refused(self):
        a,b=fixture(1),fixture(2)
        for key in ("pid","uid","cgroup","root","socket","rootfs","mount","network","pidns"):
            with self.subTest(key=key),self.assertRaises(RuntimeError):
                d.verify_pair(a,{**b,key:a[key]})
    def test_resource_limit_violation_rejected(self):
        for patch in ({"memoryCurrentBytes":805306369},{"pidsCurrent":65},{"pidsCurrent":0}):
            with self.assertRaises(RuntimeError):
                d.verify_pair(fixture(1),{**fixture(2),**patch})
    def test_alternate_identity_only_from_fixed_allowlist(self):
        for uid in (0,1000,65532,True,"65533"):
            with self.assertRaises(RuntimeError):
                d.j.diagnostic_identity(uid)
        self.assertEqual(d.j.diagnostic_identity(65533),65533)
    def test_alternate_identity_applied_to_jailer(self):
        cmd=d.j.invocation(pathlib.Path("/var/lib/ef-fixed"),d.j.CGROOT/"fixed","fixed",
            pathlib.Path("/run/netns/fixed"),uid=65533)
        self.assertEqual(cmd[cmd.index("--uid")+1],"65533")
        self.assertEqual(cmd[cmd.index("--gid")+1],"65533")
        self.assertIn("--no-api",cmd)

if __name__=="__main__":
    unittest.main()
