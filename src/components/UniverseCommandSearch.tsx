import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Search, ArrowUpRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Command, CommandInput, CommandItem, CommandList, CommandEmpty } from "@/components/ui/command";
import { useAuthStore } from "@/store/authStore";
import { ecosystemPillars } from "@/data/ecosystem";
import tools from "@/data/toolRegistry.json";
import { buildCommandDestinations, searchCommandDestinations } from "@/lib/commandDestinations.mjs";

export function UniverseCommandSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const { isAuthenticated } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const destinations = useMemo(() => buildCommandDestinations(tools, ecosystemPillars, isAuthenticated === true), [isAuthenticated]);
  const results = useMemo(() => searchCommandDestinations(destinations, query), [destinations, query]);
  const changeOpen = (next: boolean) => { setOpen(next); if (!next) setQuery(""); };

  useEffect(() => { setOpen(false); setQuery(""); }, [location.key, isAuthenticated]);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k" || event.repeat || event.defaultPrevented || event.isComposing) return;
      if (open) { event.preventDefault(); setOpen(false); setQuery(""); return; }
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
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <Search className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>Search universe</span>
          <kbd className="hidden rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground sm:inline">Ctrl / ⌘ K</kbd>
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-1.5rem)] max-w-xl gap-3 rounded-2xl p-4 sm:p-5">
        <DialogTitle className="pr-8">Search Eternyx</DialogTitle>
        <DialogDescription>Open an existing destination. Search never runs a tool or retrieves private records.</DialogDescription>
        <Command label="Search destinations" shouldFilter={false} className="rounded-xl border border-border">
          <CommandInput aria-label="Search destinations" placeholder="Search tools, pillars, or pages…" value={query} onValueChange={setQuery} maxLength={120} />
          <CommandList className="max-h-[min(46dvh,360px)] p-1">
            <CommandEmpty>No matching destinations. Try another search.</CommandEmpty>
            {results.map(item => (
              <CommandItem key={item.route + ":" + item.title} value={item.route + ":" + item.title}
                onSelect={() => {
                  // Selection is limited to the current session's reviewed entries.
                  if (!destinations.includes(item)) return;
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
        <p className="text-xs text-muted-foreground" role="status">{results.length} shown · {destinations.length} indexed destinations{!isAuthenticated ? " · Sign in to find account-only tools." : ""}</p>
      </DialogContent>
    </Dialog>
  );
}
