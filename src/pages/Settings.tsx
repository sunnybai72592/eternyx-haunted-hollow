import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { useAccountThemePreference, type AccountTheme } from '@/lib/accountTheme';
import { Button } from '@/components/ui/button';
import { EternyxPaletteDock } from '@/components/EternyxPaletteDock';
import {
  ArrowRight, Bell, Check, ChevronRight, CircleHelp, Loader2,
  LockKeyhole, MonitorCog, Palette, ShieldCheck, Sparkles, UserRound
} from 'lucide-react';
import { toast } from 'sonner';

const themes: {
  id: AccountTheme;
  name: string;
  description: string;
  detail: string;
}[] = [
  {
    id: 'cyberpunk',
    name: 'Deep Space',
    description: 'The signature ETERNYX observatory.',
    detail: 'Inky blue surfaces, precise borders and luminous accents.',
  },
  {
    id: 'dark',
    name: 'Graphite',
    description: 'A quieter, neutral dark workspace.',
    detail: 'Low-distraction contrast for focused sessions.',
  },
  {
    id: 'matrix',
    name: 'Verdant',
    description: 'A calm, organic dark workspace.',
    detail: 'Subtle forest surfaces; your chosen accent stays independent.',
  },
];

const Settings = () => {
  const navigate = useNavigate();
  const { isAuthenticated, isLoading } = useAuthStore();
  const { theme: selectedTheme, chooseTheme, available } = useAccountThemePreference();

  useEffect(() => {
    document.title = 'Account Preferences | ETERNYX';
  }, []);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) navigate('/auth', { replace: true });
  }, [isAuthenticated, isLoading, navigate]);

  const handleThemeChange = (theme: AccountTheme) => {
    const result = chooseTheme(theme);
    if (result === 'unavailable') {
      toast.error('Sign in again to change your theme.');
      return;
    }
    if (result === 'temporary') {
      toast.info('Theme applied for this session', { description: 'Browser storage is unavailable. The choice may reset after reload.' });
      return;
    }
    toast.success('Appearance updated', { description: 'Saved for this account in this browser.' });
  };

  if (isLoading || !isAuthenticated || !available) {
    return (
      <main className="mx-auto flex min-h-[55vh] max-w-6xl items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-card/80 px-5 py-4 text-sm text-slate-400 shadow-2xl">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Loading your account preferences…
        </div>
      </main>
    );
  }

  return (
    <main className="relative mx-auto w-full max-w-7xl px-4 pb-24 pt-5 sm:px-6 lg:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-8 top-0 -z-10 h-80 rounded-full bg-primary/[0.055] blur-[100px]" />

      <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.23em] text-primary/70">
          <MonitorCog className="h-4 w-4" />
          Account environment
          <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
          <span className="text-slate-400">Preferences</span>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/15 bg-emerald-200/[0.05] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-200">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />
          Browser-local personalization
        </span>
      </div>

      <section className="relative overflow-hidden rounded-[28px] border border-primary/15 bg-card shadow-[0_28px_100px_rgba(0,0,0,.38)]">
        <div aria-hidden="true" className="absolute inset-0 eternyx-settings-hero-glow" />
        <div aria-hidden="true" className="absolute inset-0 opacity-[0.10] [background-image:linear-gradient(hsl(var(--primary)/.12)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--primary)/.12)_1px,transparent_1px)] [background-size:34px_34px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />
        <div className="relative flex flex-col gap-5 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between lg:p-10">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/[0.07] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
              <Sparkles className="h-3.5 w-3.5" />
              Make it yours
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Your environment. <span className="eternyx-theme-gradient bg-clip-text text-transparent">Your rules.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-7 text-slate-400 sm:text-base">
              Choose the visual atmosphere that helps you feel at home in ETERNYX. Your surface theme is saved for this account in this browser; your accent color is a separate browser preference.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 px-4 py-3 backdrop-blur-xl">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/15 bg-primary/[0.07] text-primary">
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">Current appearance</p>
              <p className="mt-1 text-sm font-semibold text-white">{themes.find((item) => item.id === selectedTheme)?.name}</p>
            </div>
          </div>
        </div>
      </section>

      <section id="themes" aria-labelledby="settings-themes-heading" className="mt-9 scroll-mt-28">
        <div className="mb-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary/65">Personalization</p>
          <h2 id="settings-themes-heading" className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold tracking-tight text-foreground">Themes</h2>
          <h3 className="mt-4 text-base font-semibold text-foreground">Surface theme</h3>
          <p className="mt-2 text-sm leading-6 text-slate-400">Choose a surface theme to change the interface immediately. No profile update is required.</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {themes.map((theme) => {
            const active = selectedTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => handleThemeChange(theme.id)}
                aria-label={theme.name}
                aria-pressed={active}
                className={`group relative overflow-hidden rounded-2xl border p-5 text-left transition duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-wait disabled:opacity-75 ${active ? 'border-primary/40 bg-primary/[0.07] shadow-[0_16px_45px_hsl(var(--primary)/.08)]' : 'border-white/[0.09] bg-card/90 hover:-translate-y-0.5 hover:border-white/20 hover:bg-card'}`}
              >
                <div data-surface-preview={theme.id} className="mb-5 overflow-hidden rounded-xl border border-border bg-background p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1.5">
                      {["bg-primary", "bg-accent"].map((swatch) => <span key={swatch} className={`h-2.5 w-2.5 rounded-full ${swatch}`} />)}
                    </div>
                    <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-primary">ETERNYX</span>
                  </div>
                  <div className="mt-7 space-y-2">
                    <div className="h-2 w-2/3 rounded-full bg-primary/90" />
                    <div className="h-2 w-1/2 rounded-full bg-white/15" />
                    <div className="mt-4 flex gap-2">
                      <div className="h-8 flex-1 rounded-lg border border-border bg-card" />
                      <div className="h-8 w-1/3 rounded-lg bg-muted" />
                    </div>
                  </div>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-white">{theme.name}</h3>
                    <p className="mt-1.5 text-xs leading-5 text-slate-400">{theme.description}</p>
                    <p className="mt-2 text-sm leading-5 text-muted-foreground">{theme.detail}</p>
                  </div>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-white/20 text-transparent'}`}>
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] pt-4">
                  <span className={`text-[10px] font-bold uppercase tracking-[0.15em] ${active ? 'text-primary' : 'text-muted-foreground'}`}>
                    {active ? 'Currently active' : 'Select theme'}
                  </span>
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_10px_hsl(var(--primary)/.8)]" />}
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-6 rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h3 className="text-[length:var(--eternyx-type-h3)] font-semibold text-foreground">Accent color</h3>
          <p className="mt-2 mb-5 text-sm leading-relaxed text-muted-foreground">Choose one of five colors for the entire Eternyx experience, including the sign-in lamp. The selection applies immediately and is saved in this browser when storage is available. Your selected surface theme is unchanged.</p>
          <EternyxPaletteDock />
        </div>
      </section>

      <section className="mt-9 grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/[0.09] bg-card/85 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-primary/15 bg-primary/[0.07] p-2.5 text-primary"><ShieldCheck className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-white">Privacy & identity</h3>
              <p className="mt-1.5 text-xs leading-6 text-slate-400">Manage your profile visibility and identity details together in one place. We keep these controls on your Profile page rather than duplicating settings here.</p>
              <Button asChild variant="outline" className="mt-4 h-10 rounded-xl border-white/15 bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] hover:text-white">
                <Link to="/profile">Open profile controls <ArrowRight className="ml-2 h-4 w-4" /></Link>
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.09] bg-card/85 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-xl border border-primary/15 bg-primary/[0.07] p-2.5 text-primary"><Bell className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-white">Your notifications</h3>
              <p className="mt-1.5 text-xs leading-6 text-slate-400">Review account updates, report status changes and other notifications delivered to your ETERNYX inbox.</p>
              <Button asChild variant="outline" className="mt-4 h-10 rounded-xl border-white/15 bg-white/[0.03] text-slate-200 hover:bg-white/[0.08] hover:text-white">
                <Link to="/notifications">Open notification inbox <ArrowRight className="ml-2 h-4 w-4" /></Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-5 flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg border border-emerald-200/15 bg-emerald-200/[0.06] p-2 text-emerald-200"><LockKeyhole className="h-4 w-4" /></div>
          <div>
            <p className="text-sm font-medium text-slate-200">No pretend controls</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">Only settings with a real, verified effect belong here. More account controls will appear when their behavior is ready.</p>
          </div>
        </div>
        <Button variant="ghost" asChild className="justify-start text-slate-300 hover:text-white sm:justify-center">
          <Link to="/help">Need help? <CircleHelp className="ml-2 h-4 w-4" /></Link>
        </Button>
      </section>
    </main>
  );
};

export default Settings;
