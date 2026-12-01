import { useEffect, useRef, useState } from "react";
import { cpuVideoDurations, durationPlanJson, readCpuDurationPlan } from "@/lib/ai/cpu-duration-plan.mjs";

export default function CpuDurationPlan() {
  const [plan, setPlan] = useState<ReturnType<typeof readCpuDurationPlan> | null>(null);
  const [seconds, setSeconds] = useState(16);
  const [error, setError] = useState("");
  const [download, setDownload] = useState("");
  const version = useRef(0);

  useEffect(() => {
    if (!plan) { setDownload(""); return; }
    const blob = new Blob([durationPlanJson(plan, seconds)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    setDownload(url);
    return () => URL.revokeObjectURL(url);
  }, [plan, seconds]);

  async function load(file?: File) {
    const current = ++version.current;
    setError("");
    setPlan(null);
    if (!file) return;
    try {
      if (file.size > 32768) throw new Error();
      const parsed = readCpuDurationPlan(await file.text());
      if (version.current !== current) return;
      setSeconds(parsed.seconds);
      setPlan(parsed);
    } catch {
      if (version.current === current) setError("Choose a V29 plan JSON file of up to 32 KiB.");
    }
  }

  return <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="cpu-duration-title">
    <h2 id="cpu-duration-title" className="text-xl font-semibold">CPU animation duration</h2>
    <p className="text-sm text-muted-foreground">Open a V29 image animation plan to set its playback length. Preview the updated plan in the local CPU renderer before rendering.</p>
    <label className="block space-y-2"><span>Animation plan</span>
      <input type="file" accept=".json,application/json" className="block max-w-full" onChange={event => void load(event.target.files?.[0])} />
    </label>
    {error && <p role="alert">{error}</p>}
    {plan && <div className="flex flex-wrap items-end gap-4">
      <label className="grid gap-1">Duration
        <select value={seconds} className="rounded-md border bg-background p-2" onChange={event => setSeconds(Number(event.target.value))}>
          {cpuVideoDurations.map((n: number) => <option key={n} value={n}>{n} seconds</option>)}
        </select>
      </label>
      {download && <a className="rounded-md border px-4 py-2" download={`animation-${seconds}s.json`} href={download}>Download render plan</a>}
    </div>}
  </section>;
}
