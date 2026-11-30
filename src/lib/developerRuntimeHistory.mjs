import {exportRuntimeSuiteReport} from "./developerRuntimeSuite.mjs";
export const RUNTIME_HISTORY_LIMIT=10;
const definitiveFailures=new Set(["missing","text-mismatch","unsupported-target","value-mismatch"]);
function safeChecks(results){
 const report=JSON.parse(exportRuntimeSuiteReport(results));
 if(report.checks.some(row=>row.status==="cancelled"))throw new Error("Cancelled suites cannot enter history.");
 return report.checks;
}
export function appendRuntimeHistory(history,results,durationMs,finishedAt){
 if(!Number.isSafeInteger(durationMs)||durationMs<0||durationMs>600000||!Number.isSafeInteger(finishedAt)||finishedAt<0)throw new Error("Invalid runtime timing.");
 const checks=safeChecks(results);
 if(history.length&&history[0].checks.map(row=>row.kind).join(",")!==checks.map(row=>row.kind).join(","))throw new Error("Runtime plan changed.");
 return [{checks,durationMs,finishedAt},...history].slice(0,RUNTIME_HISTORY_LIMIT);
}
export function summarizeRuntimeHistory(history){
 const latest=history[0],previous=history[1];
 let regressions=0,recoveries=0,comparable=0;
 if(latest&&previous&&latest.checks.length===previous.checks.length&&latest.checks.every((row,i)=>row.kind===previous.checks[i].kind)){
  latest.checks.forEach((row,i)=>{
   const before=previous.checks[i].status,after=row.status;
   if(!(before==="passed"||definitiveFailures.has(before))||!(after==="passed"||definitiveFailures.has(after)))return;
   comparable++;
   if(before==="passed"&&definitiveFailures.has(after))regressions++;
   if(definitiveFailures.has(before)&&after==="passed")recoveries++;
  });
 }
 const outcomes=history.flatMap(run=>run.checks).filter(row=>row.status==="passed"||definitiveFailures.has(row.status));
 return {runs:history.length,regressions,recoveries,comparable,passRate:outcomes.length?Math.round(100*outcomes.filter(row=>row.status==="passed").length/outcomes.length):null,definitiveOutcomes:outcomes.length};
}
