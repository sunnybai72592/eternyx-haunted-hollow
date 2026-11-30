// DOM assertions are observations of user-controlled preview code, not trusted evidence.
export const RUNTIME_ASSERTION_LIMIT=10;
const uuid=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/i.test(s);
export function runtimeAssertionRequest(session,id,element,kind,expected=""){
 if(!uuid(session)||!uuid(id)||typeof element!=="string"||!/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(element)||!["exists","text-equals","click-button","set-text","value-equals"].includes(kind)||typeof expected!=="string"||expected.length>300)throw new Error("Enter a simple element ID and at most 300 expected characters.");
 return {type:"eternyx-runtime-assert-v1",session,id,element,kind,expected:["exists","click-button"].includes(kind)?"":expected};
}
export function acceptRuntimeAssertion(event,frame,session,id){
 if(!frame||!uuid(session)||!uuid(id)||event.source!==frame||event.origin!=="null")return null;
 const d=event.data;
 if(!d||d.type!=="eternyx-runtime-assert-result-v1"||d.session!==session||d.id!==id||!["passed","missing","text-mismatch","unavailable","unsupported-target","value-mismatch"].includes(d.status))return null;
 return d.status;
}
export function runtimeAssertionBootstrap(){
 return String.raw`
 let assertionCount=0;
 addEventListener("message",event=>{
   const d=event.data;
   if(event.source!==parent||!d||d.type!=="eternyx-runtime-assert-v1"||d.session!==session||typeof d.id!=="string"||!/^[a-f0-9-]{36}$/i.test(d.id)||typeof d.element!=="string"||!/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(d.element)||!["exists","text-equals","click-button","set-text","value-equals"].includes(d.kind)||typeof d.expected!=="string"||d.expected.length>300||assertionCount>=10)return;
   assertionCount++;
   let status="unavailable";
   try{
     const node=document.getElementById(d.element);
     if(!node)status="missing";
     else if(d.kind==="exists")status="passed";
     else if(d.kind==="text-equals")status=node.textContent===d.expected?"passed":"text-mismatch";
     else if(d.kind==="click-button"){
       // Only explicit non-submitting HTML buttons. Never click links, submit
       // controls or arbitrary elements through the testing bridge.
       if(!(node instanceof HTMLButtonElement)||node.type!=="button"||node.matches(":disabled")||node.closest("[inert]"))status="unsupported-target";
       else{node.click();status="passed";}
     }else{
       // No password, file, hidden, numeric, or other specialized inputs.
       const textInput=node instanceof HTMLInputElement&&node.type==="text";
       const textarea=node instanceof HTMLTextAreaElement;
       if(!textInput&&!textarea||node.matches(":disabled")||node.closest("[inert]")||(d.kind==="set-text"&&node.readOnly))status="unsupported-target";
       else if(d.kind==="value-equals")status=node.value===d.expected?"passed":"value-mismatch";
       else{
         const prototype=textInput?HTMLInputElement.prototype:HTMLTextAreaElement.prototype;
         Object.getOwnPropertyDescriptor(prototype,"value").set.call(node,d.expected);
         node.dispatchEvent(new Event("input",{bubbles:true}));
         node.dispatchEvent(new Event("change",{bubbles:true}));
         status=node.value===d.expected?"passed":"value-mismatch";
       }
     }
   }catch{}
   try{send({type:"eternyx-runtime-assert-result-v1",session,id:d.id,status},"*");}catch{}
 });
`;
}
