import importlib.util
import os
import pathlib
import shutil
import sys
import tempfile
import time
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module
launcher=load("launcher","scripts/labs-isolated-verifier-launcher.py")
m=load("runner","scripts/labs-runner-http-exercise.py")
fixture=load("fixture","tests/labs-runner-http-exercise-test.py")
NODE=pathlib.Path(sys.argv.pop(1)).resolve(strict=True)
GRANT="rx_"+"a"*64
JWT=".".join(["x"*32]*3)

class IsolatedVerifierTest(unittest.TestCase):
    def test_composed_guest_diagnostic_reuses_actual_isolated_broker(self):
        calls=[]
        def exchange(path,payload,deadline):
            self.assertEqual(path,"fixture")
            self.assertEqual(payload,m.e.request("GET","/health"))
            calls.append(payload)
            return fixture.response(0)
        report=m.isolated_broker_guest_diagnostic("fixture",lambda:None,NODE,exchange=exchange)
        self.assertEqual(len(calls),2)
        self.assertEqual(report["isolatedBrokerGuestExchanges"],2)
        for key in ("isolatedBrokerGuestExchangeVerified","isolatedBrokerResponseRevocationVerified",
                    "isolatedBrokerCrossSessionDenied","isolatedBrokerNonAllowlistedRouteDenied",
                    "isolatedBrokerResourcesCleaned"):
            self.assertIs(report[key],True)
        self.assertIs(report["isolatedBrokerGuestCredentialsForwarded"],False)
        self.assertIs(report["isolatedBrokerRealAuthVerified"],False)

    def test_root_owned_copy_and_actual_unprivileged_networkless_broker(self):
        self.assertEqual(os.geteuid(),0)
        # Disposable root-owned copy; CI checkout is not a host trust anchor.
        with tempfile.TemporaryDirectory(prefix="eternyx-verifier-",dir="/var/lib") as tmp:
            root=pathlib.Path(tmp)
            root.chmod(0o755)
            for rel in launcher.FILES:
                dest=root/rel
                dest.parent.mkdir(parents=True,exist_ok=True,mode=0o755)
                shutil.copyfile(ROOT/rel,dest)
                dest.chmod(0o444)
            node=root/"node"
            shutil.copyfile(NODE,node)
            node.chmod(0o555)
            calls=[]
            def exchange(path,payload,deadline):
                self.assertEqual(path,"fixture")
                self.assertEqual(payload,m.e.request("GET","/health"))
                self.assertNotIn(GRANT.encode(),payload)
                self.assertNotIn(JWT.encode(),payload)
                calls.append(payload)
                return fixture.response(0)
            with launcher.isolated_rehearsal(root,node) as connection:
                gateway=m.fixed_guest_broker_gateway("fixture",lambda:None,connection,
                    launcher.SESSION,time.monotonic()+12,exchange=exchange)
                args=(launcher.SESSION,GRANT,JWT,"GET","/health")
                self.assertEqual(gateway(*args),fixture.response(0))
                with self.assertRaises(m.FixedAccessDenied):
                    gateway(*args)
                with self.assertRaises(m.FixedAccessDenied):
                    gateway(*args)
                self.assertEqual(len(calls),2)
            self.assertEqual(connection.fileno(),-1)
            # A writable source file must prevent launching the child.
            (root/launcher.ENTRY).chmod(0o666)
            with self.assertRaisesRegex(RuntimeError,"rehearsal refused"):
                with launcher.isolated_rehearsal(root,node):
                    self.fail("Unsafe broker source was accepted")

if __name__=="__main__":
    unittest.main()
