import { useQuery } from "@tanstack/react-query";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useAuthStore } from "@/store/authStore";
import { educationWorkerMonitorEnabled, readEducationWorkerHealth } from "@/lib/educationWorkerHealthRpc";

export function EducationWorkerHealthPanel({owner}:{owner:string}) {
 const {user,session,isLoading,isAuthenticated}=useAuthStore();
 const eligible=educationWorkerMonitorEnabled&&!isLoading&&isAuthenticated&&user?.id===owner&&session?.user.id===owner;
 const q=useQuery({
  queryKey:["education-worker-health",owner],
  enabled:eligible,
  queryFn:({signal})=>readEducationWorkerHealth(owner,signal),
  retry:false,staleTime:0,gcTime:0,refetchOnMount:"always",refetchOnWindowFocus:"always",
 });
 if(!eligible)return null;
 const health=!q.isFetching&&!q.isError?q.data:undefined;
 return <Card>
  <CardHeader>
   <CardTitle className="flex items-center gap-2"><ShieldCheck aria-hidden="true" className="h-5 w-5 text-primary"/>Examination worker health</CardTitle>
   <CardDescription>Staging-only, read-only aggregate monitoring. No examinations are processed from this panel.</CardDescription>
  </CardHeader>
  <CardContent className="space-y-4">
   <Button variant="outline" disabled={q.isFetching} onClick={()=>void q.refetch()}>
    <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4"/>Refresh health
   </Button>
   {q.isFetching&&<p role="status">Checking current worker health…</p>}
   {q.isError&&!q.isFetching&&<p role="alert">Health unavailable or administrator access was denied. No previous counts are displayed.</p>}
   {health&&<>
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
     {([["Expired due",health.expired_due],["Ready for grading",health.ready],["Pending instructor review",health.pending_review],["Cooling down",health.cooling],["Eligible quarantined",health.quarantined],["All quarantine markers",health.quarantined_total],["Recovery receipts",health.requeue_receipts]] as [string,number][]).map(([label,value])=>
      <div key={label} className="rounded-xl border border-border bg-background p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    <p role="status" className="text-sm">{health.empty_execution_gate?"No currently ready or expired work was reported. This is not execution authorization.":"Ready or expired work is present. Do not run a global rehearsal."}</p>
    <p className="text-xs text-muted-foreground">Snapshot received {new Date(q.dataUpdatedAt).toLocaleString()}. Refresh to recheck current access and queue conditions.</p>
   </>}
   <p className="text-sm text-muted-foreground">Execution and requeue controls are not available in this panel. A queue snapshot does not prove that the scheduler is disabled.</p>
  </CardContent>
 </Card>;
}
