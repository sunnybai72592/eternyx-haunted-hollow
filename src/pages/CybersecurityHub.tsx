import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import WorkspaceCaptureLink from "@/components/workspace/WorkspaceCaptureLink";
import {
  Activity, ArrowRight, BookOpen, Bug, ChevronRight, Cloud, Crosshair, FileCheck2,
  Fingerprint, Globe2, KeyRound, LockKeyhole, Network, Radar, Search,
  Shield, ShieldAlert, ShieldCheck, Siren, Workflow, Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Destination = {
  name: string;
  description: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  category: string;
  kind: "Workbench" | "Learning";
  mode: "Local review" | "Provider-backed" | "Account workspace" | "Limited telemetry" | "Local lab" | "Deployment-gated" | "Learning resources";
  limitation: string;
};

const domains = [
  {
    id: "intelligence",
    number: "01",
    title: "Security intelligence",
    description: "Build context around domains, assets, exposure, and the signals defenders can verify.",
    icon: Radar,
    href: "/vulnerability-scanner",
    capabilities: ["Public CVE records", "CVSS data", "CPE version criteria"],
  },
  {
    id: "web",
    number: "02",
    title: "Web & application security",
    description: "Review application security posture, browser-facing controls, and architecture threats.",
    icon: Globe2,
    href: "/cybersecurity/web-security",
    capabilities: ["Security headers", "Threat modeling", "Web assessment"],
  },
  {
    id: "network",
    number: "03",
    title: "Network & infrastructure",
    description: "Link authorized engagement scope, private evidence snapshots, and analyst-owned remediation workflows.",
    icon: Network,
    href: "/cybersecurity/assessment-remediation",
    capabilities: ["Assessment register", "Evidence tracking", "Remediation ownership"],
  },
  {
    id: "cloud",
    number: "04",
    title: "Cloud identity & access",
    description: "Inspect IAM policies and trust relationships before excessive permissions become exposure.",
    icon: Cloud,
    href: "/cybersecurity/aws-iam-policy",
    capabilities: ["Wildcard permissions", "Role trust", "Least privilege"],
  },
  {
    id: "operations",
    number: "05",
    title: "Response & operations",
    description: "Coordinate incident playbooks and review the limited, verified security events ETERNYX records.",
    icon: Siren,
    href: "/cybersecurity/incident-playbooks",
    capabilities: ["Response playbooks", "Event review", "Operational evidence"],
  },
  {
    id: "learning",
    number: "06",
    title: "Hands-on labs & knowledge",
    description: "Practice web development, defensive security analysis, and vulnerability concepts in isolated browser exercises.",
    icon: BookOpen,
    href: "/labs",
    capabilities: ["Interactive workstations", "Isolated previews", "Guided security practice"],
  },
];

const destinations: Destination[] = [
  {
    name: "CVE research workbench",
    description: "Search public NVD CVE records by vendor, software product, and version; review CPE criteria before confirming applicability.",
    href: "/vulnerability-scanner",
    icon: Bug,
    category: "Security intelligence",
    kind: "Workbench",
    mode: "Provider-backed",
    limitation: "NVD research requires a working authenticated backend; it does not inspect a live target.",
  },
  {
    name: "Black Hat Pentesting",
    description: "Plan authorized security engagements and launch the real assessment workbenches currently available in ETERNYX.",
    href: "/black-hat-pentesting",
    icon: Crosshair,
    category: "Authorized offensive security",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Sign-in required. Engagement metadata and evidence are recorded; active tests require separate authorization.",
  },
  {
    name: "Web application security readiness",
    description: "Review browser-facing security controls and application configuration signals.",
    href: "/cybersecurity/web-security",
    icon: ShieldCheck,
    category: "Application security",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Offline analysis of pasted configuration only; no live request, crawler, or exploit test.",
  },
  {
    name: "STRIDE threat modeling",
    description: "Map assets, entry points, trust boundaries, and security threats.",
    href: "/cybersecurity/threat-modeling",
    icon: Workflow,
    category: "Architecture security",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Local STRIDE model and export; not a discovered or verified deployment weakness.",
  },
  {
    name: "Security case intelligence & version review",
    description: "Review private case snapshots, triage overdue findings, and compare remediation changes between versions.",
    href: "/cybersecurity/case-intelligence",
    icon: Activity,
    category: "Security governance",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Authenticated, owner-scoped snapshot reviews only. Priority points reflect analyst inputs; no live scanning, SOC, or independently verified risk scoring.",
  },
  {
    name: "Indexed security case ledger (staging gated)",
    description: "Manage owner-scoped relational assets, findings, remediation status and history once the reviewed database schema is deployed.",
    href: "/cybersecurity/case-ledger",
    icon: FileCheck2,
    category: "Security governance",
    kind: "Workbench",
    mode: "Deployment-gated",
    limitation: "This route checks for reviewed database tables and fails closed when unavailable. Production migration has not been deployed or verified.",
  },
  {
    name: "Cybersecurity release readiness",
    description: "Review a real two-account staging isolation report and the remaining migration and production release blockers.",
    href: "/cybersecurity/release-readiness",
    icon: ShieldCheck,
    category: "Security governance",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Imported JSON is not independently attested; production remains blocked until staging acceptance, migration review, rollback, and named sign-off.",
  },
  {
    name: "Private evidence handoff and offline verification",
    description: "Create a redacted checksum-protected evidence handoff, verify packet consistency and compare independently supplied evidence files locally.",
    href: "/cybersecurity/evidence-handoff",
    icon: FileCheck2,
    category: "Security governance",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "No server sharing, recipient authorization, digital signature or custody certification. A checksum verifies packet consistency only.",
  },
  {
    name: "Private evidence provenance and SHA-256",
    description: "Hash actual private evidence bytes, compare repeat downloads, trace investigation references and export a local verification manifest.",
    href: "/cybersecurity/evidence-provenance",
    icon: FileCheck2,
    category: "Security governance",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Locally observed hashes are not trusted server attestations or legal chain of custody. Private read-only metadata and explicit file downloads.",
  },
  {
    name: "Unified private security cases",
    description: "Review real private assessment and investigation versions together by the same declared in-scope target, with analyst-only triage and history.",
    href: "/cybersecurity/unified-cases",
    icon: FileCheck2,
    category: "Security governance",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Only validated, explicitly reviewed versions contribute to counts. Matching target strings are not a formal case link; no live scanning, alerts, or response automation.",
  },
  {
    name: "Private security investigations",
    description: "Track an authorized investigation timeline, assigned actions, linked private evidence and documented closure decisions.",
    href: "/cybersecurity/investigations",
    icon: FileCheck2,
    category: "Security operations",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Owner-scoped private case versions using existing evidence storage. Events and outcomes are analyst-entered; no live detection or automated containment.",
  },
  {
    name: "Private assessment cases",
    description: "Work from attested pentest scope, manage analyst findings and remediation, and save versioned private evidence snapshots.",
    href: "/cybersecurity/cases",
    icon: FileCheck2,
    category: "Security governance",
    kind: "Workbench",
    mode: "Account workspace",
    limitation: "Requires signed-in, attested engagement; snapshots are owner-protected but findings and retests are analyst-reported, not independently verified.",
  },
  {
    name: "Assessment & remediation",
    description: "Record findings, evidence, accountable owners, severity, and validation notes.",
    href: "/cybersecurity/assessment-remediation",
    icon: FileCheck2,
    category: "Security governance",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Local findings register and export; it is not an automatic scanner or shared persistent case system.",
  },
  {
    name: "AWS IAM policy review",
    description: "Inspect policy scope, wildcard permissions, sensitive actions, and role trust.",
    href: "/cybersecurity/aws-iam-policy",
    icon: LockKeyhole,
    category: "Cloud security",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Analyzes pasted policies offline; does not access an AWS account or verify effective permissions.",
  },
  {
    name: "Incident response playbooks",
    description: "Coordinate response checklists, ownership, timelines, and incident reports.",
    href: "/cybersecurity/incident-playbooks",
    icon: Siren,
    category: "Security operations",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Manual coordination and local report export; no automatic containment or live incident feed.",
  },
  {
    name: "Platform security events",
    description: "Review selected authorization events recorded by ETERNYX backend services.",
    href: "/threat-monitoring",
    icon: Activity,
    category: "Platform monitoring",
    kind: "Workbench",
    mode: "Limited telemetry",
    limitation: "Only selected ETERNYX authorization events may be stored; administrator access is restricted.",
  },
  {
    name: "ETERNYX Labs",
    description: "Ten browser-based development and security workstations, including XSS, headers, SQL parameterization, and access-control exercises.",
    href: "/labs",
    icon: BookOpen,
    category: "Hands-on learning",
    kind: "Learning",
    mode: "Local lab",
    limitation: "Browser workstations run locally; they do not expose a live remote vulnerable service.",
  },
  {
    name: "Security knowledge hub",
    description: "Build security knowledge through the learning resources currently available.",
    href: "/knowledge",
    icon: BookOpen,
    category: "Learning",
    kind: "Learning",
    mode: "Learning resources",
    limitation: "Educational content, not operational detection or certification.",
  },
  {
    name: "API security configuration review",
    description: "Analyze pasted OpenAPI 3.x, CORS, JWT, headers and authorization settings with exportable findings.",
    href: "/developer-studio/api-security",
    icon: Globe2,
    category: "API security",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Offline review of supplied JSON/configuration; no API traffic or credential testing.",
  },
  {
    name: "CI/CD pipeline security review",
    description: "Review workflow configuration for unsafe permissions and supply-chain practices.",
    href: "/developer-studio/cicd-security",
    icon: Workflow,
    category: "DevSecOps",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Static analysis of pasted CI workflows; does not execute pipelines or access repositories.",
  },
  {
    name: "PostgreSQL RLS policy review",
    description: "Review supplied SQL policies for likely row-level security gaps and export a report.",
    href: "/developer-studio/rls-security",
    icon: LockKeyhole,
    category: "Database security",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Offline SQL heuristics, not a live database RLS or tenant-isolation test.",
  },
  {
    name: "Zero-day response checklist",
    description: "Prepare patching, containment, visibility, and recovery procedures.",
    href: "/zero-day-protection",
    icon: ShieldAlert,
    category: "Security readiness",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Manual checklist only; no live zero-day protection or detection.",
  },
  {
    name: "Local AES encryption utility",
    description: "Encrypt and decrypt text locally in the browser using AES-256-GCM.",
    href: "/quantum-encryption",
    icon: KeyRound,
    category: "Cryptography",
    kind: "Workbench",
    mode: "Local review",
    limitation: "Historical route name: classical local encryption, not quantum or post-quantum cryptography.",
  },
  {
    name: "AI security question assistant",
    description: "Ask defensive security questions through the access-controlled backend assistant.",
    href: "/ai-powered-security",
    icon: Shield,
    category: "Security guidance",
    kind: "Workbench",
    mode: "Provider-backed",
    limitation: "Backend configuration required; not a malware scanner, live threat detector, or SOC.",
  },
  {
    name: "Server-verified CTF casefiles",
    description: "Practice forensic challenges with authenticated server-side flag verification.",
    href: "/labs/verified",
    icon: Fingerprint,
    category: "Hands-on learning",
    kind: "Learning",
    mode: "Provider-backed",
    limitation: "Sign-in and deployed CTF backend required; this is not an internet-exposed vulnerable target.",
  },
  {
    name: "Local HTTP cyber range",
    description: "Explore isolated, intentional vulnerabilities using an opt-in local Docker runtime.",
    href: "/labs/range",
    icon: Network,
    category: "Hands-on learning",
    kind: "Learning",
    mode: "Local lab",
    limitation: "Requires local Docker and supervised opt-in; no public hosted attack range.",
  },
  {
    name: "Hosted range session readiness",
    description: "Inspect authenticated cyber-range reservations and provider readiness.",
    href: "/labs/sessions",
    icon: LockKeyhole,
    category: "Range operations",
    kind: "Workbench",
    mode: "Deployment-gated",
    limitation: "Public hosted session start/access remains disabled until independently approved and deployed.",
  },
  {
    name: "Authenticated DNS analysis",
    description: "Inspect DNS records with the existing backend analyzer and its stated coverage limits.",
    href: "/cybersecurity/dns",
    icon: Radar,
    category: "Domain security",
    kind: "Workbench",
    mode: "Provider-backed",
    limitation: "Sign-in and a deployed DNS Edge Function required; reports do not prove domain security.",
  },
];


const journey = [
  { step: "01", title: "Research the exposure", href: "/vulnerability-scanner", detail: "Review published CVE evidence; do not mistake a public record for a confirmed target vulnerability." },
  { step: "02", title: "Document the threat", href: "/cybersecurity/threat-modeling", detail: "Map the relevant assets, trust boundaries, and hypotheses before testing." },
  { step: "03", title: "Authorize the engagement", href: "/black-hat-pentesting", detail: "Record ownership, written scope, permitted methods, and evidence in your private engagement." },
  { step: "03A", title: "Save the private case", href: "/cybersecurity/cases", detail: "Record scoped assets, findings and retests, then store an auditable private snapshot." },
  { step: "04", title: "Record remediation", href: "/cybersecurity/assessment-remediation", detail: "Register verified findings, assign an owner, and export a report for retest." },
] as const;

const modes = ["All execution types", "Local review", "Provider-backed", "Account workspace", "Limited telemetry", "Local lab", "Deployment-gated", "Learning resources"] as const;

const destinationGroups = [
  { id: "defend", title: "Defend & govern", summary: "Readiness, governance and day-to-day operations.", categories: ["Security governance", "Security readiness", "Security guidance", "Platform monitoring", "Security operations"] },
  { id: "build", title: "Build secure software", summary: "Applications, APIs, data, cloud and pipelines.", categories: ["API security", "Application security", "Architecture security", "Database security", "DevSecOps", "Cryptography", "Cloud security", "Domain security"] },
  { id: "investigate", title: "Investigate & assess", summary: "Authorized testing and threat intelligence.", categories: ["Authorized offensive security", "Security intelligence"] },
  { id: "practice", title: "Practice & learn", summary: "Hands-on ranges, challenges and study.", categories: ["Hands-on learning", "Learning", "Range operations"] },
];

const CybersecurityHub = () => {
  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<(typeof modes)[number]>("All execution types");
  const normalizedQuery = query.trim().toLowerCase();

  const filteredDomains = useMemo(
    () => domains.filter((domain) =>
      [domain.title, domain.description, ...domain.capabilities].join(" ").toLowerCase().includes(normalizedQuery),
    ),
    [normalizedQuery],
  );

  const filteredDestinations = useMemo(
    () => destinations.filter((destination) =>
      (modeFilter === "All execution types" || destination.mode === modeFilter) &&
      [destination.name, destination.description, destination.category, destination.kind, destination.mode, destination.limitation]
        .join(" ").toLowerCase().includes(normalizedQuery),
    ),
    [normalizedQuery, modeFilter],
  );

  const groupedDestinations = useMemo(() => {
    const known = new Set(destinationGroups.flatMap((group) => group.categories));
    return [
      ...destinationGroups.map((group) => ({ ...group, items: filteredDestinations.filter((d) => group.categories.includes(d.category)) })),
      { id: "more", title: "More workbenches", summary: "Additional focused tools.", categories: [], items: filteredDestinations.filter((d) => !known.has(d.category)) },
    ].filter((group) => group.items.length > 0);
  }, [filteredDestinations]);

  return (
    <div className="min-w-0 bg-background text-foreground">
      <div className="relative z-10 mx-auto max-w-7xl px-4 pt-4"><WorkspaceCaptureLink title="Cybersecurity Hub" /></div>
      <div className="relative mx-auto max-w-[1440px] space-y-10 px-1 py-5 sm:space-y-14 sm:px-6 sm:py-8 lg:px-10">
        <section aria-labelledby="cyber-hero-heading" className="grid min-w-0 gap-8 rounded-3xl border border-border bg-card p-4 sm:p-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)] lg:gap-10 lg:p-10">
          <div className="relative z-10 flex flex-col items-start justify-center">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-border bg-primary/10 px-3 py-1.5 text-sm font-semibold uppercase tracking-wide text-primary">
              <span className="h-2 w-2 rounded-full bg-primary" />
              ETERNYX / PILLAR 01
            </div>
            <div className="mb-5 flex items-center gap-3 text-muted-foreground">
              <Shield className="h-5 w-5 text-primary" />
              <span className="text-sm font-semibold uppercase tracking-wide">Cybersecurity ecosystem</span>
            </div>
            <h1 id="cyber-hero-heading" className="max-w-3xl text-[length:var(--eternyx-type-display)] font-semibold leading-[1.12] tracking-tight text-foreground">
              See the exposure.
              <span className="block text-primary">Understand the risk.</span>
              <span className="block text-foreground">Act with confidence.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-base">
              A connected workspace for defensive security intelligence, application review,
              cloud access analysis, assessment workflows, and incident readiness.
              Built around evidence, responsible testing, and honest results.
            </p>
            <div className="mt-6 flex w-full flex-col gap-3 xl:flex-row xl:flex-wrap">
              <Button asChild className="min-h-11 h-auto whitespace-normal bg-primary px-4 py-2.5 text-center font-semibold text-primary-foreground hover:bg-primary/90">
                <Link to="/vulnerability-scanner">Open exposure review <ArrowRight className="ml-2 h-4 w-4" /></Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11 h-auto whitespace-normal border-border bg-background px-4 py-2.5 text-center text-foreground hover:bg-muted">
                <Link to="/cybersecurity/assessment-remediation">Go to assessment workspace</Link>
              </Button>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-5 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Defensive by design</span>
              <span className="inline-flex items-center gap-2"><Fingerprint className="h-4 w-4 text-primary" /> Evidence-led workflows</span>
              <span className="inline-flex items-center gap-2"><Zap className="h-4 w-4 text-primary" /> Practical capabilities</span>
            </div>
          </div>

          <div className="relative flex min-w-0 flex-col justify-between rounded-2xl border border-border bg-background p-4 sm:p-6">
            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Workspace overview</p>
                <p className="mt-1 text-sm font-semibold text-foreground">Security operations map</p>
              </div>
              <Badge className="border border-emerald-300/20 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/10">Evidence first</Badge>
            </div>
            <div className="relative my-5 grid grid-cols-2 gap-2 sm:gap-3">
              {[
                { icon: Radar, label: "Intelligence", note: "Observe signals", tone: "text-primary bg-card border-border" },
                { icon: Globe2, label: "Application", note: "Review controls", tone: "text-primary bg-card border-border" },
                { icon: Cloud, label: "Cloud access", note: "Inspect permissions", tone: "text-primary bg-card border-border" },
                { icon: Siren, label: "Response", note: "Coordinate action", tone: "text-primary bg-card border-border" },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className={`rounded-xl border p-3 ${item.tone}`}>
                    <Icon className="h-4 w-4" />
                    <p className="mt-3 text-sm font-semibold text-foreground">{item.label}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{item.note}</p>
                  </div>
                );
              })}
            </div>
            <div className="relative rounded-xl border border-border bg-muted p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <LockKeyhole className="h-4 w-4 text-primary" />
                Responsible testing boundary
              </div>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                Use active security checks only on assets you own or are explicitly authorized to assess.
                Tool output reflects only the checks actually performed.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="cyber-domains-heading" className="space-y-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-primary">Navigate by mission</p>
              <h2 id="cyber-domains-heading" className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold tracking-tight text-foreground">Six connected security domains</h2>
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">Move from intelligence to assessment, from prevention to response. Each destination opens a focused workspace.</p>
            </div>
            <div className="relative w-full md:max-w-sm">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Find a domain or capability..."
                aria-label="Search cybersecurity domains and tools"
                className="h-11 border-border bg-card pl-9 text-foreground placeholder:text-muted-foreground focus-visible:ring-primary"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filteredDomains.map((domain) => {
              const Icon = domain.icon;
              return (
                <Link
                  key={domain.id}
                  to={domain.href}
                  className="group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold tracking-wide text-muted-foreground">{domain.number} / DOMAIN</span>
                    <span className="rounded-lg border border-border bg-muted p-2 text-primary transition-colors group-hover:border-primary/50 group-hover:bg-primary/10"><Icon className="h-5 w-5" /></span>
                  </div>
                  <h3 className="mt-5 text-lg font-semibold text-foreground">{domain.title}</h3>
                  <p className="mt-2 text-base leading-relaxed text-muted-foreground">{domain.description}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {domain.capabilities.map((capability) => (
                      <span key={capability} className="rounded-md border border-border bg-background px-2 py-1 text-sm text-muted-foreground">{capability}</span>
                    ))}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-border pt-4 text-sm font-semibold text-primary">
                    Open domain <ChevronRight className="h-4 w-4" />
                  </div>
                </Link>
              );
            })}
            {filteredDomains.length === 0 && (
              <div className="col-span-full rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No domains match “{query}”. Try a different search.
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="cyber-workbenches-heading" className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-primary">Go straight to work</p>
              <h2 id="cyber-workbenches-heading" className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold tracking-tight text-foreground">Security workbenches</h2>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">Focused tools and workflows with clearly defined purposes.</p>
            </div>
            <div className="flex flex-col gap-1.5 sm:items-end">
              <label htmlFor="cyber-execution-filter" className="text-sm text-muted-foreground">Filter by execution type</label>
              <select id="cyber-execution-filter" aria-label="Filter security workbenches by execution type" value={modeFilter} onChange={(event) => setModeFilter(event.target.value as (typeof modes)[number])} className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                {modes.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
              </select>
              <span role="status" className="text-sm text-muted-foreground">{filteredDestinations.length} of {destinations.length} destinations</span>
            </div>
          </div>

          <nav aria-label="Jump to a workbench group" className="flex flex-wrap gap-2">
            {groupedDestinations.map((group) => (
              <a key={group.id} href={`#cyber-group-${group.id}`} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border bg-card/70 px-3.5 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                {group.title}<span className="font-mono text-sm text-primary">{group.items.length}</span>
              </a>
            ))}
          </nav>

          <div className="space-y-10">
            {groupedDestinations.map((group, groupIndex) => (
              <div key={group.id} id={`cyber-group-${group.id}`} className="scroll-mt-28 space-y-4">
                <div className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-baseline sm:justify-between">
                  <h3 className="flex items-baseline gap-3 text-xl font-semibold tracking-tight text-foreground">
                    <span className="font-mono text-sm text-primary">0{groupIndex + 1}</span>{group.title}
                  </h3>
                  <p className="text-sm text-muted-foreground">{group.summary}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((destination) => {
                    const Icon = destination.icon;
                    return (
                      <Link
                        key={destination.href}
                        to={destination.href}
                        className="group flex min-w-0 flex-col rounded-2xl border border-border bg-card/80 p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="rounded-xl border border-primary/20 bg-primary/10 p-2.5 text-primary"><Icon className="h-5 w-5" /></span>
                          <Badge variant="outline" className={destination.mode === "Deployment-gated" ? "border-amber-300/30 text-amber-200" : "border-border text-primary"}>{destination.mode}</Badge>
                        </div>
                        <h4 className="mt-4 text-lg font-semibold leading-snug text-foreground">{destination.name}</h4>
                        <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{destination.description}</p>
                        <p className="mt-4 line-clamp-2 text-sm leading-relaxed text-muted-foreground/80" title={destination.limitation}><span className="font-semibold text-foreground/80">Scope: </span>{destination.limitation}</p>
                        <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-sm text-muted-foreground">
                          <span>{destination.category} · {destination.kind}</span>
                          <ArrowRight className="h-4 w-4 text-primary transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
            {filteredDestinations.length === 0 && (
              <div className="col-span-full rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                No workbenches match the current search and execution filter. Clear the search or select another execution type.
              </div>
            )}
          </div>
        </section>

        <section aria-labelledby="cyber-journey-heading" className="space-y-5">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-primary">Connected workflow</p>
            <h2 id="cyber-journey-heading" className="mt-2 text-[length:var(--eternyx-type-h1)] font-semibold tracking-tight text-foreground">From evidence to remediation</h2>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">A guided route across existing workbenches. These tools do not automatically share a completed case or run unauthorized tests; transfer verified evidence deliberately.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {journey.map((step) => (
              <Link key={step.step} to={step.href} className="group rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                <div className="flex items-center justify-between text-sm font-bold text-primary"><span>{step.step} / STEP</span><ArrowRight className="h-4 w-4" /></div>
                <h3 className="mt-4 font-semibold text-foreground">{step.title}</h3>
                <p className="mt-2 text-base leading-relaxed text-muted-foreground">{step.detail}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.3fr_.7fr]">
          <div className="rounded-2xl border border-border bg-card p-6 sm:p-7">
            <div className="flex items-center gap-2 text-primary"><ShieldAlert className="h-5 w-5" /><span className="text-sm font-semibold uppercase tracking-wide">Trust over theatrics</span></div>
            <h2 className="mt-4 max-w-xl text-xl font-semibold text-foreground sm:text-2xl">Security results should mean something.</h2>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
              ETERNYX distinguishes observed signals, user-provided evidence, and analysis from checks it does not perform.
              No invented scan results, fictional incidents, or unsupported security guarantees.
            </p>
          </div>
          <Link to="/knowledge" className="group flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary/50 hover:bg-card">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-primary">Keep building skill</p>
              <h3 className="mt-2 text-lg font-semibold text-foreground">Explore the knowledge hub</h3>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">Learn the principles behind stronger defensive decisions.</p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-primary" />
          </Link>
        </section>
      </div>
    </div>
  );
};

export default CybersecurityHub;
