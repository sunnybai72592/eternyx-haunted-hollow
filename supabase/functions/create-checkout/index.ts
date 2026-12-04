import { withBrowserOrigins } from "../_shared/browser-origin.mjs";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@14.21.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const REQUEST_BODY_LIMIT_BYTES = 4 * 1024;
const DEFAULT_APP_BASE_URL = "https://eternyx-haunted-hollow.lovable.app";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const plans = {
  premium: { name: "Shadow Operative", priceEnv: "STRIPE_PREMIUM_MONTHLY_PRICE_ID", lookupKey: "eternyx_premium_monthly" },
  elite: { name: "Cyber Overlord", priceEnv: "STRIPE_ELITE_MONTHLY_PRICE_ID", lookupKey: "eternyx_elite_monthly" },
} as const;

async function readLimitedRequestText(req: Request, limit: number): Promise<string> {
  const reader = req.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error("REQUEST_BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(withBrowserOrigins(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    // Authenticate before reading or processing customer-supplied data.
    const authorization = req.headers.get("Authorization");
    const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);
    if (!bearerMatch) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error("Supabase authentication is not configured");
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(bearerMatch[1]);
    const user = userData.user;
    if (userError || !user?.id || !user.email) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    const polarEnabled = Deno.env.get("ETERNYX_CHECKOUT_PROVIDER") === "polar";
    const accessToken = polarEnabled ? Deno.env.get("POLAR_ACCESS_TOKEN") ?? "" : "";
    const productId = polarEnabled ? Deno.env.get("POLAR_PREMIUM_MONTHLY_PRODUCT_ID") ?? "" : "";
    const testStripeKey = polarEnabled ? "" : Deno.env.get("STRIPE_SECRET_KEY") ?? "";

    if (polarEnabled) {
      if (
        Deno.env.get("POLAR_ENVIRONMENT") !== "sandbox" ||
        !accessToken ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)
      ) {
        return jsonResponse({ error: "Polar sandbox checkout is not configured" }, 503);
      }
    } else {
      // Checkout uses test credentials until live billing is enabled separately.
      if (Deno.env.get("ETERNYX_STRIPE_CHECKOUT_MODE") !== "test") {
        return jsonResponse({ error: "Subscription checkout is not enabled" }, 503);
      }
      if (!testStripeKey || !/^(sk_test_|rk_test_)/.test(testStripeKey)) {
        return jsonResponse({ error: "Test checkout requires Stripe test credentials" }, 503);
      }
    }

    const declaredLength = Number(req.headers.get("content-length") ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > REQUEST_BODY_LIMIT_BYTES) {
      return jsonResponse({ error: "Request body is too large" }, 413);
    }
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return jsonResponse({ error: "Content-Type must be application/json" }, 415);
    }

    const rawBody = await readLimitedRequestText(req, REQUEST_BODY_LIMIT_BYTES);
    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Request body must contain valid JSON" }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Request body must be a JSON object" }, 400);
    }

    const planId = (body as { planId?: unknown }).planId;
    if (typeof planId !== "string" || !Object.prototype.hasOwnProperty.call(plans, planId)) {
      return jsonResponse({ error: "Invalid subscription plan" }, 400);
    }

    // Never use an untrusted Origin header as a payment redirect destination.
    const configuredBaseUrl = Deno.env.get("APP_BASE_URL") || DEFAULT_APP_BASE_URL;
    const appUrl = new URL(configuredBaseUrl);
    if (
      (appUrl.protocol !== "https:" && appUrl.hostname !== "localhost" && appUrl.hostname !== "127.0.0.1") ||
      appUrl.username ||
      appUrl.password
    ) {
      throw new Error("APP_BASE_URL must be a trusted HTTPS URL");
    }

    if (polarEnabled) {
      if (planId !== "premium") {
        return jsonResponse({ error: "This plan is unavailable in Polar sandbox" }, 503);
      }

      try {
        const { createPolar } = await import("npm:@polar-sh/sdk@1/2026-10");
        const polar = createPolar({ accessToken, environment: "sandbox" });
        const subscriptionUrl = appUrl.origin + "/subscription";
        const session = await polar.checkouts.create({
          products: [productId],
          external_customer_id: user.id,
          customer_email: user.email,
          success_url: subscriptionUrl,
          return_url: subscriptionUrl,
          allow_trial: false,
        });
        const checkoutUrl = new URL(session.url);
        if (checkoutUrl.origin !== "https://sandbox.polar.sh") {
          throw new Error("Unexpected checkout origin");
        }
        return jsonResponse({ url: checkoutUrl.href }, 200);
      } catch {
        // Provider errors may contain customer information or credentials.
        console.error("Polar sandbox checkout failed");
        return jsonResponse({ error: "Unable to create checkout session" }, 502);
      }
    }

    const selectedPlan = plans[planId as keyof typeof plans];
    // The Stripe test-mode catalog is the sole source of recurring amounts.
    // Never invent amounts or accept a client-supplied price ID.
    const configuredPriceId = Deno.env.get(selectedPlan.priceEnv);
    if (!configuredPriceId || !/^price_[a-zA-Z0-9]+$/.test(configuredPriceId)) {
      return jsonResponse({ error: "Subscription pricing is not configured" }, 503);
    }

    const stripeKey = testStripeKey; // Already validated as test-only above.

    const stripe = new Stripe(stripeKey, { apiVersion: "2023-10-16" });
    const price = await stripe.prices.retrieve(configuredPriceId, { expand: ["product"] });
    const product = price.product;
    if (
      !price.active || price.type !== "recurring" ||
      price.recurring?.interval !== "month" || price.recurring?.interval_count !== 1 ||
      price.unit_amount === null || price.unit_amount <= 0 ||
      price.currency !== "usd" ||
      price.lookup_key !== selectedPlan.lookupKey ||
      typeof product === "string" || "deleted" in product || !product.active ||
      product.metadata?.eternyx_plan_id !== planId
    ) {
      return jsonResponse({ error: "Configured subscription price failed validation" }, 503);
    }
    const existingCustomers = await stripe.customers.list({ email: user.email, limit: 100 });
    const existingCustomer = existingCustomers.data.find(
      (customer) => customer.metadata?.user_id === user.id,
    );
    const customer = existingCustomer ?? await stripe.customers.create({
      email: user.email,
      metadata: { user_id: user.id },
    });

    const session = await stripe.checkout.sessions.create({
      customer: customer.id,
      line_items: [{ price: configuredPriceId, quantity: 1 }],
      mode: "subscription",
      success_url: appUrl.origin + "/subscription?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: appUrl.origin + "/subscription?cancelled=true",
      metadata: { user_id: user.id, plan_id: planId },
      subscription_data: {
        metadata: { user_id: user.id, plan_id: planId },
      },
    });

    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    return jsonResponse({ url: session.url }, 200);
  } catch (error) {
    if (error instanceof Error && error.message === "REQUEST_BODY_TOO_LARGE") {
      return jsonResponse({ error: "Request body is too large" }, 413);
    }
    console.error("Checkout session creation failed:", error instanceof Error ? error.message : "Unknown error");
    return jsonResponse({ error: "Unable to create checkout session" }, 500);
  }
}));
