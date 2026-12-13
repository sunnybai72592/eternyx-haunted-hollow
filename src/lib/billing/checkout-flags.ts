/**
 * Checkout presentation flags.
 *
 * These flags only decide whether the browser renders a checkout affordance.
 * They are NOT a security boundary: the server-side checkout, portal and
 * webhook endpoints independently enforce their own test/sandbox gates,
 * provider identity and signed-event verification.
 *
 * Both flags default to OFF in every build mode. Paid checkout is not
 * generally available, so an operator must opt in deliberately through the
 * environment rather than inherit an enabled state from a stray file.
 */
export interface CheckoutFlags {
  /** Renders the Stripe test-mode checkout affordance. */
  readonly stripeTestCheckoutEnabled: boolean;
  /** Renders the Polar sandbox checkout affordance. */
  readonly polarSandboxCheckoutEnabled: boolean;
}

const stripeTestCheckoutEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_TEST_CHECKOUT === "true";

const polarSandboxCheckoutEnabled =
  import.meta.env.VITE_ENABLE_POLAR_SANDBOX_CHECKOUT === "true";

export const CHECKOUT_FLAGS: CheckoutFlags = Object.freeze({
  stripeTestCheckoutEnabled,
  polarSandboxCheckoutEnabled,
});
