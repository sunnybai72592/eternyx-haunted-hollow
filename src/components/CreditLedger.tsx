import { useCallback, useEffect, useState } from "react";
import { ArrowDownRight, ArrowUpRight, History, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type LedgerEntry = {
  transaction_id: string;
  transaction_type: "grant" | "spend" | "refund";
  credits: number;
  balance_after: number;
  feature_key: string | null;
  source_key: string | null;
  original_transaction_id: string | null;
  created_at: string;
};

type State = "idle" | "loading" | "ready" | "unavailable" | "error";

function isEntry(value: unknown): value is LedgerEntry {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.transaction_id === "string" &&
    ["grant", "spend", "refund"].includes(String(row.transaction_type)) &&
    Number.isInteger(row.credits) &&
    Number.isInteger(row.balance_after) &&
    typeof row.created_at === "string"
  );
}

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const tone: Record<LedgerEntry["transaction_type"], { icon: typeof ArrowUpRight; className: string; label: string }> = {
  grant: { icon: ArrowUpRight, className: "text-emerald-400", label: "Granted" },
  spend: { icon: ArrowDownRight, className: "text-rose-400", label: "Spent" },
  refund: { icon: RotateCcw, className: "text-amber-400", label: "Refunded" },
};

export default function CreditLedger() {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [state, setState] = useState<State>("idle");

  const load = useCallback(async () => {
    setState("loading");
    try {
      // The RPC is added by a migration, so it is not in the generated client
      // types yet. Call it through a narrow typed shim and validate the shape.
      const client = supabase as unknown as {
        rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>;
      };
      const { data, error } = await client.rpc("list_my_credit_ledger", { p_limit: 50 });
      if (error) {
        const message = (error.message ?? "").toLowerCase();
        if (message.includes("does not exist") || message.includes("could not find the function") || message.includes("schema cache")) {
          setState("unavailable");
          return;
        }
        throw new Error(error.message ?? "Credit ledger lookup failed");
      }
      const rows: unknown[] = Array.isArray(data) ? data : [];
      setEntries(rows.filter(isEntry));
      setState("ready");
    } catch (caught) {
      console.error("Credit ledger could not be loaded:", caught);
      setState("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <Card className="p-4 sm:p-6 bg-card border-border space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[length:var(--eternyx-type-h3)] font-semibold">
          <History aria-hidden="true" className="h-5 w-5 text-primary" />
          Credit ledger
        </h2>
        <Button variant="ghost" size="sm" onClick={() => void load()} disabled={state === "loading"}>
          {state === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </div>

      {state === "loading" && <p className="text-sm text-muted-foreground" aria-live="polite">Loading your credit history…</p>}

      {state === "unavailable" && (
        <p className="text-sm text-muted-foreground">
          The credit ledger service is not installed on this deployment yet. No transactions are shown or invented.
        </p>
      )}

      {state === "error" && (
        <p className="text-sm text-muted-foreground">
          Your credit history could not be loaded right now. Please try again.
        </p>
      )}

      {state === "ready" && entries.length === 0 && (
        <p className="text-sm text-muted-foreground">No credit activity yet. Grants, spends and refunds will appear here.</p>
      )}

      {state === "ready" && entries.length > 0 && (
        <ul className="divide-y divide-border">
          {entries.map((entry) => {
            const meta = tone[entry.transaction_type];
            const Icon = meta.icon;
            return (
              <li key={entry.transaction_id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${meta.className}`} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {meta.label}
                      {entry.feature_key ? <span className="ml-1.5 text-muted-foreground">· {entry.feature_key}</span> : entry.source_key ? <span className="ml-1.5 text-muted-foreground">· {entry.source_key}</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatWhen(entry.created_at)}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline" className={entry.transaction_type === "spend" ? "border-rose-500/40 text-rose-300" : entry.transaction_type === "grant" ? "border-emerald-500/40 text-emerald-300" : "border-amber-500/40 text-amber-300"}>
                    {entry.transaction_type === "spend" ? "−" : "+"}{entry.credits}
                  </Badge>
                  <span className="w-16 text-right text-xs tabular-nums text-muted-foreground">bal {entry.balance_after}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
