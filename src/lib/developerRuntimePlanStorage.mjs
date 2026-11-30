import {runtimeAssertionRequest,RUNTIME_ASSERTION_LIMIT} from "./developerRuntimeAssertions.mjs";
export const RUNTIME_PLAN_STORAGE="eternyx:developer-runtime-plans:v1";
const MAX_PLANS=5;
const dummy="12345678-1234-1234-1234-123456789abc";
const validId=id=>typeof id==="string"&&/^[a-z0-9-]{1,64}$/i.test(id);
export const runtimeStepNeedsValue=kind=>["text-equals","set-text","value-equals"].includes(kind);
function projectId(id){if(!validId(id))throw new Error("Invalid project ID.");return id;}
function skeleton(steps){
 if(!Array.isArray(steps)||!steps.length||steps.length>RUNTIME_ASSERTION_LIMIT)throw new Error("Add 1–10 runtime steps.");
 return steps.map(step=>{
  if(!step||typeof step!=="object")throw new Error("Invalid runtime step.");
  const checked=runtimeAssertionRequest(dummy,dummy,step.element,step.kind,"");
  return {element:checked.element,kind:checked.kind};
 });
}
export function readRuntimePlans(raw){
 if(typeof raw!=="string"||raw.length>12000)throw new Error("Invalid saved runtime plans.");
 const data=JSON.parse(raw);
 if(!Array.isArray(data)||data.length>MAX_PLANS)throw new Error("Invalid saved runtime plans.");
 const seen=new Set();
 return data.map(row=>{
  const id=projectId(row?.projectId);
  if(seen.has(id)||typeof row.stopOnFailure!=="boolean")throw new Error("Invalid saved runtime plan.");
  seen.add(id);
  return {projectId:id,stopOnFailure:row.stopOnFailure,steps:skeleton(row.steps)};
 });
}
export function saveRuntimePlan(raw,id,steps,stopOnFailure){
 const existing=readRuntimePlans(raw),key=projectId(id);
 if(typeof stopOnFailure!=="boolean")throw new Error("Invalid suite setting.");
 const next=existing.filter(row=>row.projectId!==key);
 if(next.length>=MAX_PLANS)throw new Error("Five saved runtime plans already exist. Delete one first.");
 return JSON.stringify([...next,{projectId:key,stopOnFailure,steps:skeleton(steps)}]);
}
export function loadRuntimePlan(raw,id){
 const row=readRuntimePlans(raw).find(item=>item.projectId===projectId(id));
 return row?{stopOnFailure:row.stopOnFailure,steps:row.steps.map(step=>({...step,expected:runtimeStepNeedsValue(step.kind)?null:""}))}:null;
}
export function deleteRuntimePlan(raw,id){
 return JSON.stringify(readRuntimePlans(raw).filter(row=>row.projectId!==projectId(id)));
}
