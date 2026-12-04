import { withBrowserOrigins } from "../_shared/browser-origin.mjs";
import { authenticateUser } from "../_shared/user-auth.ts";
import { removeOwnedStorage } from "../_shared/workspace-storage-cleanup.mjs";
import { inspectWorkspaceAccountDeletion } from "../_shared/workspace-account-delete-preflight.mjs";
import { educationDeletionPreflightEnabled, inspectEducationAccountDeletion } from "../_shared/education-account-delete-preflight.mjs";

const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(withBrowserOrigins(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const { user, supabase } = await authenticateUser(req);
  if (!user || !supabase) return json({ error: "Please sign in again to delete your account." }, 401);

  const body = await req.json().catch(() => ({}));
  const checking = body?.action === "check";
  if (!checking && body?.confirm !== "DELETE") return json({ error: "Type DELETE to confirm." }, 400);

  // Fail closed before irreversible file cleanup if shared work would block or be lost.
  // This preflight is not a transaction spanning Storage/Auth; concurrent changes remain a risk.
  try {
    const workspace = await inspectWorkspaceAccountDeletion(supabase, user.id);
    // Preserve the independent Workspace denial before Education or cleanup.
    if (!workspace.allowed) {
      if (checking) return json({ schema: "eternyx.account-deletion.workspace-preflight.v1",
        eligible: false, reason: workspace.reason, owner_id: user.id, cleanup_started: false });
      return json({ error: "Shared Workspace records require account-deletion review. Contact support before deleting your account." }, 409);
    }
    // Dormant until separately approved staging SQL and Edge rollout.
    // Check again on the destructive request, before any file cleanup.
    const educationEnabled = educationDeletionPreflightEnabled(
      Deno.env.get("EDUCATION_ACCOUNT_RETENTION_PREFLIGHT"), Deno.env.get("SUPABASE_URL"));
    const eligibility = educationEnabled
      ? await inspectEducationAccountDeletion(supabase, user.id) : workspace;
    if (checking) return json({ schema: "eternyx.account-deletion.workspace-preflight.v1",
      eligible: eligibility.allowed, reason: eligibility.reason, owner_id: user.id, cleanup_started: false });
    if (!eligibility.allowed) return json({ error: eligibility.reason === "education_records"
      ? "Education records require account-deletion review. Contact support before deleting your account."
      : "Shared Workspace records require account-deletion review. Contact support before deleting your account." }, 409);
  } catch {
    return json({ error: "Account deletion safety could not be verified. No file cleanup was started." }, 503);
  }

  // Never delete the Auth identity while its private Storage objects remain.
  // auth.users cascades Workspace DB rows, but Supabase Storage bytes need
  // explicit API deletion before the identity is removed.
  try {
    await removeOwnedStorage(supabase.storage.from("workspace-private"), user.id);
    await removeOwnedStorage(supabase.storage.from("avatars"), user.id);
  } catch (failure) {
    return json({
      error: "Private file cleanup failed, so the account was not deleted. " +
        "Please retry or contact support before deleting your identity.",
    }, 500);
  }
  const { error: profileError } = await supabase.from("profiles").delete().eq("user_id", user.id);
  if (profileError) return json({ error: "Profile cleanup failed; account was not deleted." }, 500);

  const { error } = await supabase.auth.admin.deleteUser(user.id);
  if (error) return json({ error: "Your account could not be deleted. Please try again." }, 500);
  return json({ success: true });
}));
