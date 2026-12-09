import { Link } from "react-router-dom";
import WorkspaceCaptureLink from "@/components/workspace/WorkspaceCaptureLink";
import {
  ArrowRight,
  AudioLines,
  Bot,
  BrainCircuit,
  Code2,
  FileSearch,
  FileText,
  Film,
  Image,
  MessageSquareText,
  PenLine,
  Search,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import ToolGroupDirectory from "@/components/tools/ToolGroupNav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const plannedStudios = [
  {
    name: "AI Image Studio",
    description: "Image generation and editing workflows, with model selection, asset history, and controlled private outputs.",
    icon: Image,
  },
  {
    name: "AI Writing Studio",
    description: "Local text preparation plus opt-in real generation through the existing authenticated AI Chat service (subject to account entitlement).",
    icon: PenLine,
  },
  {
    name: "AI Audio Studio",
    description: "Local audio inspection, real opt-in microphone dictation, browser voice preview, and optional AI Chat transcript summarization. Uploaded-file transcription is pending.",
    icon: AudioLines,
  },
  {
    name: "AI Coding Studio",
    description: "Local source inspection and optional AI explanations or reviews through authenticated AI Chat. No code execution.",
    icon: Code2,
  },
  {
    name: "AI Document Intelligence",
    description: "Local evidence search and source review, verified backup change previews, selective non-destructive source recovery with conflict copies, local version comparison, counts-only recovery receipts and opt-in one-step recovery undo, local BM25 indexed passage retrieval with lexical expansion, source diversity and verified evidence-packet preparation, optional AI synthesis, citation review and human claim assurance with exact evidence excerpts, import of processed account PDF segments with reported page labels, local Word DOCX, Excel XLSX and PowerPoint PPTX text ingestion, lexical cross-source discovery, literal field profiles and unit-aware cross-source evidence matrices, reusable local validation templates and exception reports, comparative research plans, literal date timelines and reviewed evidence reports, AES-256-GCM encrypted workspace import/export and passphrase rotation, legacy plaintext compatibility and opt-in AI Chat. PDF OCR remains pending.",
    icon: FileSearch,
  },
  {
    name: "AI Research Studio",
    description: "Private source-linked research notebook with portable validated backups, source-coverage review, full local exports and optional AI Chat synthesis; no live search or verified citations.",
    icon: Search,
  },
  {
    name: "AI Agents Studio",
    description: "Create and review local agent plans with optional AI Chat step suggestions and safety critiques; no autonomous agent or external execution.",
    icon: Bot,
  },
];

const studioRoutes: Record<string, string> = {
  "AI Image Studio": "/ai-arsenal/image", "AI Writing Studio": "/ai-arsenal/writing", "AI Audio Studio": "/ai-arsenal/audio",
  "AI Coding Studio": "/ai-arsenal/coding", "AI Document Intelligence": "/ai-arsenal/documents", "AI Research Studio": "/ai-arsenal/research", "AI Agents Studio": "/ai-arsenal/agents",
};
const studioGroupOf: Record<string, string> = {
  "AI Image Studio": "create", "AI Writing Studio": "create", "AI Audio Studio": "create",
  "AI Coding Studio": "think", "AI Document Intelligence": "think", "AI Research Studio": "think", "AI Agents Studio": "automate",
};
const studioGroups = [
  { id: "create", title: "Create", summary: "Video, images, writing and audio." },
  { id: "think", title: "Understand & build", summary: "Code, documents and research." },
  { id: "automate", title: "Plan & automate", summary: "Agent plans with human approval." },
];
const directory = [
  { name: "AI Video Studio", description: "Text-to-video and image-to-video generation, plus the in-browser Eternyx V33 model that runs on your device.", icon: Film, route: "/ai-arsenal/video", group: "create", status: "Generation live" },
  ...plannedStudios.map((studio) => ({
    ...studio,
    route: studioRoutes[studio.name],
    group: studioGroupOf[studio.name],
    status: studio.name === "AI Image Studio" ? "Planned · not available" : "Local tools + opt-in AI Chat",
  })),
];

