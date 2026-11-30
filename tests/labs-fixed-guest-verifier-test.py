import importlib.util
import json
import pathlib
import socket
import subprocess
import time
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,ROOT/path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

m=load("runner","scripts/labs-runner-http-exercise.py")
fixture=load("exercise_tests","tests/labs-runner-http-exercise-test.py")
SESSION="123e4567-e89b-42d3-a456-426614174001"
GRANT="rx_"+"a"*64
JWT=".".join(["x"*32]*3)
NODE=r"""
import {Socket} from "node:net";
import assert from "node:assert/strict";
import {RangeAccessVerifier,STAGING_VERIFIER_URL} from "./infrastructure/cyber-range/ingress/server.mjs";
import {runFixedGuestVerifierBroker} from "./infrastructure/cyber-range/ingress/fixed-guest-verifier-broker.mjs";
const session="123e4567-e89b-42d3-a456-426614174001";
let checks=0;
const verifier=new RangeAccessVerifier(STAGING_VERIFIER_URL,"s".repeat(64),async(url,opts)=>{
 assert.equal(url,STAGING_VERIFIER_URL);assert.equal(opts.redirect,"error");
 assert.equal(opts.headers["x-range-proxy-token"],"s".repeat(64));
 const body=JSON.parse(opts.body);assert.equal(body.sessionId,session);
 assert.deepEqual(Object.keys(body).sort(),["accessToken","action","sessionId"]);
 checks++;
 const allowed=body.accessToken==="rx_"+"a".repeat(64)&&opts.headers["x-range-user-jwt"]===Array(3).fill("x".repeat(32)).join(".")&&checks<=3;
 return new Response(JSON.stringify({authorized:allowed}),{status:allowed?200:403,headers:{"content-type":"application/json","cache-control":"no-store"}});
});
await runFixedGuestVerifierBroker({socket:new Socket({fd:Number(process.argv[1]),readable:true,writable:true}),sessionId:session,verifier,lifetimeMs:10000});
"""
class PrivateVerifierTest(unittest.TestCase):
    def test_actual_python_node_socketpair_gateway_revocation(self):
        parent,child=socket.socketpair()
        with parent,child:
            proc=subprocess.Popen(["node","--input-type=module","-e",NODE,str(child.fileno())],
                cwd=ROOT,pass_fds=(child.fileno(),),stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
            child.close()
            calls=[]
            def exchange(path,payload,deadline):
                calls.append(payload)
                self.assertEqual(path,"fixture")
                self.assertEqual(payload,m.e.request("GET","/health"))
                self.assertNotIn(GRANT.encode(),payload)
                self.assertNotIn(JWT.encode(),payload)
                return fixture.response(0)
            try:
                gateway=m.fixed_guest_broker_gateway("fixture",lambda:None,parent,SESSION,time.monotonic()+10,exchange=exchange)
                self.assertEqual(gateway(SESSION,GRANT,JWT,"GET","/health"),fixture.response(0))
                # Third verification allows forwarding, fourth denies response.
                with self.assertRaises(m.FixedAccessDenied):
                    gateway(SESSION,GRANT,JWT,"GET","/health")
                with self.assertRaises(m.FixedAccessDenied):
                    gateway(SESSION,GRANT,JWT,"GET","/health")
                self.assertEqual(len(calls),2)
                with self.assertRaises(m.FixedAccessDenied):
                    gateway("223e4567-e89b-42d3-a456-426614174001",GRANT,JWT,"GET","/health")
                self.assertEqual(len(calls),2)
            finally:
                parent.close()
                try:
                    _,err=proc.communicate(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.communicate()
                    self.fail("Private broker failed to close")
                self.assertEqual(proc.returncode,0,err.decode()[:500])

    def test_mismatched_response_poisoned_connection(self):
        a,b=socket.socketpair()
        with a,b:
            verifier=m.broker.BrokerVerifier(a,SESSION,time.monotonic()+2)
            b.sendall(b"[2,true]\n")
            self.assertFalse(verifier(SESSION,GRANT,JWT))
            self.assertFalse(verifier(SESSION,GRANT,JWT))
            self.assertEqual(a.fileno(),-1)

    def test_non_boolean_and_trailing_frame_rejected(self):
        for frame in (b"[1,1]\n",b"[1,true]\n[2,true]\n",b"x"*129):
            a,b=socket.socketpair()
            with a,b:
                verifier=m.broker.BrokerVerifier(a,SESSION,time.monotonic()+2)
                b.sendall(frame)
                self.assertFalse(verifier(SESSION,GRANT,JWT))
                self.assertEqual(a.fileno(),-1)

    def test_disconnected_broker_is_denial(self):
        a,b=socket.socketpair()
        with a,b:
            verifier=m.broker.BrokerVerifier(a,SESSION,time.monotonic()+2)
            b.close()
            self.assertFalse(verifier(SESSION,GRANT,JWT))
            self.assertFalse(verifier(SESSION,GRANT,JWT))

if __name__=="__main__":
    unittest.main()
