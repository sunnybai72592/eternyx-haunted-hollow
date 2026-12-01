// Advisory Education retention check; use only the authenticated owner's ID
// from the trusted Edge Function. No rows, grade values or third-party IDs returned.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function inspectEducationAccountDeletion(client,owner) {
 if(typeof owner!=="string"||!UUID.test(owner))throw Error("Account review unavailable");
 const result=await client.rpc("education_account_deletion_preflight",{p_user:owner});
 if(result?.error || !["clear","review_required"].includes(result?.data))throw Error("Education retention review unavailable");
 return result.data==="clear"?{allowed:true,reason:null}:{allowed:false,reason:"education_records"};
}
// Candidate is dormant by default. Future live promotion needs a separate review.
export function educationDeletionPreflightEnabled(flag,url) {
 if(flag===undefined||flag==="false")return false;
 if(flag==="true"&&url==="https://mhodwvypfbxafamkrgsk.supabase.co")return true;
 throw Error("Education retention preflight target not approved");
}
