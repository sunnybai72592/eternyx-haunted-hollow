import { createClient } from "@supabase/supabase-js";
import { useAuthStore } from "@/store/authStore";
import { EDUCATION_STAGING_URL, educationProtectedTarget } from "@/lib/educationReleaseInterlock.mjs";
import { parseEducationWorkerHealth, requireEducationMonitorSession } from "@/lib/educationWorkerHealthContract.mjs";

export const educationWorkerMonitorEnabled=import.meta.env.VITE_EDUCATION_WORKER_MONITOR_RPC==="true" &&
 educationProtectedTarget(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)==="staging";

export type WorkerHealth={schema:1;expired_due:number;ready:number;pending_review:number;cooling:number;quarantined:number;quarantined_total:number;requeue_receipts:number;empty_execution_gate:boolean};
export async function readEducationWorkerHealth(owner:string,signal:AbortSignal):Promise<WorkerHealth> {
 const requireSession=(expected?:string)=>requireEducationMonitorSession(useAuthStore.getState(),owner,educationWorkerMonitorEnabled,expected);
 const token=requireSession();
 const client=createClient(EDUCATION_STAGING_URL,import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,{
  accessToken:async()=>requireSession(token),
  auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
 });
 // Exact caller's token and read-only server-admin RPC. No shared session fallback.
 const {data,error}=await client.rpc("education_admin_worker_health").abortSignal(signal);
 requireSession(token);
 if(signal.aborted||error||data===null)throw Error("Worker health unavailable.");
 return parseEducationWorkerHealth(data) as WorkerHealth;
}
