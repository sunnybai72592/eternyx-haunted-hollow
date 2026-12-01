#!/usr/bin/env node
// Local artifact review only. Never installs or boots a guest.
import {readFile,lstat} from "node:fs/promises";
import {join} from "node:path";
import {verifyDeveloperGuestArtifacts} from "../infrastructure/developer/guest-preparation.mjs";
try{
 const args=process.argv.slice(2);
 if(args.length!==4||args[0]!=="--verify"||!/^[a-f0-9]{64}$/.test(args[3]))throw Error("Invalid arguments.");
 const [,directory,manifestPath,trustedManifestSha256]=args;
 const st=await lstat(manifestPath);
 if(!st.isFile()||st.isSymbolicLink()||st.size>4096)throw Error("Invalid manifest file.");
 const raw=await readFile(manifestPath,"utf8");
 if(raw.length>4096)throw Error("Manifest too large.");
 const smokeEntries=await Promise.all(["config.json","main.mjs","math.mjs"].map(async name=>({name,content:await readFile(new URL("../infrastructure/developer/guest-smoke/"+name,import.meta.url),"utf8")})));
 console.log(JSON.stringify(await verifyDeveloperGuestArtifacts({directory,manifest:JSON.parse(raw),trustedManifestSha256,smokeEntries}),null,2));
}catch{console.error("Developer guest artifact review refused. No guest boot attempted.");process.exitCode=1;}
