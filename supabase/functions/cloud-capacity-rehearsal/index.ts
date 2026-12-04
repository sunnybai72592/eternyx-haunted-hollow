import { withBrowserOrigins } from "../_shared/browser-origin.mjs";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { authenticateUser } from "../_shared/user-auth.ts";
import { handleCapacityRequest } from "../_shared/cloud-capacity-service.mjs";
type Client = NonNullable<Awaited<ReturnType<typeof authenticateUser>>["supabase"]>;

// The staging-only host guard executes before Auth or any database access.
// No credential, owner, target URL, RPC name or execution flag comes from JSON.
serve(withBrowserOrigins((req:Request)=>handleCapacityRequest(req,{
 url:Deno.env.get("SUPABASE_URL")??"",
 gate:Deno.env.get("CLOUD_CAPACITY_REHEARSAL_GATE")??"",
 owners:Deno.env.get("CLOUD_CAPACITY_REHEARSAL_OWNERS")??"",
 window:Deno.env.get("CLOUD_CAPACITY_REHEARSAL_WINDOW")??"",
 emergencyStop:Deno.env.get("CLOUD_CAPACITY_REHEARSAL_EMERGENCY_STOP")??"",
 authenticate:async(request:Request)=>{
  const {user,supabase}=await authenticateUser(request);
  return {user,client:supabase};
 },
 list:async(client:Client,owner:string)=>{
  const [plans,holds]=await Promise.all([
   client.from("cloud_resource_plans").select("owner_id,slot,plan_instance_id").eq("owner_id",owner).order("slot").limit(5),
   client.from("cloud_capacity_holds").select("owner_id,slot,plan_instance_id,request_id,held_at,expires_at,released_at").eq("owner_id",owner).order("slot").limit(5)
  ]);
  if(plans.error||holds.error)throw Error("Database unavailable");
  return {plans:plans.data,holds:holds.data};
 },
 mutate:async(client:Client,owner:string,action:{action:string;slot?:number;planInstanceId:string;requestId:string})=>{
  const args={p_owner:owner,p_plan_instance_id:action.planInstanceId,p_request_id:action.requestId};
  const {data,error}=action.action==="hold"?
   await client.rpc("cloud_rehearse_capacity_hold",{...args,p_slot:action.slot}):
   await client.rpc("cloud_release_capacity_hold",args);
  if(error)throw Error("Database unavailable");
  return data;
 }
})));
