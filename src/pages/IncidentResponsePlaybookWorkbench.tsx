import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Download, Plus, Siren, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { buildIncidentReport, INCIDENT_PLAYBOOKS, summarizeIncident, validateIncident, validateTimelineEntry } from "@/lib/incidentResponseUtils.mjs";

import { exportIncidentDraft } from "@/lib/securityIncidentHandoff.mjs";

type TimelineEntry = ReturnType<typeof validateTimelineEntry>;

const initialIncident = { title: "New incident (draft)", type: "service_disruption", severity: "medium", status: "declared", commander: "", affectedServices: "", summary: "" };
const severityStyles: Record<string, string> = { critical: "border-rose-500/40 bg-rose-500/10 text-rose-200", high: "border-orange-500/40 bg-orange-500/10 text-orange-200", medium: "border-amber-500/40 bg-amber-500/10 text-amber-200", low: "border-slate-700 bg-slate-800 text-slate-300" };

export default function IncidentResponsePlaybookWorkbench() {
  const [incident, setIncident] = useState(initialIncident);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [completed, setCompleted] = useState<number[]>([]);
  const [entry, setEntry] = useState({ action: "", owner: "", timestamp: new Date().toISOString().slice(0, 16) });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const playbook = INCIDENT_PLAYBOOKS[incident.type as keyof typeof INCIDENT_PLAYBOOKS];
  const summary = useMemo(() => {
    try { return summarizeIncident({ incident, timeline, completedActions: completed }); }
    catch { return summarizeIncident({ incident: { ...initialIncident, type: incident.type }, timeline, completedActions: completed }); }
  }, [incident, timeline, completed]);
  const addTimelineEntry = () => {
    try {
      const valid = validateTimelineEntry(entry);
      if (timeline.length >= 200) throw new Error("Timeline supports up to 200 entries.");
      setTimeline(current => [...current, valid].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)));
      setEntry(v => ({ ...v, action: "", owner: "" })); setError(""); setNotice("Timeline entry recorded.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to add timeline entry."); }
  };
  const toggleAction = (index: number) => setCompleted(current => current.includes(index) ? current.filter(value => value !== index) : [...current, index]);
  const exportReport = () => {
    try {
      validateIncident(incident);
      const url = URL.createObjectURL(new Blob([buildIncidentReport({ incident, timeline, completedActions: completed })], { type: "text/markdown;charset=utf-8" }));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = "eternyx-incident-response-record.md"; anchor.click(); URL.revokeObjectURL(url);
      setNotice("Incident response record exported.");
    } catch (e) { setError(e instanceof Error ? e.message : "Complete the incident details before exporting."); }
  };
  const exportDraft = () => {
    try {
      const raw = exportIncidentDraft({ incident, timeline, completedActions: completed });
      const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
      try {
        const anchor = document.createElement("a"); anchor.href = url; anchor.download = "eternyx-incident-draft.json"; anchor.click();
      } finally { URL.revokeObjectURL(url); }
      setError(""); setNotice("Incident draft exported. Keep the file private; it has not been saved to your account.");
    } catch (e) { setError(e instanceof Error ? e.message : "Incident draft could not be exported."); }
  };
  return <div className="min-h-screen bg-[#050914] text-slate-100"><div className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6 lg:px-8">
    <Link to="/cybersecurity" className="inline-flex items-center gap-2 text-sm text-cyan-300 hover:text-cyan-200"><ArrowLeft className="h-4 w-4" /> Cybersecurity Hub</Link>
    <section className="rounded-3xl border border-rose-400/20 bg-gradient-to-br from-slate-900 via-[#101326] to-rose-950/30 p-6 sm:p-9"><div className="flex items-start gap-4"><div className="rounded-2xl border border-rose-300/20 bg-rose-300/10 p-3 text-rose-200"><Siren className="h-7 w-7" /></div><div><p className="text-xs font-semibold uppercase tracking-[0.24em] text-rose-300">Cybersecurity · Incident response</p><h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">Incident Response Playbook Workbench</h1><p className="mt-3 max-w-3xl text-sm leading-7 text-slate-300">Coordinate a structured response with scenario-specific checklists, an accountable incident lead, a timestamped timeline, and an exportable incident record.</p></div></div><div className="mt-5 flex flex-wrap gap-2 text-xs text-slate-300"><span className="rounded-full border border-rose-300/20 bg-rose-300/10 px-3 py-1">5 defensive playbooks</span><span className="rounded-full border border-rose-300/20 bg-rose-300/10 px-3 py-1">Up to 200 timeline entries</span><span className="rounded-full border border-rose-300/20 bg-rose-300/10 px-3 py-1">Markdown export</span></div></section>
    <Card className="border-slate-800 bg-slate-900/70 text-slate-100"><CardHeader><CardTitle className="text-white">1. Incident briefing</CardTitle><CardDescription className="text-slate-400">Record the incident context and assign a response lead. Do not include passwords, tokens, or sensitive personal data.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="incident-title">Incident title</Label><Input id="incident-title" maxLength={180} value={incident.title} onChange={e => setIncident(v => ({ ...v, title: e.target.value }))} placeholder="e.g. Production API availability incident" className="border-slate-700 bg-slate-950 text-white" /></div>
      <div className="space-y-2"><Label htmlFor="incident-type">Scenario playbook</Label><select id="incident-type" value={incident.type} onChange={e => { setIncident(v => ({ ...v, type: e.target.value })); setCompleted([]); }} className="h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 text-sm text-white">{Object.entries(INCIDENT_PLAYBOOKS).map(([key, value]) => <option key={key} value={key}>{(value as any).label}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="incident-severity">Severity</Label><select id="incident-severity" value={incident.severity} onChange={e => setIncident(v => ({ ...v, severity: e.target.value }))} className="h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 text-sm text-white"><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></div>
      <div className="space-y-2"><Label htmlFor="incident-status">Response status</Label><select id="incident-status" value={incident.status} onChange={e => setIncident(v => ({ ...v, status: e.target.value }))} className="h-10 w-full rounded-md border border-slate-700 bg-slate-950 px-3 text-sm text-white"><option value="declared">Declared</option><option value="investigating">Investigating</option><option value="contained">Contained</option><option value="recovering">Recovering</option><option value="resolved">Resolved</option></select></div>
      <div className="space-y-2"><Label htmlFor="incident-commander">Incident commander / lead</Label><Input id="incident-commander" maxLength={120} value={incident.commander} onChange={e => setIncident(v => ({ ...v, commander: e.target.value }))} placeholder="Response lead" className="border-slate-700 bg-slate-950 text-white" /></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="incident-scope">Affected services / scope</Label><Input id="incident-scope" maxLength={500} value={incident.affectedServices} onChange={e => setIncident(v => ({ ...v, affectedServices: e.target.value }))} placeholder="Systems, services, business units, or known scope" className="border-slate-700 bg-slate-950 text-white" /></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="incident-summary">Situation summary</Label><Textarea id="incident-summary" maxLength={4000} value={incident.summary} onChange={e => setIncident(v => ({ ...v, summary: e.target.value }))} placeholder="What is known, when it began, current impact, and what remains uncertain..." className="min-h-24 border-slate-700 bg-slate-950 text-white" /></div>
    </CardContent></Card>
    <section className="space-y-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">2. Response checklist</p><h2 className="mt-1 text-2xl font-bold text-white">Scenario playbook</h2><p className="mt-1 text-sm text-slate-400">Use this as a guide alongside your organization's approved incident procedures.</p></div>
      <Card className="border-slate-800 bg-slate-900/70 text-slate-100"><CardHeader><div className="flex flex-wrap items-center justify-between gap-3"><div><CardTitle className="text-white">{playbook.label}</CardTitle><CardDescription className="text-slate-400">Check actions as your team completes and evidences them.</CardDescription></div><span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-sm text-cyan-200">{summary.completedActions}/{summary.playbookActions} complete</span></div></CardHeader><CardContent className="space-y-3">{playbook.actions.map((action, index) => <label key={action} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 hover:border-cyan-400/30"><input type="checkbox" checked={completed.includes(index)} onChange={() => toggleAction(index)} className="mt-1 h-4 w-4 accent-cyan-400" /><span className={"text-sm leading-6 " + (completed.includes(index) ? "text-slate-500 line-through" : "text-slate-200")}>{action}</span></label>)}</CardContent></Card>
    </section>
    <section className="space-y-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">3. Event chronology</p><h2 className="mt-1 text-2xl font-bold text-white">Incident timeline</h2><p className="mt-1 text-sm text-slate-400">Record key observations, decisions, containment steps, and communications in chronological order.</p></div>
      <Card className="border-slate-800 bg-slate-900/70 text-slate-100"><CardContent className="space-y-4 p-5"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="timeline-time">Date and time</Label><Input id="timeline-time" type="datetime-local" value={entry.timestamp} onChange={e => setEntry(v => ({ ...v, timestamp: e.target.value }))} className="border-slate-700 bg-slate-950 text-white" /></div><div className="space-y-2"><Label htmlFor="timeline-owner">Owner (optional)</Label><Input id="timeline-owner" maxLength={120} value={entry.owner} onChange={e => setEntry(v => ({ ...v, owner: e.target.value }))} placeholder="Person or team" className="border-slate-700 bg-slate-950 text-white" /></div><div className="space-y-2 sm:col-span-2"><Label htmlFor="timeline-action">Event / action / decision</Label><Textarea id="timeline-action" maxLength={1000} value={entry.action} onChange={e => setEntry(v => ({ ...v, action: e.target.value }))} placeholder="Record what happened, what was decided, and any evidence reference..." className="min-h-20 border-slate-700 bg-slate-950 text-white" /></div></div>{error && <p role="alert" className="text-sm text-rose-300">{error}</p>}{notice && <p role="status" aria-live="polite" className="text-sm text-cyan-200">{notice}</p>}<Button onClick={addTimelineEntry} disabled={!entry.action.trim()} className="bg-cyan-400 font-semibold text-slate-950 hover:bg-cyan-300"><Plus className="mr-2 h-4 w-4" /> Add timeline entry</Button></CardContent></Card>
      {timeline.length ? <div className="space-y-3">{timeline.map((item, index) => <div key={item.timestamp + index} className="flex gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4"><Clock3 className="mt-1 h-4 w-4 shrink-0 text-cyan-300" /><div><p className="text-xs text-cyan-200">{item.timestamp}{item.owner ? " · " + item.owner : ""}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">{item.action}</p></div></div>)}</div> : <p className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-slate-500">No timeline events recorded yet.</p>}
    </section>
    <section className="grid gap-4 sm:grid-cols-2"><Card className="border-slate-800 bg-slate-900/70"><CardHeader><CardTitle className="text-white">Response snapshot</CardTitle></CardHeader><CardContent className="space-y-3 text-sm"><div className="flex items-center justify-between"><span className="text-slate-400">Severity</span><span className={"rounded-full border px-2 py-1 text-xs uppercase " + severityStyles[incident.severity]}>{incident.severity}</span></div><div className="flex items-center justify-between"><span className="text-slate-400">Status</span><span className="text-white">{incident.status}</span></div><div className="flex items-center justify-between"><span className="text-slate-400">Timeline entries</span><span className="text-white">{summary.timelineEntries}</span></div><div className="flex items-center justify-between"><span className="text-slate-400">Actions remaining</span><span className="text-white">{summary.remainingActions}</span></div></CardContent></Card><Card className="border-slate-800 bg-slate-900/70"><CardHeader><CardTitle className="text-white">Export incident record</CardTitle><CardDescription className="text-slate-400">Download the briefing, checklist progress, and timeline as Markdown.</CardDescription></CardHeader><CardContent><Button onClick={exportReport} disabled={!incident.title.trim() || incident.title === "New incident (draft)"} className="w-full bg-violet-400 font-semibold text-slate-950 hover:bg-violet-300"><Download className="mr-2 h-4 w-4" /> Export response record</Button></CardContent></Card></section>
    <Card className="border-border bg-card text-foreground"><CardHeader><CardTitle>Continue as a private investigation</CardTitle><CardDescription>Export a validated draft and import it into an owned, attested engagement. Imported events and checklist claims require analyst review; no automatic save, evidence link or closure.</CardDescription></CardHeader><CardContent className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={exportDraft} disabled={!incident.title.trim() || incident.title === "New incident (draft)"}><Download className="mr-2 h-4 w-4" />Export private investigation draft</Button><Link to="/cybersecurity/investigations" className="text-primary underline">Open private investigations</Link><p className="w-full text-xs text-muted-foreground">The file contains incident details in plain JSON. Store it securely; do not include secrets. Private import supports up to 100 timeline events.</p></CardContent></Card>
    <div className="rounded-xl border border-amber-500/20 bg-slate-900/40 p-4 text-sm leading-6 text-slate-400">Operational limits: this is a manual coordination workspace stored only in the current browser session. It does not receive alerts, connect to SIEM/EDR tools, execute containment actions, notify responders, or verify recovery. Follow your organization's approved procedures and preserve evidence.</div>
  </div></div>;
}
