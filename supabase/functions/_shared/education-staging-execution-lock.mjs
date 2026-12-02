// Staging execution remains locked until a separately reviewed, fixture-bound
// hosted execution protocol is approved. No environment flag can override this.
// Existing behavior on other targets is unchanged by this review-only patch.
export const EDUCATION_WORKER_STAGING_URL="https://mhodwvypfbxafamkrgsk.supabase.co";
export function educationStagingExecutionLocked(url) {
 return url===EDUCATION_WORKER_STAGING_URL;
}
