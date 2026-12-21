import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import SubscriptionTiers from '@/components/enhanced/SubscriptionTiers';
import { SubscriptionManager } from '@/components/SubscriptionManager';
import CreditLedger from '@/components/CreditLedger';
import { supabase } from '@/integrations/supabase/client';
import { useAuthStore } from '@/store/authStore';
import { toast } from 'sonner';
import { selectSandboxBillingProvider, sandboxCheckoutEndpoint } from '@/lib/billing/sandbox-provider';
import { CHECKOUT_FLAGS } from '@/lib/billing/checkout-flags';
import { Activity, CreditCard, Crown, RefreshCw, Shield } from 'lucide-react';

interface CreditSnapshot {
  planId: 'free' | 'premium' | 'elite';
  balance: number;
  features: Array<{ featureKey: string; creditsPerUse: number }>;
}

type SnapshotState = 'idle' | 'loading' | 'ready' | 'error';

// Presentation flag only; the Edge Function independently enforces test-only access.
const testCheckoutEnabled = CHECKOUT_FLAGS.stripeTestCheckoutEnabled;
const polarSandboxEnabled = CHECKOUT_FLAGS.polarSandboxCheckoutEnabled;
const sandboxProvider = selectSandboxBillingProvider(testCheckoutEnabled, polarSandboxEnabled);

