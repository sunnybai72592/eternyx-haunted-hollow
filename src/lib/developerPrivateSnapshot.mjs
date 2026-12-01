import {createProjectRecovery,verifyProjectRecovery} from "./developerProjectRecovery.mjs";
import {normalizeDeveloperProject} from "./developerProjectLab.mjs";
export const PRIVATE_SNAPSHOT_PREFIX="ETERNYX Developer Studio — private snapshot\nSource: /developer-studio/project-lab\n\nETERNYX-DEVELOPER-SOURCE-V1\n";
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
export function developerSnapshotsEnabled(env){
 return env?.VITE_DEVELOPER_PRIVATE_SNAPSHOT_ENABLED==="true"&&env.VITE_SUPABASE_PROJECT_ID==="mhodwvypfbxafamkrgsk"&&env.VITE_SUPABASE_URL==="https://mhodwvypfbxafamkrgsk.supabase.co";
}
export async function createPrivateDeveloperSnapshot(project){
 const body=PRIVATE_SNAPSHOT_PREFIX+JSON.stringify(await createProjectRecovery(project));
 if(body.length>12000||body.includes("\0"))throw Error("Project exceeds the 12,000-character Workspace note limit. Export a local backup instead.");
 return body;
}
export function verifySnapshotCatalog(rows,count,owner,projectId){
 if(!UUID.test(owner)||!UUID.test(projectId)||!Array.isArray(rows)||!Number.isInteger(count)||count!==rows.length||count>100||new Set(rows.map(r=>r?.id)).size!==rows.length||rows.some(r=>!UUID.test(r?.id)||r.owner_id!==owner||r.project_id!==projectId||r.kind!=="note"||typeof r.title!=="string"||!r.title.trim()||r.title.length>160||!Number.isSafeInteger(r.revision)||r.revision<1))throw Error("Incomplete or invalid private snapshot list.");
 return rows.map(({id,title,revision})=>({id,title,revision}));
}
export async function restorePrivateDeveloperSnapshot(row,{owner,projectId,id,revision,newId}){
 if(!UUID.test(owner)||!UUID.test(projectId)||!UUID.test(id)||!UUID.test(newId)||!row||row.owner_id!==owner||row.project_id!==projectId||row.id!==id||row.revision!==revision||row.kind!=="note"||typeof row.note_text!=="string"||row.note_text.length>12000||!row.note_text.startsWith(PRIVATE_SNAPSHOT_PREFIX))throw Error("Private snapshot changed or is unavailable.");
 const snapshot=await verifyProjectRecovery(JSON.parse(row.note_text.slice(PRIVATE_SNAPSHOT_PREFIX.length)));
 return normalizeDeveloperProject({...snapshot.project,id:newId});
}
