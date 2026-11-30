import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {previewConsoleBootstrap} from "../src/lib/developerPreviewConsole.mjs";
import {runtimeAssertionRequest,acceptRuntimeAssertion} from "../src/lib/developerRuntimeAssertions.mjs";
const session="12345678-1234-1234-1234-123456789abc",id="12345678-1234-1234-1234-123456789abd";
test("actual preview bridge observes DOM state and returns only bounded statuses",()=>{
 const messages=[],handlers={},noop=()=>{};
 const parent={postMessage:data=>messages.push(data)};
 const context={parent,document:{getElementById:key=>key==="result"?{textContent:"42"}:null},console:{log:noop,info:noop,warn:noop,error:noop,debug:noop},addEventListener:(kind,fn)=>handlers[kind]=fn};
 vm.runInNewContext(previewConsoleBootstrap(session),context);
 const request=runtimeAssertionRequest(session,id,"result","text-equals","42");
 handlers.message({source:{},data:request});
 handlers.message({source:parent,data:{...request,session:id}});
 assert.equal(messages.length,0);
 handlers.message({source:parent,data:request});
 handlers.message({source:parent,data:{...request,expected:"wrong"}});
 handlers.message({source:parent,data:{...request,element:"missing"}});
 assert.deepEqual(messages.map(m=>m.status),["passed","text-mismatch","missing"]);
 for(let i=0;i<20;i++)handlers.message({source:parent,data:request});
 assert.equal(messages.length,10);
 assert.ok(messages.every(m=>Object.keys(m).sort().join(",")==="id,session,status,type"));
});
test("host binds response to exact frame and request and rejects invalid input",()=>{
 const frame={},data={type:"eternyx-runtime-assert-result-v1",session,id,status:"passed"};
 const event={source:frame,origin:"null",data};
 assert.equal(acceptRuntimeAssertion(event,frame,session,id),"passed");
 assert.equal(acceptRuntimeAssertion(event,{},session,id),null);
 assert.equal(acceptRuntimeAssertion(event,frame,session,session),null);
 assert.equal(acceptRuntimeAssertion({...event,origin:"https://example.org"},frame,session,id),null);
 assert.throws(()=>runtimeAssertionRequest(session,id,"#bad","exists"));
 assert.throws(()=>runtimeAssertionRequest(session,id,"ok","text-equals","x".repeat(301)));
});

test("interaction bridge permits synthetic text entry and non-submit buttons only",()=>{
 const messages=[],handlers={},noop=()=>{},events=[];
 class Input{constructor(type="text"){this.type=type;this.readOnly=false;this._value="";}get value(){return this._value;}set value(v){this._value=v;}matches(){return false;}closest(){return null;}dispatchEvent(e){events.push(e.type);}}
 class Textarea extends Input{}
 class Button{constructor(type){this.type=type;this.clicks=0;}matches(){return false;}closest(){return null;}click(){this.clicks++;}}
 class SyntheticEvent{constructor(type){this.type=type;}}
 const input=new Input(),password=new Input("password"),button=new Button("button"),submit=new Button("submit");
 const nodes={input,password,button,submit};
 const parent={postMessage:data=>messages.push(data)};
 vm.runInNewContext(previewConsoleBootstrap(session),{parent,document:{getElementById:key=>nodes[key]},HTMLInputElement:Input,HTMLTextAreaElement:Textarea,HTMLButtonElement:Button,Event:SyntheticEvent,console:{log:noop,info:noop,warn:noop,error:noop,debug:noop},addEventListener:(kind,fn)=>handlers[kind]=fn});
 const run=(element,kind,expected="")=>{handlers.message({source:parent,data:runtimeAssertionRequest(session,id,element,kind,expected)});return messages.at(-1).status;};
 assert.equal(run("input","set-text","sample"),"passed");
 assert.deepEqual(events,["input","change"]);
 assert.equal(run("input","value-equals","sample"),"passed");
 assert.equal(run("input","value-equals","different"),"value-mismatch");
 assert.equal(run("password","set-text","sample"),"unsupported-target");
 assert.equal(password.value,"");
 assert.equal(run("button","click-button"),"passed");
 assert.equal(button.clicks,1);
 assert.equal(run("submit","click-button"),"unsupported-target");
 assert.equal(submit.clicks,0);
 assert.equal(acceptRuntimeAssertion({source:parent,origin:"null",data:messages.at(-1)},parent,session,id),"unsupported-target");
});
