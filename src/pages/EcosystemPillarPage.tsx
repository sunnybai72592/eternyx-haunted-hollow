import LineWorkflow from "@/components/LineWorkflow";
import AutomationWorkflowStudio from "@/components/AutomationWorkflowStudio";
import { Link } from "react-router-dom";
import WorkspaceCaptureLink from "@/components/workspace/WorkspaceCaptureLink";
import { ecosystemPillars } from "@/data/ecosystem";

const links: Record<string, [string, string][]> = {
  integrations: [["GitHub repository hub", "/developer-studio/github-hub"], ["API workbench", "/developer-studio/api-workbench"], ["Deployment intelligence", "/developer-studio/deployment-intelligence"]],
  automation: [["GitHub Actions", "/developer-studio/github-actions"], ["Agent studio", "/ai-arsenal/agents"]],
};

export default function EcosystemPillarPage({ pillarId }: { pillarId: string }) {
  const pillar = ecosystemPillars.find(item => item.id === pillarId);
  if (!pillar) return <Link to="/explore">Back to Explore</Link>;
  return <div className={"mx-auto min-w-0 space-y-8 px-1 pb-16 sm:px-6 " + (pillarId === "automation" ? "max-w-6xl" : "max-w-4xl")}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link className="inline-flex min-h-11 items-center rounded-md text-sm text-muted-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" to="/explore">All ecosystem pillars</Link>
      {pillarId === "automation" && <WorkspaceCaptureLink title="Automation" />}
    </div>
    <h1 className="text-[length:var(--eternyx-type-display)] font-semibold tracking-tight text-foreground">{pillar.title}</h1>
    {pillarId === "automation" && <>
      <AutomationWorkflowStudio />
      <section aria-labelledby="quick-cleaner-heading" className="min-w-0 space-y-3"><h2 id="quick-cleaner-heading" className="text-[length:var(--eternyx-type-h1)] font-semibold">Quick list cleaner</h2><p className="text-base leading-relaxed text-muted-foreground">Prefer one-step cleanup? The original list cleaner and its local Workspace saving remain available.</p><LineWorkflow /></section>
    </>}
    <nav aria-label={pillar.title + " related tools"} className="grid gap-3 sm:grid-cols-2">
      {links[pillarId]?.map(([label, path]) => <Link key={path} to={path} state={{ fromPillar: pillarId }} className="flex min-h-11 items-center rounded-xl border border-border bg-card p-5 font-medium text-foreground hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{label}</Link>)}
    </nav>
  </div>;
}
