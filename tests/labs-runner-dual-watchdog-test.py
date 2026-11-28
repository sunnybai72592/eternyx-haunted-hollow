import importlib.util
import pathlib
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location("dual_watch",pathlib.Path(__file__).resolve().parents[1]/"scripts/labs-runner-dual-watchdog.py")
d=importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)

class DualWatchdogTest(unittest.TestCase):
    def test_exact_fixed_watchdog_profiles(self):
        self.assertEqual(d.PROFILES,((65534,120),(65533,180)))
        for uid,seconds in d.PROFILES:
            args=d.w.arm_command("ef-"+"a"*20,1,2,pathlib.Path("/var/lib/ef-abcdefgh"),seconds)
            self.assertIn("--on-active="+str(seconds)+"s",args)
            self.assertEqual(d.j.diagnostic_identity(uid),uid)
        for seconds in (0,119,121,181,True):
            with self.assertRaises(RuntimeError):
                d.w.arm_command("ef-"+"a"*20,1,2,pathlib.Path("/var/lib/ef-abcdefgh"),seconds)
    def test_survivor_between_independent_kills(self):
        a={"scope":"a","device":1,"inode":2,"killMonotonicNs":100}
        b={"scope":"b","device":1,"inode":3,"killMonotonicNs":200}
        self.assertTrue(d.validate_order(a,b,150))
        for t in (99,100,200,201):
            with self.assertRaises(RuntimeError):
                d.validate_order(a,b,t)
        for other in ({**b,"scope":"a"},{**b,"inode":2}):
            with self.assertRaises(RuntimeError):
                d.validate_order(a,other,150)
    def test_unowned_scope_cleanup_is_noop(self):
        scope=d.Scope(pathlib.Path("/var/lib/ef-abcdefgh"),{},0)
        with patch.object(d.w,"stop_units") as stop,patch.object(d.j,"empty_cgroup") as empty:
            scope.cleanup()
            stop.assert_not_called()
            empty.assert_not_called()
    def test_scope_profiles_distinct(self):
        a=d.Scope(pathlib.Path("/var/lib/ef-abcdefgh"),{},0)
        b=d.Scope(pathlib.Path("/var/lib/ef-ijklmnop"),{},1)
        self.assertNotEqual(a.name,b.name)
        self.assertNotEqual(a.unit,b.unit)
        self.assertNotEqual(a.path,b.path)
        self.assertNotEqual(a.uid,b.uid)
    def test_receipt_cannot_certify_wrong_deadline(self):
        a={"seconds":120,"armedMonotonicNs":0,"confirmedMonotonicNs":1}
        p={"crashMonotonicNs":2,"twoFreshChallenges":True}
        name="ef-"+"a"*20
        receipt={"scope":name,"device":1,"inode":2,"populatedBeforeKill":True,
                 "emptyAfterKill":True,"killMonotonicNs":120*10**9}
        self.assertEqual(d.w.verify_receipt(a,p,receipt,name,(1,2),3,120),120)
        with self.assertRaises(RuntimeError):
            d.w.verify_receipt(a,p,receipt,name,(1,2),3,180)

if __name__=="__main__":
    unittest.main()
