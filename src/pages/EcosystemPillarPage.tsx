import LineWorkflow from "@/components/LineWorkflow";
import AutomationWorkflowStudio from "@/components/AutomationWorkflowStudio";
import { Link } from "react-router-dom";
import WorkspaceCaptureLink from "@/components/workspace/WorkspaceCaptureLink";
import ToolGroupDirectory from "@/components/tools/ToolGroupNav";
import { ecosystemPillars } from "@/data/ecosystem";

type PillarLink = { title: string; to: string };
const linkGroups: Record<string, { id: string; title: string; summary: string; items: PillarLink[] }[]> = {
  integrations: [{
    id: "connected",
    title: "Connected workspaces",
    summary: "Repository, API and deployment tooling.",
    items: [
      { title: "GitHub repository hub", to: "/developer-studio/github-hub" },
      { title: "API workbench", to: "/developer-studio/api-workbench" },
      { title: "Deployment intelligence", to: "/developer-studio/deployment-intelligence" },
    ],
  }],
  automation: [{
    id: "pipelines",
    title: "Pipeline & agent tooling",
    summary: "Build pipelines and run agent workflows.",
    items: [
      { title: "GitHub Actions", to: "/developer-studio/github-actions" },
      { title: "Agent studio", to: "/ai-arsenal/agents" },
    ],
  }],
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
    {linkGroups[pillarId] && (
      <ToolGroupDirectory
        label={pillar.title + " related tools"}
        idPrefix={pillarId + "-group"}
        groups={linkGroups[pillarId]}
        getKey={(item) => item.to}
        renderItem={(item) => (
          <Link to={item.to} state={{ fromPillar: pillarId }} className="flex min-h-11 w-full min-w-0 items-center rounded-xl border border-border bg-card p-5 font-medium text-foreground hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{item.title}</Link>
        )}
      />
    )}
  </div>;
}
