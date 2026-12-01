import test from "node:test";
import assert from "node:assert/strict";
import {createPrivateDeveloperSnapshot,restorePrivateDeveloperSnapshot,verifySnapshotCatalog,developerSnapshotsEnabled,PRIVATE_SNAPSHOT_PREFIX} from "../src/lib/developerPrivateSnapshot.mjs";
const owner="11111111-1111-4111-8111-111111111111",projectId="22222222-2222-4222-8222-222222222222",id="33333333-3333-4333-8333-333333333333",newId="44444444-4444-4444-8444-444444444444";
const scope={owner,projectId,id,revision:1,newId};
const project={id:"local",name:"Snapshot",files:[{name:"index.html",content:"<main>42</main>"}]};
test("snapshot round trip validates identity, version and checksum, forks project ID",async()=>{
 const body=await createPrivateDeveloperSnapshot(project);
 const row={id,owner_id:owner,project_id:projectId,kind:"note",revision:1,note_text:body,title:"Source"};
 assert.deepEqual(await restorePrivateDeveloperSnapshot(row,scope),{...project,id:newId});
 await assert.rejects(()=>restorePrivateDeveloperSnapshot({...row,owner_id:newId},scope));
 await assert.rejects(()=>restorePrivateDeveloperSnapshot({...row,revision:2},scope));
 await assert.rejects(()=>restorePrivateDeveloperSnapshot({...row,note_text:body.replace("42</main>","99</main>")},scope),/checksum mismatch/);
 assert.deepEqual(verifySnapshotCatalog([row],1,owner,projectId),[{id,title:"Source",revision:1}]);
 assert.throws(()=>verifySnapshotCatalog([row],2,owner,projectId));
 assert.throws(()=>verifySnapshotCatalog([{...row,owner_id:newId}],1,owner,projectId));
 assert.ok(body.startsWith(PRIVATE_SNAPSHOT_PREFIX));
 await assert.rejects(()=>createPrivateDeveloperSnapshot({...project,files:[{name:"index.html",content:"x".repeat(12000)}]}),/12,000/);
});
test("feature is dormant unless exact staging backend and explicit flag match",()=>{
 const env={VITE_DEVELOPER_PRIVATE_SNAPSHOT_ENABLED:"true",VITE_SUPABASE_PROJECT_ID:"mhodwvypfbxafamkrgsk",VITE_SUPABASE_URL:"https://mhodwvypfbxafamkrgsk.supabase.co"};
 assert.equal(developerSnapshotsEnabled(env),true);
 assert.equal(developerSnapshotsEnabled({...env,VITE_DEVELOPER_PRIVATE_SNAPSHOT_ENABLED:"false"}),false);
 assert.equal(developerSnapshotsEnabled({...env,VITE_SUPABASE_URL:"https://other.supabase.co"}),false);
});
