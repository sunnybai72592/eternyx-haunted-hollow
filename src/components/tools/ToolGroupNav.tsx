import type { ReactNode } from "react";

export type ToolGroup<T> = { id: string; title: string; summary: string; items: T[] };

/** Jump links plus numbered, spacious groups of tool cards, shared by every world page. */
export default function ToolGroupDirectory<T>({ groups, label, idPrefix, renderItem, getKey }: {
  groups: ToolGroup<T>[];
  label: string;
  idPrefix: string;
  renderItem: (item: T) => ReactNode;
  getKey: (item: T) => string;
}) {
  const visible = groups.filter((group) => group.items.length > 0);
  return (
    <div className="space-y-8">
      {visible.length > 1 && (
        <nav aria-label={label} className="flex flex-wrap gap-2">
          {visible.map((group) => (
            <a key={group.id} href={`#${idPrefix}-${group.id}`} className="inline-flex min-h-9 items-center gap-2 rounded-full border border-border bg-card/70 px-3.5 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {group.title}<span className="font-mono text-sm text-primary">{group.items.length}</span>
            </a>
          ))}
        </nav>
      )}
      {visible.map((group, index) => (
        <div key={group.id} id={`${idPrefix}-${group.id}`} className="scroll-mt-28 space-y-4">
          <div className="flex flex-col gap-1 border-b border-border pb-3 sm:flex-row sm:items-baseline sm:justify-between">
            <h3 className="flex items-baseline gap-3 text-xl font-semibold tracking-tight text-foreground">
              <span className="font-mono text-sm text-primary">{String(index + 1).padStart(2, "0")}</span>{group.title}
            </h3>
            <p className="text-sm text-muted-foreground">{group.summary}</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {group.items.map((item) => <div key={getKey(item)} className="flex min-w-0">{renderItem(item)}</div>)}
          </div>
        </div>
      ))}
    </div>
  );
}
