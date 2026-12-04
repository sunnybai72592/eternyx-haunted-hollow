import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight, ArrowUpRight, BookOpen, BrainCircuit, Briefcase,
  Code2, FlaskConical, ShieldCheck, Sparkles,
} from "lucide-react";
import ContinueWork from "./ContinueWork";
import HomeTaskFinder from "./HomeTaskFinder";
import UniverseMap from "./UniverseMap";
import { VisitorPresence } from "@/components/home/VisitorPresence";
import { ecosystemPillars } from "@/data/ecosystem";
import tools from "@/data/toolRegistry.json";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";
import "@/styles/home-universe.css";

interface SectionSelectorProps {
  className?: string;
}

const pathways = [
  { title: "Create with AI", description: "Turn a prompt or image into a new visual direction.", route: "/ai-arsenal/video", label: "Open Video Studio", icon: BrainCircuit },
  { title: "Secure a system", description: "Move from questions to structured security work.", route: "/cybersecurity", label: "Enter Security Hub", icon: ShieldCheck },
  { title: "Build something", description: "Use focused engineering tools and project workspaces.", route: "/developer-studio", label: "Open Developer Studio", icon: Code2 },
  { title: "Learn by doing", description: "Follow study paths, practise skills and track progress.", route: "/education", label: "Start learning", icon: BookOpen },
];

export const SectionSelector: React.FC<SectionSelectorProps> = ({ className = "" }) => {
  const { isAuthenticated, profile } = useAuthStore();

  return (
    <div className={cn("eternyx-home relative isolate text-foreground", className)}>
      <div className="home-shell">
        <section aria-labelledby="home-hero-title" className="home-hero">
          <div className="home-hero__copy">
            <p className="home-kicker"><span className="home-kicker__line" aria-hidden="true" /> The connected digital universe</p>
            {isAuthenticated && <p className="home-welcome">Welcome back{profile?.username ? `, ${profile.username}` : ""}. Your universe is ready.</p>}
            <h1 id="home-hero-title">Build beyond <span>the ordinary.</span></h1>
            <p className="home-hero__lede">
              Create with AI. Engineer software. Defend systems. Learn what’s next. Eternyx brings your tools, work and identity into one connected universe.
            </p>
            <div className="home-hero__actions">
              <Link to="/explore" className="home-hero__primary">Explore the universe <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
              <Link to="/ai-arsenal" className="home-hero__secondary">Create with AI <Sparkles aria-hidden="true" className="h-4 w-4" /></Link>
            </div>
            <ContinueWork />
            <div className="home-hero__metrics" aria-label="Eternyx platform summary">
              <span><strong>06</strong> connected worlds</span>
              <span><strong>{tools.length}</strong> indexed capabilities</span>
              <span><strong>01</strong> shared identity</span>
            </div>
          </div>
          <UniverseMap />
        </section>

        <section className="home-command-deck" aria-labelledby="home-command-title">
          <div className="home-command-deck__intro">
            <span className="home-section-index">Command deck / 01</span>
            <h2 id="home-command-title">Start with an outcome.</h2>
            <p>You don’t need to know a tool’s name. Describe what you want to accomplish and we’ll point you to the right place.</p>
          </div>
          <HomeTaskFinder />
        </section>

        <section className="home-section" id="pillars" aria-labelledby="pillars-heading">
          <div className="home-section-heading">
            <div>
              <span className="home-section-index">The atlas / 02</span>
              <h2 id="pillars-heading">Choose your world.</h2>
            </div>
            <p>Six connected disciplines. One consistent experience. Every world has a clear purpose and a direct path into its tools.</p>
          </div>

          <div className="home-pillars">
            {ecosystemPillars.map((pillar, index) => {
              const Icon = pillar.icon;
              return (
                <Link key={pillar.id} to={pillar.href} className="home-pillar">
                  <div className="home-pillar__top">
                    <span className="home-pillar__number">WORLD / 0{index + 1}</span>
                    <span className="home-pillar__icon"><Icon aria-hidden="true" /></span>
                  </div>
                  <h3>{pillar.title}</h3>
                  <p>{pillar.description}</p>
                  <div className="home-pillar__domains">
                    {pillar.domains.slice(0, 3).map(domain => <span key={domain}>{domain}</span>)}
                  </div>
                  <div className="home-pillar__enter">Enter world <ArrowUpRight aria-hidden="true" /></div>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="home-section" aria-labelledby="pathways-heading">
          <div className="home-section-heading">
            <div>
              <span className="home-section-index">Popular trajectories / 03</span>
              <h2 id="pathways-heading">Where will you go next?</h2>
            </div>
            <p>Direct routes into the work people come here to do—without wandering through the entire catalogue.</p>
          </div>
          <div className="home-pathways">
            {pathways.map(({ title, description, route, label, icon: Icon }) => (
              <Link key={route} to={route} className="home-pathway">
                <span className="home-pathway__icon"><Icon aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{description}</p>
                <span>{label} <ArrowRight aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
        </section>

        <section className="home-section" aria-labelledby="gateways-heading">
          <div className="home-section-heading">
            <div>
              <span className="home-section-index">Further out / 04</span>
              <h2 id="gateways-heading">More ways to move forward.</h2>
            </div>
          </div>
          <div className="home-pathways home-pathways--three">
            {[
              { title: "Learning Observatory", description: "Courses, practice and guided study paths.", route: "/education/study-paths", icon: BookOpen },
              { title: "Experimental Labs", description: "Practical challenges and security exercises.", route: "/labs", icon: FlaskConical },
              { title: "Professional Services", description: "Bring the Eternyx team into your next project.", route: "/services-hub", icon: Briefcase },
            ].map(({ title, description, route, icon: Icon }) => (
              <Link key={route} to={route} className="home-pathway">
                <span className="home-pathway__icon"><Icon aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{description}</p>
                <span>Discover more <ArrowUpRight aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
        </section>

        <VisitorPresence />

        <section className="home-cta" aria-labelledby="home-cta-heading">
          <div>
            <span className="home-section-index">Your next chapter</span>
            <h2 id="home-cta-heading">The universe is better when it’s yours.</h2>
            <p>Keep your identity, preferences and progress together. Enter your account or explore freely—there’s no wrong place to begin.</p>
          </div>
          <Link to={isAuthenticated ? "/account" : "/auth?mode=signup"}>
            {isAuthenticated ? "Open my universe" : "Create your Eternyx identity"} <ArrowUpRight aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
};

export default SectionSelector;
