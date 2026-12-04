// Legacy provider route is deliberately dormant. No provider SDK, credentials,
// request-body processing, job lookup, download, or outbound network calls.
// Reopening requires independent owner binding, entitlement and cost acceptance.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

Deno.serve((req: Request) => {
  const headers = { ...corsHeaders, "Cache-Control": "no-store" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  return new Response(JSON.stringify({ error: "Hosted video generation is unavailable.", code: "hosted_video_disabled" }), {
    status: 503, headers: { ...headers, "Content-Type": "application/json" },
  });
});
