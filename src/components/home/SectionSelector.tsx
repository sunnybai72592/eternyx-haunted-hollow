import React from "react";
import ContinueWork from "./ContinueWork";
import EternalConstellation from "./EternalConstellation";
import HomeTaskFinder from "./HomeTaskFinder";
import { VisitorPresence } from "@/components/home/VisitorPresence";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight, BookOpen, CheckCircle2, FlaskConical, Briefcase, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ecosystemPillars } from "@/data/ecosystem";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";
import { useAccessibility } from "@/components/AccessibilityProvider";

interface SectionSelectorProps {
  className?: string;
}

export const SectionSelector: React.FC<SectionSelectorProps> = ({ className = "" }) => {
  const navigate = useNavigate();
  const { isAuthenticated, profile } = useAuthStore();
  const { settings } = useAccessibility();
  const explorePillars = () => document.getElementById("pillars")?.scrollIntoView({ behavior: settings.reducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });

  return (
    <div className={cn("eternyx-home relative isolate bg-background text-foreground", className)}>
      <div className="relative mx-auto max-w-7xl px-1 pb-12 pt-2 sm:px-6 sm:pt-6 lg:px-8">
        <section aria-labelledby="home-hero-title" className="relative isolate grid min-w-0 items-center gap-8 rounded-3xl border border-border bg-card/40 px-4 py-7 sm:px-8 sm:py-10 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)] lg:gap-10 lg:px-10 lg:py-14">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 rounded-3xl" style={{ backgroundImage: "radial-gradient(ellipse at 80% 22%, hsl(var(--primary)/.13), transparent 58%), radial-gradient(ellipse at 12% 78%, hsl(var(--accent)/.08), transparent 60%)" }} />
          <div className="relative z-10 min-w-0">
            <p className="mb-4 inline-flex items-center gap-2 text-sm font-semibold tracking-wide text-primary"><Sparkles aria-hidden="true" className="h-4 w-4" /> The connected digital universe</p>
            <h1 id="home-hero-title" className="break-words text-[length:var(--eternyx-type-display)] font-bold leading-[1.08] tracking-tight">
              {isAuthenticated ? `Welcome back${profile?.username ? ", " + profile.username : ""}` : "Welcome to Eternyx"}
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">Build, secure, learn and create in one connected ecosystem. Discover a useful tool, continue your work, or explore a new possibility.</p>
            <ContinueWork />
            <div className="mt-6 rounded-2xl border border-border bg-card p-3 sm:p-5">
              <HomeTaskFinder />
            </div>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Button size="lg" onClick={explorePillars} className="h-12 rounded-xl bg-primary px-6 font-bold text-primary-foreground shadow-[0_10px_34px_hsl(var(--primary)/.18)] transition duration-200 motion-safe:hover:-translate-y-0.5 hover:bg-primary/90">
                Explore the six pillars <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
              {isAuthenticated ? (
                <Button size="lg" variant="outline" onClick={() => navigate("/account")} className="h-12 rounded-xl border-border/70 bg-card/50 px-6 text-foreground transition hover:border-primary/40 hover:bg-card">
                  Open my account <ArrowUpRight className="ml-2 h-4 w-4" />
                </Button>
              ) : (
                <Button size="lg" variant="outline" onClick={() => navigate("/auth?mode=signup")} className="h-12 rounded-xl border-border/70 bg-card/50 px-6 text-foreground transition hover:border-primary/40 hover:bg-card">
                  Join ETERNYX <ArrowUpRight className="ml-2 h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          <EternalConstellation />
        </section>

        <section className="mt-12 scroll-mt-28 border-t border-border pt-10 sm:mt-16 sm:pt-14" id="pillars" aria-labelledby="pillars-heading">
          <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="mb-2 text-sm font-semibold tracking-wide text-primary">The architecture of possibility</p>
              <h2 id="pillars-heading" className="text-[length:var(--eternyx-type-h1)] font-semibold tracking-tight text-foreground">Six pillars. One connected vision.</h2>
              <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">Every part has a purpose. We're growing the ecosystem in stages and staying clear about what's available today.</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {ecosystemPillars.map((pillar, index) => {
              const Icon = pillar.icon;
              const isActive = pillar.status === "Existing foundation";
              return (
                <Link key={pillar.id} to={pillar.href} className="group relative flex min-w-0 flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 motion-safe:hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-6">
                  <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/20 bg-primary/[0.08] text-primary"><Icon className="h-6 w-6" /></div>
                    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium", isActive ? "border-emerald-300/20 bg-emerald-300/[0.07] text-emerald-200" : "border-white/10 bg-white/[0.035] text-slate-400")}>
                      {isActive ? <CheckCircle2 className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />}
                      {isActive ? "Existing foundation" : "In development"}
                    </span>
                  </div>
                  <p className="mb-2 text-sm font-medium tabular-nums text-muted-foreground">0{index + 1} / 06</p>
                  <h3 className="mb-2 text-[length:var(--eternyx-type-h3)] font-semibold text-foreground">{pillar.title}</h3>
                  <p className="mb-5 flex-1 text-base leading-relaxed text-muted-foreground">{pillar.description}</p>
                  <div className="flex items-center justify-between gap-3 border-t border-border pt-4 text-sm font-medium text-muted-foreground">
                    <span>{pillar.domains.slice(0, 2).join(" · ")}</span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-primary transition motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="home-gateways" className="mt-12 sm:mt-16">
          <p className="text-sm font-semibold text-primary">Beyond the six pillars</p>
          <h2 id="home-gateways" className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold tracking-tight">Explore more of Eternyx</h2>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              { title: "Education", description: "Discover learning resources and practice.", route: "/education", icon: BookOpen },
              { title: "Labs", description: "Explore practical exercises and challenges.", route: "/labs", icon: FlaskConical },
              { title: "Services", description: "Find professional service offerings.", route: "/services-hub", icon: Briefcase },
            ].map(({ title, description, route, icon: Icon }) => (
              <Link key={route} to={route} className="group flex min-w-0 items-start gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:p-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon aria-hidden="true" className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1"><strong className="block text-base font-semibold text-foreground">{title}</strong><span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{description}</span></span>
                <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
              </Link>
            ))}
          </div>
        </section>

        <VisitorPresence />

        <section className="mt-12 overflow-hidden rounded-2xl border border-primary/15 bg-gradient-to-r from-primary/[0.08] via-accent/[0.04] to-primary/[0.08] p-6 sm:p-9">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold tracking-wide text-primary"><Sparkles className="h-4 w-4" /> Built with intention</div>
              <h2 className="text-[length:var(--eternyx-type-h2)] font-semibold text-foreground">A bigger vision. Real progress. No shortcuts.</h2>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">We distinguish working foundations from planned experiences. Every capability should earn its place through usefulness, transparency, and trust.</p>
            </div>
            <Button onClick={explorePillars} className="shrink-0 rounded-xl bg-primary px-6 font-semibold text-primary-foreground hover:bg-primary/90">Explore the pillars <ArrowRight className="ml-2 h-4 w-4" /></Button>
          </div>
        </section>
      </div>
    </div>
  );
};

export default SectionSelector;
