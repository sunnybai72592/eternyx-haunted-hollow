#!/usr/bin/env node
// Offline stdin verifier only. Never executes, installs, uploads or starts jobs.
import {HOSTED_JOB_MAX_BYTES,reviewHostedDeveloperJob} from "../src/lib/developerHostedJob.mjs";
try{
 if(process.argv.length!==3||process.argv[2]!=="--review-stdin")throw Error("invalid-command");
 const chunks=[];let size=0;
 for await(const chunk of process.stdin){
  const data=Buffer.from(chunk);size+=data.length;
  if(size>HOSTED_JOB_MAX_BYTES)throw Error("packet-too-large");
  chunks.push(data);
 }
 const raw=new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks));
 const report=await reviewHostedDeveloperJob(raw);
 process.stdout.write(JSON.stringify(report,null,2)+"\n");
}catch{
 process.stderr.write("Hosted job review refused: invalid, oversized or altered packet. No execution attempted.\n");
 process.exitCode=1;
}
