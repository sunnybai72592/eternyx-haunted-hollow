import test from "node:test";
import assert from "node:assert/strict";
import {exportPeerRevision,verifyPeerRevision,reviewPeerRevision,mergePeerRevision} from "../src/lib/developerPeerRevision.mjs";
const make=(files)=>({id:"shared",name:"Project",files:Object.entries(files).map(([name,content])=>({name,content}))});
const base=make({"index.html":"base","app.js":"base","styles.css":"base"});
test("verified peer exchange merges independent file edits and rejects tampering",async()=>{
 const local=make({"index.html":"local","app.js":"base","styles.css":"base"});
 const incoming=make({"index.html":"base","app.js":"remote","styles.css":"base"});
 const raw=await exportPeerRevision(base,incoming);
 const verified=await verifyPeerRevision(raw,base);
 assert.deepEqual(mergePeerRevision(verified.base,local,verified.incoming).files.map(f=>f.content),["local","remote","base"]);
 await assert.rejects(()=>verifyPeerRevision(raw,local),/baseline mismatch/);
 const corrupt=JSON.parse(raw);corrupt.incoming.project.files[1].content="tampered";
 await assert.rejects(()=>verifyPeerRevision(JSON.stringify(corrupt),base),/checksum mismatch/);
});
test("conflicting edits and delete/edit races require explicit decisions",()=>{
 const local=make({"index.html":"ours","app.js":"ours","styles.css":"base"});
 const incoming=make({"index.html":"theirs","styles.css":"base"});
 assert.equal(reviewPeerRevision(base,local,incoming).filter(x=>x.state==="conflict").length,2);
 assert.throws(()=>mergePeerRevision(base,local,incoming),/Resolve every/);
 assert.deepEqual(mergePeerRevision(base,local,incoming,{"index.html":"local","app.js":"incoming"}).files.map(f=>f.name),["index.html","styles.css"]);
 assert.throws(()=>reviewPeerRevision(base,{...local,id:"other"},incoming),/common saved/);
});
