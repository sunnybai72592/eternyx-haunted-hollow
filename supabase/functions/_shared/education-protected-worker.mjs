const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function protectedEducationWorkerEnabled(flag,url,trustedGrading) {
 if(flag===undefined||flag==="false")return false;
 if(flag==="true"&&url==="https://mhodwvypfbxafamkrgsk.supabase.co"&&trustedGrading==="true")return true;
 throw Error("Protected examination worker target or grading mode not approved");
}
export async function runProtectedEducationWorker(client,limit=10) {
 if(!Number.isInteger(limit)||limit<1||limit>20)throw Error("Invalid batch limit");
 const call=async(name,args)=>{
  const r=await client.rpc(name,args);
  if(r?.error||r?.data===null||r?.data===undefined)throw Error("Protected examination RPC unavailable");
  return r.data;
 };
 const expired=await call("education_worker_expire",{p_limit:limit});
 if(!Number.isInteger(expired)||expired<0||expired>limit)throw Error("Invalid expiration receipt");
 const ids=await call("education_worker_grade_candidates",{p_limit:limit});
 if(!Array.isArray(ids)||ids.length>limit||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!UUID.test(id)))throw Error("Invalid grade candidate receipt");
 let graded=0,pending=0,failures=0;
 for(const id of ids){
  try{
   const r=await call("education_finalize_cbt_grade",{p_attempt_id:id});
   if(r?.attempt_id!==id||!Number.isInteger(r.pending_manual_review))throw Error("Invalid finalizer receipt");
   if(r.status==="pending_review"&&r.score===null&&r.max_score===null&&r.pending_manual_review>0)pending++;
   else if(["finalized","already_finalized"].includes(r.status)&&Number.isInteger(r.score)&&Number.isInteger(r.max_score)&&r.score>=0&&r.max_score>=r.score&&r.max_score<=100000&&r.pending_manual_review===0)graded++;
   else throw Error("Invalid finalizer receipt");
  }catch{failures++;}
 }
 return {success:failures===0,autoSubmittedCount:expired,gradeProcessingCount:ids.length,gradedCount:graded,manualReviewPendingCount:pending,gradingFailureCount:failures};
}
