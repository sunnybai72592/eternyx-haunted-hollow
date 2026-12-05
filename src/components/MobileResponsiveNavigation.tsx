import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight, ArrowUpRight, BookOpen, ChevronDown, Compass, FlaskConical,
  Menu, Orbit, PanelsTopLeft, ShieldCheck, Sparkles, X,
} from "lucide-react";
import { ecosystemPillars } from "@/data/ecosystem";
import { UserProfile } from "@/components/auth/UserProfile";
import { UniverseCommandSearch } from "@/components/UniverseCommandSearch";
import { useAuthStore } from "@/store/authStore";

interface NavigationProps {
  className?: string;
}

export const MobileResponsiveNavigation = ({ className = "" }: NavigationProps) => {
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const platformTrigger = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const { isAuthenticated } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ecosystemOpen, setEcosystemOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    setEcosystemOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen && !ecosystemOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        (mobileOpen ? mobileTrigger : platformTrigger).current?.focus();
        setMobileOpen(false);
        setEcosystemOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, ecosystemOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [mobileOpen]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnResize = () => { setMobileOpen(false); setEcosystemOpen(false); };
    desktop.addEventListener("change", closeOnResize);
    return () => desktop.removeEventListener("change", closeOnResize);
  }, []);

  const isActive = (path: string) =>
    path === "/" ? location.pathname === "/" : location.pathname === path || location.pathname.startsWith(path + "/");
  const closeMenus = () => { setMobileOpen(false); setEcosystemOpen(false); };
  const platformActive = ecosystemPillars.some(pillar => isActive(pillar.href));
  const desktopLink = (path: string) => `relative inline-flex min-h-10 items-center rounded-lg px-3 text-[13px] font-medium transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-px after:origin-left after:bg-primary after:transition-transform ${isActive(path) ? "text-foreground after:scale-x-100" : "text-muted-foreground after:scale-x-0 hover:bg-muted/60 hover:text-foreground"}`;

  return (
    <header className={`fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 ${className}`}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-5 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">Skip to main content</a>
      <nav aria-label="Main navigation" className="relative mx-auto max-w-[90rem] rounded-[1.1rem] border border-border/80 bg-background/85 shadow-[0_16px_60px_hsl(var(--scene-shadow)/.32)] backdrop-blur-2xl">
        <div className="flex h-[66px] items-center justify-between gap-2 px-3 sm:px-4">
          <Link to="/" onClick={closeMenus} aria-label="ETERNYX home" className="group inline-flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/[0.07] text-primary transition group-hover:rotate-12 group-hover:border-primary/60">
              <Orbit className="h-[20px] w-[20px]" />
              <span className="absolute right-0 top-0 h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_10px_hsl(var(--accent)/.7)]" />
            </span>
            <span className="font-display text-[15px] font-bold tracking-[0.18em] text-foreground sm:text-base">ETERNYX</span>
          </Link>

          <div className="hidden items-center gap-0.5 lg:flex">
            <Link to="/explore" aria-current={isActive("/explore") ? "page" : undefined} className={desktopLink("/explore")}>Explore</Link>
            <div className="relative" onMouseEnter={() => setEcosystemOpen(true)} onMouseLeave={() => setEcosystemOpen(false)}>
              <button
                ref={platformTrigger}
                type="button"
                aria-expanded={ecosystemOpen}
                onClick={() => setEcosystemOpen(true)}
                onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); setEcosystemOpen(true); } }}
                className={`relative inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors ${ecosystemOpen || platformActive ? "bg-muted/70 text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"}`}
              >
                Worlds <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${ecosystemOpen ? "rotate-180" : ""}`} />
              </button>
              {ecosystemOpen && (
                <div className="absolute left-1/2 top-full z-50 w-[min(820px,calc(100vw-2rem))] -translate-x-1/2 pt-4">
                  <div className="overflow-hidden rounded-[1.25rem] border border-border bg-popover/[.98] shadow-[0_28px_90px_hsl(var(--scene-shadow)/.55)] backdrop-blur-2xl">
                    <div className="flex items-end justify-between gap-4 border-b border-border/70 px-5 py-4">
                      <div>
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[.18em] text-primary">The Eternyx atlas</p>
                        <h2 className="mt-1 font-display text-xl font-medium tracking-tight text-foreground">Six worlds. One universe.</h2>
                      </div>
                      <Link to="/explore" onClick={closeMenus} className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-primary hover:bg-primary/10">View full atlas <ArrowUpRight className="h-3.5 w-3.5" /></Link>
                    </div>
                    <div className="grid grid-cols-2 gap-px bg-border/50 xl:grid-cols-3">
                      {ecosystemPillars.map((pillar, index) => {
                        const Icon = pillar.icon;
                        return (
                          <Link key={pillar.id} to={pillar.href} onClick={closeMenus} className="group flex min-h-[124px] gap-3 bg-card p-4 transition hover:bg-primary/[0.055] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/[0.06] text-primary"><Icon className="h-[17px] w-[17px]" /></span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-2 text-sm font-semibold text-foreground group-hover:text-primary">{pillar.shortTitle}<ArrowUpRight className="h-3 w-3 opacity-0 transition group-hover:opacity-100" /></span>
                              <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">{pillar.domains.slice(0, 2).join(" · ")}</span>
                              <span className="mt-2 block font-mono text-[9px] uppercase tracking-wider text-muted-foreground/70">World 0{index + 1}</span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <Link to="/education" aria-current={isActive("/education") ? "page" : undefined} className={desktopLink("/education")}>Learn</Link>
            <Link to="/labs" aria-current={isActive("/labs") ? "page" : undefined} className={desktopLink("/labs")}>Labs</Link>
            <Link to="/services-hub" aria-current={isActive("/services-hub") ? "page" : undefined} className={desktopLink("/services-hub")}>Services</Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {location.pathname !== '/reset-password' && <UniverseCommandSearch />}
            <div className="hidden items-center gap-2 lg:flex">
              {isAuthenticated ? <UserProfile /> : (
                <>
                  <Link to="/auth" className="rounded-lg px-3 py-2.5 text-[13px] font-semibold text-muted-foreground transition hover:text-foreground">Sign in</Link>
                  <Link to="/auth?mode=signup" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-[13px] font-bold text-primary-foreground shadow-[0_8px_28px_hsl(var(--primary)/.12)] transition hover:-translate-y-0.5 hover:bg-primary/90">Enter Eternyx <ArrowUpRight className="h-3.5 w-3.5" /></Link>
                </>
              )}
            </div>
            <button ref={mobileTrigger} type="button" onClick={() => setMobileOpen(open => !open)} aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"} aria-expanded={mobileOpen} aria-controls="eternyx-mobile-menu" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-card/60 text-foreground transition hover:border-primary/40 hover:bg-muted lg:hidden">
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </nav>

      {mobileOpen && (
        <div className="fixed inset-x-0 bottom-0 top-[86px] z-40 flex bg-background/95 px-3 pb-4 pt-2 backdrop-blur-2xl lg:hidden" id="eternyx-mobile-menu">
          <div className="mx-auto flex min-h-0 w-full max-w-xl flex-1 flex-col overflow-y-auto rounded-[1.1rem] border border-border bg-card p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-border pb-4">
              <div><p className="font-mono text-[10px] font-semibold uppercase tracking-[.18em] text-primary">Navigation / Eternyx</p><p className="mt-1 text-xs text-muted-foreground">Where would you like to go?</p></div>
              <span className="rounded-lg border border-primary/15 bg-primary/[0.06] p-2 text-primary"><PanelsTopLeft className="h-5 w-5" /></span>
            </div>
            <Link to="/explore" onClick={closeMenus} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-foreground transition hover:bg-muted"><Compass className="h-4 w-4 text-primary" /> Explore the universe<ArrowUpRight className="ml-auto h-4 w-4 text-muted-foreground" /></Link>
            <button type="button" onClick={() => setEcosystemOpen(open => !open)} aria-expanded={ecosystemOpen} className="mt-1 flex min-h-12 items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold text-foreground transition hover:bg-muted"><Sparkles className="h-4 w-4 text-primary" /> Six worlds <ChevronDown className={`ml-auto h-4 w-4 text-muted-foreground transition-transform ${ecosystemOpen ? "rotate-180" : ""}`} /></button>
            {ecosystemOpen && (
              <div className="mb-2 ml-4 grid gap-1 border-l border-primary/20 pl-3">
                {ecosystemPillars.map((pillar, index) => {
                  const Icon = pillar.icon;
                  return <Link key={pillar.id} to={pillar.href} onClick={closeMenus} className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground transition hover:bg-primary/[0.06] hover:text-foreground"><span className="font-mono text-[9px] text-primary">0{index + 1}</span><Icon className="h-4 w-4 text-primary" />{pillar.shortTitle}<ArrowUpRight className="ml-auto h-3.5 w-3.5 text-muted-foreground" /></Link>;
                })}
              </div>
            )}
            <Link to="/education" onClick={closeMenus} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"><BookOpen className="h-4 w-4 text-primary" /> Education</Link>
            <Link to="/labs" onClick={closeMenus} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"><FlaskConical className="h-4 w-4 text-primary" /> Labs</Link>
            <Link to="/services-hub" onClick={closeMenus} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"><ShieldCheck className="h-4 w-4 text-primary" /> Services</Link>
            <Link to="/contact" onClick={closeMenus} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground">Contact <ArrowUpRight className="ml-auto h-4 w-4" /></Link>
            <div className="mt-auto space-y-2 border-t border-border pt-4">
              {isAuthenticated ? (
                <>
                  <Link to="/account" onClick={closeMenus} className="flex min-h-12 items-center justify-between rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">Open my account <ArrowRight className="h-4 w-4" /></Link>
                  <div className="grid grid-cols-2 gap-2">
                    <Link to="/profile" onClick={closeMenus} className="flex min-h-11 items-center justify-center rounded-lg border border-border text-xs font-semibold text-foreground">My profile</Link>
                    <Link to="/settings" onClick={closeMenus} className="flex min-h-11 items-center justify-center rounded-lg border border-border text-xs font-semibold text-foreground">Appearance</Link>
                  </div>
                </>
              ) : (
                <>
                  <Link to="/auth" onClick={closeMenus} className="flex min-h-11 items-center justify-center rounded-lg border border-border text-sm font-semibold text-foreground">Sign in</Link>
                  <Link to="/auth?mode=signup" onClick={closeMenus} className="flex min-h-12 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">Create your account <ArrowUpRight className="ml-2 h-4 w-4" /></Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default MobileResponsiveNavigation;
