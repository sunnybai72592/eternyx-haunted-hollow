import { Link } from "react-router-dom";
import { ArrowUpRight, Orbit } from "lucide-react";
import { ecosystemPillars } from "@/data/ecosystem";

export function UniverseMap() {
  return (
    <div className="universe-map">
      <div className="universe-map__header">
        <span className="universe-map__label"><Orbit aria-hidden="true" /> Universe navigator</span>
        <span className="universe-map__index">06 worlds</span>
      </div>

      <nav className="universe-map__canvas" aria-label="Explore the six Eternyx worlds">
        <div className="universe-map__grid" aria-hidden="true" />
        <div className="universe-map__ring universe-map__ring--outer" aria-hidden="true" />
        <div className="universe-map__ring universe-map__ring--middle" aria-hidden="true" />
        <div className="universe-map__ring universe-map__ring--inner" aria-hidden="true" />
        <div className="universe-map__axis universe-map__axis--horizontal" aria-hidden="true" />
        <div className="universe-map__axis universe-map__axis--vertical" aria-hidden="true" />
        <div className="universe-map__satellite" aria-hidden="true"><span /></div>

        <Link to="/explore" className="universe-map__core" aria-label="Open the Eternyx universe explorer">
          <span className="universe-map__core-icon"><Orbit aria-hidden="true" /></span>
          <strong>ETERNYX</strong>
          <span>Explore the core</span>
        </Link>

        {ecosystemPillars.map((pillar, index) => {
          const Icon = pillar.icon;
          return (
            <Link
              key={pillar.id}
              to={pillar.href}
              className={`universe-map__node universe-map__node--${pillar.id}`}
              aria-label={`Enter ${pillar.title}`}
            >
              <span className="universe-map__node-index">0{index + 1}</span>
              <Icon aria-hidden="true" className="universe-map__node-icon" />
              <span>{pillar.shortTitle}</span>
              <ArrowUpRight aria-hidden="true" className="universe-map__node-arrow" />
            </Link>
          );
        })}
      </nav>
      <p className="universe-map__hint"><span aria-hidden="true" /> Select any world to enter</p>
    </div>
  );
}

export default UniverseMap;
