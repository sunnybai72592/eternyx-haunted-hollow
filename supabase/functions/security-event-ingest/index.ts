import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { authenticateUser } from "../_shared/user-auth.ts";

/**
 * Trusted security event ingestion.
 *
 * The browser must never be able to choose the severity of its own audit
 * record, the identity it is recorded against, or the source address. This
 * endpoint authenticates the caller, derives the user id from the verified
 * token, derives severity from a server-side allowlist, and derives the
 * source address from the request headers. Client INSERT access to
 * public.security_logs is revoked by migration
 * 20261124191500_retire_disable_rls_and_secure_security_logs.sql.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const MAX_BODY_BYTES = 8 * 1024;
const MAX_DETAIL_KEYS = 12;
const MAX_DETAIL_VALUE_LENGTH = 256;

/**
 * Server-owned severity map. A caller may request an event type; it may never
 * request a severity. Unlisted event types are rejected outright so that an
 * unknown type cannot be used to smuggle arbitrary labels into the trail.
 */
const EVENT_SEVERITY: Record<string, "info" | "warning" | "critical"> = {
  signup: "info",
  login: "info",
  logout: "info",
  failed_login: "warning",
  data_access: "info",
  scan_started: "info",
  scan_completed: "info",
  scan_failed: "warning",
  tool_invoked: "info",
  report_exported: "info",
  credential_change: "critical",
  role_change: "critical",
  account_deletion: "critical",
  unauthorized_access_attempt: "critical",
};

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders });

const ALLOWED_DETAIL_KEY = /^[a-z0-9_]{1,48}$/;

function sanitizeDetails(input: unknown): Record<string, string> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  const entries = Object.entries(input as Record<string, unknown>).slice(0, MAX_DETAIL_KEYS);
  const safe: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!ALLOWED_DETAIL_KEY.test(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      safe[key] = String(value);
      continue;
    }
    if (typeof value === "boolean") {
      safe[key] = value ? "true" : "false";
      continue;
    }
    if (typeof value === "string") {
      safe[key] = value.slice(0, MAX_DETAIL_VALUE_LENGTH);
    }
  }
  return safe;
}

/**
 * Resolve the caller's source address from the platform's forwarding headers.
 * These headers are set by the trusted edge, never by the browser payload.
 */
function resolveSourceIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const { user, supabase } = await authenticateUser(req);
  if (!user || !supabase) return json({ error: "Authentication required" }, 401);

  let raw: string;
  try {
    raw = await new Response(req.body).text();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Request body is too large" }, 413);

  let body: { eventType?: unknown; details?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON request" }, 400);
  }

  const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";
  if (!eventType || eventType.length > 64) return json({ error: "A valid event type is required" }, 400);

  const severity = EVENT_SEVERITY[eventType];
  if (!severity) return json({ error: "Unsupported event type" }, 400);

  const details = sanitizeDetails(body.details);
  const message = Object.keys(details).length > 0 ? JSON.stringify(details) : "";

  const { error } = await supabase.from("security_logs").insert({
    user_id: user.id,
    event_type: eventType,
    message,
    severity,
    source_ip: resolveSourceIp(req),
    timestamp: new Date().toISOString(),
  });

  if (error) {
    console.error("Security event could not be persisted", { code: error.code ?? null });
    return json({ error: "Security event could not be recorded" }, 503);
  }

  return json({ recorded: true }, 202);
});