export default function SubscriptionHub() {
  const { user } = useAuthStore();
  const [activeTab, setActiveTab] = useState('plans');
  const [isLoading, setIsLoading] = useState(false);
  const [snapshot, setSnapshot] = useState<CreditSnapshot | null>(null);
  const [snapshotState, setSnapshotState] = useState<SnapshotState>('idle');

  const loadCreditSnapshot = async () => {
    if (!user) {
      setSnapshot(null);
      setSnapshotState('error');
      return;
    }

    setSnapshotState('loading');
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Your session has expired. Please sign in again.');

      const { data, error } = await supabase.functions.invoke('credit-snapshot', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (error) throw error;
      if (!data ||
          !['free', 'premium', 'elite'].includes(data.planId) ||
          !Number.isInteger(data.balance) ||
          data.balance < 0 ||
          !Array.isArray(data.features) ||
          data.features.some((feature: unknown) =>
            !feature ||
            typeof feature !== 'object' ||
            typeof (feature as { featureKey?: unknown }).featureKey !== 'string' ||
            !Number.isInteger((feature as { creditsPerUse?: unknown }).creditsPerUse) ||
            (feature as { creditsPerUse: number }).creditsPerUse < 0
          )) {
        throw new Error('The credit service returned an invalid response.');
      }

      setSnapshot(data as CreditSnapshot);
      setSnapshotState('ready');
    } catch (error) {
      console.error('Credit snapshot could not be verified:', error);
      setSnapshot(null);
      setSnapshotState('error');
    }
  };

  useEffect(() => {
    if (activeTab === 'usage') void loadCreditSnapshot();
  }, [activeTab, user]);

  const handleSubscribe = async (planId: string) => {
    if (!sandboxProvider) {
      toast.error('Checkout is unavailable; enable exactly one verified sandbox payment provider.');
      return;
    }
    if (!user) {
      toast.error('Please log in to choose a subscription');
      return;
    }

    setIsLoading(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) throw new Error('Your session has expired. Please sign in again.');

      const { data, error } = await supabase.functions.invoke(sandboxCheckoutEndpoint(sandboxProvider), {
        body: { planId },
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (error) throw error;
      if (!data?.url || typeof data.url !== 'string') {
        throw new Error('Checkout is not available right now.');
      }

      window.open(data.url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      console.error('Subscription checkout could not be started:', error);
      toast.error(error instanceof Error ? error.message : 'Unable to start checkout');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto max-w-7xl rounded-3xl border border-border bg-card/50 p-5 sm:p-10">
        <p className="mb-3 text-sm font-semibold tracking-wide text-primary">Your Eternyx account</p>
        <h1 className="text-[length:var(--eternyx-type-display)] font-bold tracking-tight">
          Subscription hub
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Manage your ETERNYX plan and explore subscription options
        </p>
      </header>

      <div className="max-w-7xl mx-auto py-6 sm:px-4">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList aria-label="Subscription sections" className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-border bg-card p-1 sm:grid-cols-4">
            <TabsTrigger value="plans" className="min-h-11 min-w-0 rounded-lg whitespace-normal text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
              <Crown className="h-4 w-4 mr-2" />
              Plans
            </TabsTrigger>
            <TabsTrigger value="current" className="min-h-11 min-w-0 rounded-lg whitespace-normal text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
              <Shield className="h-4 w-4 mr-2" />
              Current
            </TabsTrigger>
            <TabsTrigger value="usage" className="min-h-11 min-w-0 rounded-lg whitespace-normal text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
              <Activity className="h-4 w-4 mr-2" />
              Usage
            </TabsTrigger>
            <TabsTrigger value="billing" className="min-h-11 min-w-0 rounded-lg whitespace-normal text-sm data-[state=active]:bg-primary/10 data-[state=active]:text-primary">
              <CreditCard className="h-4 w-4 mr-2" />
              Billing
            </TabsTrigger>
          </TabsList>

          <TabsContent value="plans">
            <SubscriptionTiers onSubscribe={handleSubscribe} isLoading={isLoading} testCheckoutEnabled={sandboxProvider !== null} />
          </TabsContent>

          <TabsContent value="current">
            <SubscriptionManager />
          </TabsContent>

          <TabsContent value="usage" className="space-y-6">
            {snapshotState === 'loading' && (
              <Card className="p-4 sm:p-6 bg-card border-border" aria-live="polite">
                <p className="text-muted-foreground">Verifying your plan and credit balance…</p>
              </Card>
            )}

            {snapshotState === 'error' && (
              <Card className="p-4 sm:p-6 bg-card border-border space-y-4">
                <h2 className="text-[length:var(--eternyx-type-h3)] font-semibold">Usage and credits</h2>
                <p className="text-muted-foreground">
                  Credit information is not available for verification yet. Usage reporting is not available yet because the ledger migration and snapshot service must be
                  installed before balances or feature access can be displayed. No plan,
                  balance, or usage is assumed.
                </p>
                <Button variant="outline" onClick={() => void loadCreditSnapshot()}>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Try Again
                </Button>
              </Card>
            )}

            {snapshotState === 'ready' && snapshot && (
              <>
                <Card className="p-4 sm:p-6 bg-card border-border space-y-3">
                  <h2 className="text-[length:var(--eternyx-type-h3)] font-semibold">Verified credit balance</h2>
                  <p className="text-3xl font-bold tabular-nums">{snapshot.balance.toLocaleString()}</p>
                  <p className="text-sm text-muted-foreground">
                    Plan: {snapshot.planId === 'free' ? 'Ghost Access' : snapshot.planId === 'premium' ? 'Shadow Operative' : 'Cyber Overlord'}
                  </p>
                </Card>
                <Card className="p-4 sm:p-6 bg-card border-border space-y-3">
                  <h2 className="text-[length:var(--eternyx-type-h3)] font-semibold">Enabled features</h2>
                  {snapshot.features.length === 0 ? (
                    <p className="text-muted-foreground">
                      No feature entitlements have been configured for this plan yet.
                      Tool access and credit costs remain unconfigured.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {snapshot.features.map((feature) => (
                        <li key={feature.featureKey} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                          <span>{feature.featureKey}</span>
                          <span className="text-muted-foreground">
                            {feature.creditsPerUse === 0 ? 'No credit cost configured' : `${feature.creditsPerUse} credits per use`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <CreditLedger />
              </>
            )}
          </TabsContent>

          <TabsContent value="billing" className="space-y-6">
            <Card className="p-4 sm:p-6 bg-card border-border">
              <h2 className="text-[length:var(--eternyx-type-h3)] font-semibold mb-2">Billing history and payment methods</h2>
              <p className="text-muted-foreground">
                Billing history and saved payment-method details are not connected yet.
                If you already have a billing account, use the customer-portal action in
                the Current tab when it is available. No sample transactions or card
                details are shown here.
              </p>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
