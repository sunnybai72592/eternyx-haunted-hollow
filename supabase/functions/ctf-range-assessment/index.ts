import { withBrowserOrigins } from "../_shared/browser-origin.mjs";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { authenticateUser } from "../_shared/user-auth.ts";
import { assessmentHandler } from "../_shared/ctf-http-assessment-contract.mjs";

// Dormant source contract only. No deployment, policy activation or host access.
serve(withBrowserOrigins(assessmentHandler(authenticateUser, (name: string) => Deno.env.get(name))));
