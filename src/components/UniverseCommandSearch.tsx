import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Search, ArrowUpRight, Star, History } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Command, CommandInput, CommandItem, CommandList, CommandEmpty } from "@/components/ui/command";
import { useAuthStore } from "@/store/authStore";
import { ecosystemPillars } from "@/data/ecosystem";
import tools from "@/data/toolRegistry.json";
import { buildCommandDestinations, searchCommandDestinations } from "@/lib/commandDestinations.mjs";
import { commandSessionScope, destinationKey, resolveSavedDestinations, rememberDestination, toggleFavorite, FAVORITE_LIMIT, RECENT_LIMIT } from "@/lib/commandSession.mjs";

export function UniverseCommandSearch() {
  const { isAuthenticated, user, session } = useAuthStore();
  const scope = commandSessionScope(isAuthenticated, user?.id, session?.user?.id);
  // Changing the authenticated principal destroys the entire previous UI state,
  // including open dialog, favorites and history, before rendering new results.
  return <CommandSession key={scope} isAuthenticated={scope.startsWith("account:")} />;
}

function CommandSession({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "favorites" | "recent">("all");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const destinations = useMemo(() => buildCommandDestinations(tools, ecosystemPillars, isAuthenticated === true), [isAuthenticated]);
  const saved = useMemo(() => resolveSavedDestinations(favorites, destinations), [favorites, destinations]);
  const recentItems = useMemo(() => resolveSavedDestinations(recent, destinations), [recent, destinations]);
  const pool = view === "favorites" ? saved : view === "recent" ? recentItems : destinations;
  const results = useMemo(() => searchCommandDestinations(pool, query), [pool, query]);
  const current = destinations.find(item => item.route === location.pathname);
  const currentSaved = !!current && saved.some(item => destinationKey(item) === destinationKey(current));
  const changeOpen = (next: boolean) => { setOpen(next); if (!next) { setQuery(""); setView("all"); } };

  useEffect(() => { setOpen(false); setQuery(""); setView("all"); }, [location.key, isAuthenticated]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k" || event.repeat || event.defaultPrevented || event.isComposing) return;
      if (open) { event.preventDefault(); setOpen(false); setQuery(""); setView("all"); return; }
      const target = event.target;
      if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox']")) return;
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <button type="button" aria-label="Search Eternyx" aria-keyshortcuts="Control+K Meta+K"
          className="inline-flex h-10 min-h-10 max-w-full items-center gap-2 rounded-lg border border-border/80 bg-card/60 px-2.5 text-sm font-medium text-muted-foreground transition hover:border-primary/40 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary xl:px-3">
          <Search className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="hidden xl:inline">Search</span>
          <kbd className="hidden rounded border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground 2xl:inline">⌘ K</kbd>
        </button>
      </DialogTrigger>
      <DialogContent onOpenAutoFocus={event => { event.preventDefault(); searchRef.current?.focus(); }}
        className="eternyx-command-search w-[calc(100%_-_2rem)] max-w-xl max-h-[calc(100dvh_-_2rem)] min-w-0 grid-cols-[minmax(0,1fr)] overflow-y-auto gap-3 rounded-2xl p-4 sm:p-5">
        <DialogTitle className="pr-8">Search Eternyx</DialogTitle>
        <DialogDescription>Open an existing destination. Search never runs a tool or retrieves private records.</DialogDescription>
        <div role="group" aria-label="Destination views" className="flex flex-wrap gap-1.5">
          {(["all", "favorites", "recent"] as const).map(mode => (
            <button key={mode} type="button" aria-pressed={view === mode}
              onClick={() => { setView(mode); setQuery(""); searchRef.current?.focus(); }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border px-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {mode === "favorites" && <Star aria-hidden="true" className="h-4 w-4" />}
              {mode === "recent" && <History aria-hidden="true" className="h-4 w-4" />}
              {mode === "all" ? "All" : mode === "favorites" ? "Favorites" : "Recent"}
            </button>
          ))}
        </div>
        <Command label="Search destinations" shouldFilter={false} className="min-w-0 gap-2 overflow-visible rounded-none bg-transparent">
          <CommandInput ref={searchRef} aria-label="Search destinations" placeholder="Search tools, pillars, or pages…" value={query} onValueChange={setQuery} maxLength={120} />
          <CommandList className="max-h-[min(46dvh,360px)] rounded-xl border border-border bg-popover p-1">
            <CommandEmpty>{query || view === "all" ? "No matching destinations. Try another search." : view === "favorites" ? "No favorites yet. Save the current page below." : "No recent command destinations yet."}</CommandEmpty>
            {results.map(item => (
              <CommandItem key={item.route + ":" + item.title} value={item.route + ":" + item.title}
                onSelect={() => {
                  // Selection is limited to the current session's reviewed entries.
                  if (!destinations.includes(item)) return;
                  setRecent(previous => rememberDestination(previous, item, destinations, RECENT_LIMIT));
                  changeOpen(false);
                  navigate(item.route);
                }}
                className="min-h-12 cursor-pointer gap-3 px-3 py-2 data-[selected=true]:bg-muted data-[selected=true]:text-foreground">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{item.title}</div>
                  <div className="text-xs leading-relaxed opacity-90">{item.readiness ?? item.description}</div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              </CommandItem>
            ))}
          </CommandList>
        </Command>
        <div className="flex flex-wrap items-center gap-2">
          {current && (
            <button type="button" aria-pressed={currentSaved} disabled={!currentSaved && saved.length >= FAVORITE_LIMIT}
              onClick={() => setFavorites(previous => toggleFavorite(previous, current, destinations))}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 text-sm disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Star aria-hidden="true" className={currentSaved ? "h-4 w-4 fill-primary text-primary" : "h-4 w-4"} />
              {currentSaved ? "Remove current page from favorites" : "Save current page"}
            </button>
          )}
          {view === "favorites" && saved.length > 0 && <button type="button" onClick={() => setFavorites([])} className="min-h-11 rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary">Clear favorites</button>}
          {view === "recent" && recentItems.length > 0 && <button type="button" onClick={() => setRecent([])} className="min-h-11 rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary">Clear recent</button>}
        </div>
        <p className="text-xs text-muted-foreground">Favorites and recent command selections stay in this tab until reload, account change, or leaving the search shell. Nothing is saved to your account or sent to a server.</p>
        <p className="text-xs text-muted-foreground" role="status">{results.length} shown · {destinations.length} indexed destinations{!isAuthenticated ? " · Sign in to find account-only tools." : ""}</p>
      </DialogContent>
    </Dialog>
  );
}
