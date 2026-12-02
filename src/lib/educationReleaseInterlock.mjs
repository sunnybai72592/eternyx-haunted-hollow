// Protected Education availability is a release interlock, NOT user authorization.
// The only permitted live host is isolated staging. The reserved .invalid host
// and exact non-credential fixture key keep existing intercepted browser CI usable.
// Do not embed the production reference in staging bundles.
export const EDUCATION_STAGING_URL = "https://mhodwvypfbxafamkrgsk.supabase.co";
export const EDUCATION_OFFLINE_URL = "https://offline-education.invalid";
const OFFLINE_KEY = "sb_publishable_local_browser_fixture_nonproduction";
export const EDUCATION_FLAGS = Object.freeze([
 "VITE_CBT_ATOMIC_RPC","VITE_EDUCATION_INSTRUCTOR_RPC","VITE_EDUCATION_PUBLICATION_RPC",
 "VITE_EDUCATION_WRITTEN_REVIEW_RPC","VITE_EDUCATION_VERIFIED_RESULTS_RPC","VITE_EDUCATION_WORKER_MONITOR_RPC","VITE_EDUCATION_LMS_RPC",
]);
export function educationProtectedTarget(url,key) {
 if (url===EDUCATION_STAGING_URL && typeof key==="string" && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key) && key!==OFFLINE_KEY) return "staging";
 if (url===EDUCATION_OFFLINE_URL && key===OFFLINE_KEY) return "offline";
 return "blocked";
}
export function assertEducationReleaseConfig(env) {
 const enabled=EDUCATION_FLAGS.filter(flag=>env[flag]==="true");
 if(!enabled.length)return "dormant";
 const target=educationProtectedTarget(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY);
 if(target==="blocked")throw new Error("Protected Education build blocked: backend target is not approved.");
 if(target==="offline" && enabled.includes("VITE_EDUCATION_LMS_RPC"))throw new Error("Hosted LMS requires isolated staging.");
 if(target==="offline" && enabled.includes("VITE_EDUCATION_WORKER_MONITOR_RPC"))throw new Error("Worker monitoring requires isolated staging.");
 return target;
}
