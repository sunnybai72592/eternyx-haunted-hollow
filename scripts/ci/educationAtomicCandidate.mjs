import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
const root=new URL("../../",import.meta.url);
const manifest=JSON.parse(readFileSync(new URL("scripts/ci/educationAtomicCandidate.json",root),"utf8"));
export function candidateBody(read=path=>readFileSync(new URL(path,root))) {
 if(manifest.schema!==1||manifest.scope!=="offline_review_only"||manifest.sources.length!==17)throw Error("Candidate manifest mismatch");
 return manifest.sources.map(({path,blob,transactionWrapped})=>{
  const bytes=read(path);
  const actual=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  if(actual!==blob)throw Error("Unreviewed SQL source: "+path);
  const raw=bytes.toString("utf8");
  const markers=[...raw.matchAll(/^\s*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION)\s*;[ \t]*$/gmi)].map(x=>x[1].toUpperCase());
  if(transactionWrapped ? markers.join(",")!=="BEGIN,COMMIT" : markers.length!==0)throw Error("Unexpected transaction boundary: "+path);
  const sql=transactionWrapped?raw.replace(/^BEGIN;[ \t]*$/m,"").replace(/^COMMIT;[ \t]*$/m,""):raw;
  return "-- Exact reviewed source: "+path+" ("+blob+")\n"+sql+"\n";
 }).join("\n");
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.length!==3||process.argv[2]!=="--offline-review"){console.error("Offline review only");process.exitCode=1;}
 else process.stdout.write(candidateBody());
}
