import {runtimeAssertionRequest,RUNTIME_ASSERTION_LIMIT} from "./developerRuntimeAssertions.mjs";
const states=["passed","missing","text-mismatch","unavailable","timeout","cancelled","not-run","unsupported-target","value-mismatch"];
export function validateRuntimeSuite(plan){
 if(!Array.isArray(plan)||!plan.length||plan.length>RUNTIME_ASSERTION_LIMIT)throw new Error("Add 1–10 runtime checks.");
 const dummy="12345678-1234-1234-1234-123456789abc";
 return plan.map(row=>{
  const checked=runtimeAssertionRequest(dummy,dummy,row.element,row.kind,row.expected);
  return {element:checked.element,kind:checked.kind,expected:checked.expected};
 });
}
export async function executeRuntimeSuite(plan,request,isCurrent,onProgress,stopOnFailure=false){
 const checks=validateRuntimeSuite(plan),results=[];
 for(const check of checks){
  if(!isCurrent())break;
  let status;
  try{status=await request(check);}catch{status="unavailable";}
  if(!isCurrent())break;
  if(!states.includes(status)||status==="not-run")status="unavailable";
  results.push({kind:check.kind,status});
  onProgress(results.slice());
  if(status==="cancelled"||stopOnFailure&&status!=="passed")break;
 }
 return results.concat(checks.slice(results.length).map(check=>({kind:check.kind,status:"not-run"})));
}
export function exportRuntimeSuiteReport(results){
 if(!Array.isArray(results)||!results.length||results.length>RUNTIME_ASSERTION_LIMIT||results.some(r=>!["exists","text-equals","click-button","set-text","value-equals"].includes(r.kind)||!states.includes(r.status)))throw new Error("No valid runtime results.");
 return JSON.stringify({schema:"eternyx-runtime-suite-v1",scope:"Untrusted local preview observations only",productionVerified:false,checks:results.map(({kind,status})=>({kind,status})),passed:results.filter(r=>r.status==="passed").length,notRun:results.filter(r=>r.status==="not-run").length},null,2);
}
