#!/usr/bin/env node
// Operator inspection only: no writes, downloads, workload launch or user code.
import {inspectDeveloperHost,inspectDeveloperProbe} from "../infrastructure/developer/host-inspection.mjs";
try{
 const args=process.argv.slice(2);
 let report;
 if(args.length===1&&args[0]==="--preflight")report=await inspectDeveloperHost();
 else if(args.length===2&&args[0]==="--inspect-probe")report=await inspectDeveloperProbe(args[1]);
 else throw Error("invalid-arguments");
 console.log(JSON.stringify(report,null,2));
 if(report.prerequisitesObserved===false)process.exitCode=1;
}catch{
 console.error("Developer host inspection refused or incomplete. No execution attempted.");
 process.exitCode=1;
}
