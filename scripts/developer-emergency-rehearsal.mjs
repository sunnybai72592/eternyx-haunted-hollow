#!/usr/bin/env node
import {runFixedEmergencyRehearsal} from "../infrastructure/developer/watchdog-rehearsal.mjs";
try{
 if(process.argv.length!==3||process.argv[2]!=="--run-fixed-emergency-probe")throw Error("Invalid command.");
 console.log(JSON.stringify(await runFixedEmergencyRehearsal(),null,2));
}catch{console.error("Fixed synthetic emergency-stop rehearsal refused or failed. Do not retry until operator review.");process.exitCode=1;}
