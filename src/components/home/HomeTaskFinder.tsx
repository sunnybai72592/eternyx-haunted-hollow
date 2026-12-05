import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, Search, X } from "lucide-react";
import tools from "@/data/toolRegistry.json";
import { findHomeTaskChoices } from "@/lib/homeTaskDiscovery.mjs";

type Choice = { name: string; route: string; detail?: string };

const examples = ["Check my domain", "Make a video", "Learn something"];

export default function HomeTaskFinder() {
  const [query, setQuery] = useState("");
  const [choices, setChoices] = useState<Choice[] | null>(null);

  function submit(value: string) {
    setQuery(value);
    const found = findHomeTaskChoices(value, tools);
    setChoices(found);
  }

  const resultCount = choices?.length ?? 0;
  const canSearch = query.trim().length > 0;
  const clearSearch = () => { setQuery(""); setChoices(null); };

  return (
    <div className="min-w-0">
      <form onSubmit={event => { event.preventDefault(); if (canSearch) submit(query.trim()); }}>
        <label htmlFor="home-task" className="mb-3 block text-sm font-semibold text-foreground">Describe your task</label>
        <div className="relative flex flex-col gap-2 rounded-xl border border-border bg-background/60 p-2 transition focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/5 sm:flex-row">
          <Search aria-hidden="true" className="absolute left-5 top-[1.35rem] h-4 w-4 -translate-y-1/2 text-muted-foreground sm:top-1/2" />
          <input
            id="home-task"
            type="search"
            autoComplete="off"
            aria-describedby="home-task-hint"
            aria-controls="home-task-results"
            value={query}
            onChange={event => { setQuery(event.target.value); setChoices(null); }}
            maxLength={240}
            placeholder="For example: turn this image into a video"
            className="min-h-12 min-w-0 flex-1 rounded-lg bg-transparent pl-10 pr-10 text-base text-foreground placeholder:text-muted-foreground/70 focus-visible:outline-none sm:pr-3"
          />
          {query && <button type="button" onClick={clearSearch} aria-label="Clear task search and suggestions" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground sm:right-[8.6rem]"><X className="h-4 w-4" /></button>}
          <button type="submit" disabled={!canSearch} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-bold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40">
            Find my tool <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span id="home-task-hint" className="text-xs text-muted-foreground"><span className="sr-only">Results are suggestions, not executed tools. </span>Try:</span>
        {examples.map(example => <button key={example} type="button" onClick={() => submit(example)} className="min-h-9 rounded-md text-xs font-medium text-muted-foreground underline decoration-border underline-offset-4 transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{example}</button>)}
      </div>
      <div id="home-task-results" role="status" aria-live="polite" aria-atomic="true">
        {choices && (
          <div className="mt-4 rounded-xl border border-border bg-card/70 p-4">
            <p className="text-xs font-medium text-muted-foreground">{resultCount ? `${resultCount} suggested ${resultCount === 1 ? "tool" : "tools"}` : "No matching tool found"}</p>
            {choices.length ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {choices.map(choice => (
                  <Link key={choice.route} className="group flex min-h-14 items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/50 px-3 py-2 text-sm font-semibold text-foreground transition hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" to={choice.route}>
                    <span>{choice.name}{choice.detail && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{choice.detail}</span>}</span>
                    <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0 text-primary" />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-foreground">Try a shorter description, or browse the complete atlas.</p>
                <Link to="/explore" className="inline-flex min-h-10 items-center gap-2 rounded-md text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Browse all worlds <ArrowRight className="h-4 w-4" /></Link>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
