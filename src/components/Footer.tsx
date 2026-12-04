import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Bug, Github, Orbit } from "lucide-react";

const Footer: React.FC = () => (
  <footer className="relative isolate overflow-hidden border-t border-border/70 bg-background text-muted-foreground">
    <div className="mx-auto max-w-[88rem] px-5 py-12 sm:px-8 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr_1fr] lg:gap-16">
        <div>
          <Link to="/" aria-label="ETERNYX home" className="inline-flex items-center gap-3 rounded-lg text-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="grid h-10 w-10 place-items-center rounded-full border border-primary/25 bg-primary/[0.06] text-primary"><Orbit className="h-5 w-5" /></span>
            <span className="font-display text-lg font-bold tracking-[.18em]">ETERNYX</span>
          </Link>
          <p className="mt-5 max-w-sm font-display text-2xl font-medium leading-tight tracking-tight text-foreground">One identity.<br />An entire digital universe.</p>
          <p className="mt-4 max-w-sm text-sm leading-6">Build, secure, learn and create through a connected set of purposeful worlds.</p>
        </div>
        <nav aria-label="Explore footer navigation">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[.18em] text-primary">Explore</p>
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-1 text-sm">
            {[
              ["Universe atlas", "/explore"], ["AI Arsenal", "/ai-arsenal"],
              ["Developer Studio", "/developer-studio"], ["Cybersecurity", "/cybersecurity"],
              ["Education", "/education"], ["Labs", "/labs"],
              ["Services", "/services-hub"], ["Workspace", "/workspace"],
            ].map(([label, path]) => <Link key={path} to={path} className="inline-flex min-h-10 items-center rounded-md transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{label}</Link>)}
          </div>
        </nav>
        <nav aria-label="Support footer navigation">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[.18em] text-primary">Support</p>
          <div className="mt-4 grid gap-1 text-sm">
            <Link to="/help" className="inline-flex min-h-10 items-center rounded-md transition hover:text-primary">Help centre</Link>
            <Link to="/contact" className="inline-flex min-h-10 items-center rounded-md transition hover:text-primary">Contact us</Link>
            <Link to="/bug-report" className="inline-flex min-h-10 items-center gap-2 rounded-md transition hover:text-primary"><Bug className="h-3.5 w-3.5" />Report a bug</Link>
            <a href="https://github.com/sunnybai72592/eternyx-haunted-hollow" target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-md transition hover:text-primary"><Github className="h-3.5 w-3.5" />GitHub <ArrowUpRight className="h-3 w-3" /></a>
          </div>
        </nav>
      </div>
      <div className="mt-12 flex flex-col gap-3 border-t border-border/70 pt-5 text-[11px] sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} ETERNYX. All rights reserved.</p>
        <p className="font-mono uppercase tracking-[.12em]">Built with intention · Connected by design</p>
      </div>
    </div>
  </footer>
);

export default Footer;
