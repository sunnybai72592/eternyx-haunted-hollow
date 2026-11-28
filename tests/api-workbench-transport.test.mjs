import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {readBoundedApiBody,executeApiWorkbenchRequest} from "../src/lib/apiWorkbenchTransport.mjs";
const request={url:"https://example.com/api",method:"GET",headers:[["Accept","application/json"]],body:""};
test("bounded stream distinguishes exact limit from overflow and decodes UTF-8 across chunks",async()=>{
  const bytes=new TextEncoder().encode("aéz");
  const stream=new ReadableStream({start(c){c.enqueue(bytes.slice(0,2));c.enqueue(bytes.slice(2));c.close();}});
  assert.deepEqual(await readBoundedApiBody(new Response(stream),4),{text:"aéz",truncated:false});
  assert.deepEqual(await readBoundedApiBody(new Response("abcde"),3),{text:"abc",truncated:true});
  await assert.rejects(readBoundedApiBody(new Response("x"),0),/byte limit/);
});
test("actual transport options refuse redirects and omit ambient credentials and referrer",async()=>{
  let tick=0;
  const result=await executeApiWorkbenchRequest(request,{now:()=>tick+=5,fetcher:async(url,opts)=>{
    assert.equal(url,request.url);assert.equal(opts.redirect,"error");assert.equal(opts.credentials,"omit");
    assert.equal(opts.referrerPolicy,"no-referrer");assert.equal(opts.mode,"cors");assert.equal(opts.cache,"no-store");
    assert.equal(opts.headers.get("accept"),"application/json");assert.equal(Object.hasOwn(opts,"body"),false);
    return new Response('{"ok":true}',{status:200,headers:{"content-type":"application/json"}});
  }});
  assert.equal(result.status,200);assert.equal(result.headerDurationMs,5);assert.equal(result.durationMs,10);
  assert.equal(JSON.parse(result.body).ok,true);
});
test("aborted request does not accept a late response; explicit write body is preserved",async()=>{
  const controller=new AbortController();
  await assert.rejects(executeApiWorkbenchRequest(request,{signal:controller.signal,fetcher:async()=>{controller.abort();return new Response("late")}}),{name:"AbortError"});
  let calls=0;
  await assert.rejects(executeApiWorkbenchRequest(request,{signal:controller.signal,fetcher:async()=>{calls++;return new Response("x")}}),{name:"AbortError"});
  assert.equal(calls,0);
  await executeApiWorkbenchRequest({...request,method:"POST",body:"{\"x\":1}"},{fetcher:async(_url,opts)=>{assert.equal(opts.body,'{"x":1}');return new Response("ok");}});
});
test("response size cap and stale-safe workbench wiring remain enforced",async()=>{
  const result=await executeApiWorkbenchRequest(request,{fetcher:async()=>new Response("x".repeat(1_000_001))});
  assert.equal(result.body.length,1_000_000);assert.equal(result.truncated,true);
  const view=readFileSync(new URL("../src/pages/ApiEngineeringWorkbench.tsx",import.meta.url),"utf8");
  assert.match(view,/if \(activeRequest\.current\) return/);
  assert.match(view,/activeRequest\.current\?\.abort\(\)/);
  assert.match(view,/window\.confirm\("Send "/);
  assert.match(view,/responseSignature !== draftSignature/);
  assert.match(view,/curlSignature !== draftSignature/);
  assert.match(view,/result && !responseStale \? runApiAssertions\(result, expectations\)/);
  assert.match(view,/disabled=\{!result\.body \|\| responseStale\}/);
  assert.doesNotMatch(view,/redirect:\s*"follow"/);
});

test("invalid UTF-8 replacement expansion cannot exceed the display byte budget",async()=>{
  const result=await executeApiWorkbenchRequest(request,{fetcher:async()=>new Response(new Uint8Array(500_000).fill(255))});
  assert.ok(new TextEncoder().encode(result.body).byteLength<=1_000_000);
  assert.equal(result.truncated,true);
});

test("browser acceptance requests real HTML and targets accessible response controls",()=>{
  const view=readFileSync(new URL("../src/pages/ApiEngineeringWorkbench.tsx",import.meta.url),"utf8");
  const browser=readFileSync(new URL("./browser/developer_project_lab_smoke.py",import.meta.url),"utf8");
  assert.match(view,/htmlFor="api-response-body"/);
  assert.match(view,/id="api-response-body"/);
  assert.match(view,/aria-label="Copy response body"/);
  assert.match(view,/aria-label="Copy cURL command"/);
  assert.match(browser,/#api-headers"\)\.fill\("Accept: text\/html"\)/);
  assert.match(browser,/with page\.expect_response\(/);
  assert.match(browser,/response\.status == 200/);
  assert.match(browser,/response_body\)\.to_have_value/);
  assert.match(browser,/expect\(copy_body\)\.to_be_enabled\(\)/);
  assert.match(browser,/expect\(copy_body\)\.to_be_disabled\(\)/);
  assert.doesNotMatch(browser,/name="Copy", exact=True\)\.last/);
});

test("browser HTML matchers serialize flags separately for JavaScript regex compatibility",()=>{
  const browser=readFileSync(new URL("./browser/developer_project_lab_smoke.py",import.meta.url),"utf8");
  const matchers=browser.match(/re\.compile\(r"<html\\b", re\.IGNORECASE\)/g);
  assert.equal(matchers?.length,2);
  assert.doesNotMatch(browser,/re\.compile\(r?["']\(\?[aiLmsux-]+\)/);
  const pattern=new RegExp("<html\\b","i");
  assert.ok(pattern.test("<!DOCTYPE html>\n<HTML lang=\"en\">"));
  assert.ok(!pattern.test("<htmlish>"));
  assert.ok(!pattern.test("(Empty response body)"));
});

 test("abort cancels a stalled response body even when transport ignores signal", async () => {
  const controller = new AbortController();
  let cancelled = false;
  let reading;
  const started = new Promise(resolve => { reading = resolve; });
  const body = new ReadableStream({pull(){ reading(); return new Promise(() => {}); }, cancel(){ cancelled = true; }});
  const response = new Response(body);
  const pending = executeApiWorkbenchRequest(request,{signal:controller.signal,fetcher:async()=>response});
  const rejected = assert.rejects(pending,{name:"AbortError"});
  await started;
  controller.abort();
  await rejected;
  assert.equal(cancelled,true);
  assert.equal(body.locked,false);
});
 test("pre-aborted bounded read cancels without acquiring a lock", async()=>{
  const controller=new AbortController();controller.abort();
  let cancelled=false;
  const body=new ReadableStream({cancel(){cancelled=true;}});
  await assert.rejects(readBoundedApiBody(new Response(body),10,controller.signal),{name:"AbortError"});
  assert.equal(cancelled,true);assert.equal(body.locked,false);
});
