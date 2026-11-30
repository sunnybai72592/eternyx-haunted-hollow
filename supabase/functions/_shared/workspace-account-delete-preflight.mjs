// Trusted server only: count scoped dependencies; never expose shared row contents.
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const WORKSPACE_SHARED_DELETE_REFERENCES=Object.freeze([
 ["workspace_team_invites","created_by"],["workspace_team_invites","consumed_by"],
 ["workspace_team_tasks","created_by"],["workspace_team_tasks","assignee_id"],
 ["workspace_team_events","actor_id"],["workspace_team_task_comments","redacted_by"],
 ["workspace_team_task_steps","done_by"],
 ["workspace_team_task_comments","author_id"],["workspace_team_task_steps","created_by"],
]);
function count(result){
 if(result?.error||!Number.isSafeInteger(result?.count)||result.count<0)
  throw Error("Workspace deletion preflight unavailable");
 return result.count;
}
export async function inspectWorkspaceAccountDeletion(client,owner){
 if(!UUID.test(owner))throw Error("Invalid account identity");
 const readiness=await client.rpc("workspace_account_delete_readiness");
 if(readiness?.error||readiness?.data!==true)throw Error("Workspace cascade readiness unavailable");
 // Owned shared spaces cascade, so never silently erase another member's team work.
 const ownedMembers=await client.from("workspace_team_members")
  .select("space_id,workspace_team_spaces!inner(owner_id)",{head:true,count:"exact"})
  .eq("workspace_team_spaces.owner_id",owner).neq("user_id",owner);
 if(count(ownedMembers)>0)return {allowed:false,reason:"owned_shared_team"};
 // Former collaborators may still have authored content in an owned space.
 // Block its cascade even when the other members already left.
 for(const [table,column] of WORKSPACE_SHARED_DELETE_REFERENCES){
  const result=await client.from(table)
   .select("space_id,workspace_team_spaces!inner(owner_id)",{head:true,count:"exact"})
   .eq("workspace_team_spaces.owner_id",owner).neq(column,owner);
  if(count(result)>0)return {allowed:false,reason:"owned_shared_history"};
 }
 // Other-owned historical references may survive member removal or cascade away.
 for(const [table,column] of WORKSPACE_SHARED_DELETE_REFERENCES){
  const result=await client.from(table)
   .select("space_id,workspace_team_spaces!inner(owner_id)",{head:true,count:"exact"})
   .eq(column,owner).neq("workspace_team_spaces.owner_id",owner);
  if(count(result)>0)return {allowed:false,reason:"shared_history_reference"};
 }
 return {allowed:true,reason:null};
}
