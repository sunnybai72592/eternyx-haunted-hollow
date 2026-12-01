#!/usr/bin/env node
import {runFixedWatchdogRehearsal} from "../infrastructure/developer/watchdog-rehearsal.mjs";
try{
 if(process.argv.length!==3||process.argv[2]!=="--run-fixed-probe")throw Error("Invalid command.");
 console.log(JSON.stringify(await runFixedWatchdogRehearsal(),null,2));
}catch{console.error("Fixed synthetic watchdog rehearsal refused or failed. Do not retry until operator review.");process.exitCode=1;}
