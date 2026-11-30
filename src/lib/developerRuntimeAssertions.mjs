// DOM assertions are observations of user-controlled preview code, not trusted evidence.
export const RUNTIME_ASSERTION_LIMIT=10;
const uuid=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/i.test(s);
export function runtimeAssertionRequest(session,id,element,kind,expected=""){
 if(!uuid(session)||!uuid(id)||typeof element!=="string"||!/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(element)||!["exists","text-equals"].includes(kind)||typeof expected!=="string"||expected.length>300)throw new Error("Enter a simple element ID and at most 300 expected characters.");
 return {type:"eternyx-runtime-assert-v1",session,id,element,kind,expected:kind==="exists"?"":expected};
}
export function acceptRuntimeAssertion(event,frame,session,id){
 if(!frame||!uuid(session)||!uuid(id)||event.source!==frame||event.origin!=="null")return null;
 const d=event.data;
 if(!d||d.type!=="eternyx-runtime-assert-result-v1"||d.session!==session||d.id!==id||!["passed","missing","text-mismatch","unavailable"].includes(d.status))return null;
 return d.status;
}
export function runtimeAssertionBootstrap(){
 return String.raw`
 let assertionCount=0;
 addEventListener("message",event=>{
   const d=event.data;
   if(event.source!==parent||!d||d.type!=="eternyx-runtime-assert-v1"||d.session!==session||typeof d.id!=="string"||!/^[a-f0-9-]{36}$/i.test(d.id)||typeof d.element!=="string"||!/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(d.element)||!["exists","text-equals"].includes(d.kind)||typeof d.expected!=="string"||d.expected.length>300||assertionCount>=10)return;
   assertionCount++;
   let status="unavailable";
   try{
     const node=document.getElementById(d.element);
     status=!node?"missing":d.kind==="exists"||node.textContent===d.expected?"passed":"text-mismatch";
   }catch{}
   try{send({type:"eternyx-runtime-assert-result-v1",session,id:d.id,status},"*");}catch{}
 });
`;
}
