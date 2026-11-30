import {createClient} from "@supabase/supabase-js";
import {mkdirSync,rmSync,writeFileSync,renameSync} from "node:fs";
import {config,journey} from "./educationHostedLms.mjs";
const path="test-results/education-hosted-lms.json";
try{
 rmSync(path,{force:true});rmSync(path+".tmp",{force:true});mkdirSync("test-results",{recursive:true});
 const c=config(process.env);
 const provenance={source_sha:process.env.GITHUB_SHA,github_run_id:process.env.GITHUB_RUN_ID,github_run_attempt:process.env.GITHUB_RUN_ATTEMPT};
 const persist=r=>{writeFileSync(path+".tmp",JSON.stringify({...r,...provenance},null,2)+"\n",{mode:0o600});renameSync(path+".tmp",path);};
 const report=await journey(c,()=>createClient(c.url,c.publishableKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,redirect:"error",signal:AbortSignal.timeout(15000)})}}),persist);
 if(report.outcome!=="passed")process.exitCode=1;
 console.log("LMS hosted acceptance "+report.outcome+"; no production approval.");
}catch{console.error("LMS acceptance blocked; inspect sanitized evidence and staging before another dispatch.");process.exitCode=1;}
finally{rmSync(path+".tmp",{force:true});}