const AIArsenal = () => {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-7xl space-y-8 px-1 pb-16 pt-4 sm:px-6 lg:px-8">
        <WorkspaceCaptureLink title="AI Arsenal" />
        <section className="min-w-0 rounded-3xl border border-primary/20 eternyx-arsenal-hero p-5 sm:p-10">
          <div className="max-w-3xl">
            <Badge variant="outline" className="border-primary/30 bg-primary/10 text-primary">
              AI ARSENAL · CAPABILITY HUB
            </Badge>
            <h1 className="mt-5 flex items-center gap-3 text-[length:var(--eternyx-type-display)] font-semibold tracking-tight">
              <BrainCircuit className="h-9 w-9 shrink-0 text-primary sm:h-12 sm:w-12" />
              AI Arsenal
            </h1>
            <p className="mt-5 text-base leading-relaxed text-foreground sm:text-lg">
              A single home for ETERNYX AI experiences: conversation, document intelligence,
              creative media, and responsible AI-powered workflows.
            </p>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              Explore the eight planned studios below. We show implementation and activation status honestly;
              a roadmap card does not mean its provider, backend, or paid capability is enabled.
            </p>
          </div>
        </section>

        <section>
          <div className="mb-5">
            <p className="text-sm font-semibold tracking-wide text-primary">Current foundation</p>
            <h2 className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold">Existing AI workspace</h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">The current conversation and document workspace remains available while the dedicated studios are built.</p>
          </div>

          <Card className="min-w-0 border-border bg-card text-foreground">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="rounded-xl border border-primary/20 bg-primary/10 p-3 text-primary">
                  <MessageSquareText className="h-6 w-6" />
                </div>
                <Badge variant="outline" className="max-w-full whitespace-normal border-amber-400/30 text-amber-200">Backend activation pending</Badge>
              </div>
              <CardTitle className="pt-3 text-[length:var(--eternyx-type-h2)] font-semibold text-foreground">ETERNYX AI & Document Workspace</CardTitle>
              <CardDescription className="text-base leading-relaxed text-muted-foreground">
                The existing AI workspace includes conversational chat, saved sessions, and PDF/image document upload flows.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start gap-3 text-base text-foreground">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>Document-assisted workflows are represented in the existing interface and processing functions.</span>
              </div>
              <div className="flex items-start gap-3 text-base text-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span>AI chat checks the central credit system. Its database and function activation are intentionally still pending.</span>
              </div>
              <Button asChild className="min-h-11 h-auto w-full justify-between gap-2 whitespace-normal py-2 text-left bg-primary text-primary-foreground hover:bg-primary/90">
                <Link to="/eternyx-ai">Open ETERNYX AI <ArrowRight className="h-4 w-4 shrink-0" /></Link>
              </Button>
            </CardContent>
          </Card>
        </section>

        <section aria-labelledby="ai-studio-directory-heading">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-semibold tracking-wide text-primary">The studio roadmap</p>
              <h2 id="ai-studio-directory-heading" className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold">Eight AI studios</h2>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">One shared foundation, eight focused experiences. Planned studios are visible for orientation, not presented as live tools.</p>
            </div>
            <Badge variant="outline" className="max-w-full whitespace-normal border-primary/30 text-primary">8 studios · multi-provider architecture</Badge>
          </div>

          <ToolGroupDirectory
            label="Jump to an AI studio group"
            idPrefix="ai-group"
            groups={studioGroups.map((group) => ({ ...group, items: directory.filter((studio) => studio.group === group.id) }))}
            getKey={(studio) => studio.route}
            renderItem={(studio) => {
              const Icon = studio.icon;
              return (
                <Card className="flex w-full min-w-0 flex-col border-border bg-card/80 text-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50">
                  <CardHeader>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="rounded-xl border border-primary/20 bg-primary/10 p-3 text-primary"><Icon className="h-6 w-6" /></div>
                      <Badge variant="outline" className={"max-w-full whitespace-normal " + (studio.status === "Planned · not available" ? "border-border text-muted-foreground" : "border-primary/30 text-primary")}>{studio.status}</Badge>
                    </div>
                    <CardTitle className="pt-3 text-[length:var(--eternyx-type-h3)] font-semibold text-foreground">{studio.name}</CardTitle>
                    <CardDescription className="line-clamp-4 text-sm leading-relaxed text-muted-foreground" title={studio.description}>{studio.description}</CardDescription>
                  </CardHeader>
                  <CardContent className="mt-auto">
                    <Button asChild variant="outline" className="min-h-11 h-auto w-full justify-between gap-2 whitespace-normal py-2 text-left border-primary/30 bg-transparent text-primary hover:bg-primary/10">
                      <Link to={studio.route}>Open {studio.name} <ArrowRight className="h-4 w-4 shrink-0" /></Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            }}
          />
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <Workflow className="h-5 w-5 text-emerald-300" />
            <h2 className="font-semibold text-foreground">Connected to the wider ecosystem</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            All AI studios will share the same identity, permissions, and entitlement foundation as the rest of ETERNYX.
            AI Agents will define plans and boundaries; Automation will handle external execution with explicit user approval and execution history—not simulated actions.
          </p>
          <Button asChild variant="outline" className="mt-4 min-h-11 h-auto whitespace-normal py-2 border-border bg-background text-foreground hover:bg-accent">
            <Link to="/explore">Explore all six pillars <ArrowRight className="ml-2 h-4 w-4 shrink-0" /></Link>
          </Button>
        </section>
      </div>
    </div>
  );
};

export default AIArsenal;
