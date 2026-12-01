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
 const r=await call("education_worker_grade_batch",{p_limit:limit});
 const fields=["processed","graded","pending","failed","quarantined"];
 if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==fields.length||
 fields.some(k=>!Object.hasOwn(r,k)||!Number.isInteger(r[k])||r[k]<0||r[k]>limit)||
 r.processed!==r.graded+r.pending+r.failed||r.quarantined>r.failed)throw Error("Invalid grade batch receipt");
 return {success:r.failed===0,autoSubmittedCount:expired,gradeProcessingCount:r.processed,gradedCount:r.graded,manualReviewPendingCount:r.pending,gradingFailureCount:r.failed,newlyQuarantinedCount:r.quarantined};
}
