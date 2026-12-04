"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SearchInput } from "@/components/ui/search-input";
import { Sheet } from "@/components/ui/sheet";
import { control } from "@/components/ui/table-styles";
import { cn } from "@/lib/utils";

export type MobileFilter = {
  key: string; label: string; value: string; onChange: (value: string) => void;
  /** A list to choose from; leave out for a date. */
  options?: Array<{ value: string; label: string }>;
  /** The value that means "not filtering" ("" unless said otherwise). Anything else shows as a chip. */
  none?: string;
  /** False for choices that are always on, such as the sort order. */
  chip?: boolean;
};

/** A round icon button beside the search box. */
export const roundTool = "press inline-flex h-11 w-11 shrink-0 items-center justify-center !rounded-full border border-line bg-white !p-0 text-ink shadow-sm disabled:opacity-50";

const shownValue = (filter: MobileFilter) => filter.options ? filter.options.find((option) => option.value === filter.value)?.label ?? filter.value
  : `${filter.label}: ${new Date(`${filter.value}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;

/** Phones and tablets: a full-width search, one Filter button opening a bottom sheet, and the applied filters as chips. */
export function MobileFilters({ search, filters = [], onClear, tools, className }: {
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  filters?: MobileFilter[]; onClear?: () => void; className?: string;
  /** Round icon buttons beside the search; with them, Filter becomes a round icon button too. */
  tools?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const applied = filters.filter((filter) => filter.chip !== false && filter.value !== (filter.none ?? ""));
  const clearAll = () => (onClear ? onClear() : applied.forEach((filter) => filter.onChange(filter.none ?? "")));
  const field = cn(control, "h-11 w-full");

  return <div className={cn("space-y-2 lg:hidden", className)}>
    <div className="flex items-center gap-2">
      {search && <SearchInput className={cn("!w-auto !min-w-0 !flex-1", !!tools && "[&_input]:h-11 [&_input]:!rounded-full")} value={search.value} onChange={search.onChange} placeholder={search.placeholder} />}
      {tools && <>{tools}<span aria-hidden className="h-7 w-px shrink-0 bg-line" /></>}
      {filters.length > 0 && <Button variant="secondary" className={cn("min-h-10 shrink-0", !search && "w-full", !!tools && cn(roundTool, "relative"))} aria-label={tools ? "Filter" : undefined} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <SlidersHorizontal size={tools ? 18 : 16} /> {!tools && "Filter"}{applied.length > 0 && <span className={cn("flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-semibold text-white", !!tools && "absolute -right-1 -top-1")}>{applied.length}</span>}
      </Button>}
    </div>
    {applied.length > 0 && <ul aria-label="Applied filters" className="flex flex-wrap gap-2">
      {applied.map((filter) => <li key={filter.key} className="min-w-0 max-w-full">
        <button type="button" onClick={() => filter.onChange(filter.none ?? "")} aria-label={`Remove filter ${shownValue(filter)}`} className="press flex min-h-9 max-w-full items-center gap-1.5 rounded-full border border-brand/30 bg-brand-soft pl-3 pr-2 text-xs font-semibold text-brand">
          <span className="truncate">{shownValue(filter)}</span><X size={14} className="shrink-0" />
        </button>
      </li>)}
    </ul>}
    <Sheet open={open} onClose={() => setOpen(false)} labelledBy={id} className="max-w-md">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-semibold text-ink">Filters</h2>
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="press flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-slate-100"><X size={20} /></button>
      </div>
      <div className="mt-3 space-y-4">
        {filters.map((filter) => <label key={filter.key} className="block space-y-1.5 text-sm font-medium text-ink">{filter.label}
          {filter.options
            ? <select value={filter.value} onChange={(event) => filter.onChange(event.target.value)} className={field}>{filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
            : <input type="date" value={filter.value} onChange={(event) => filter.onChange(event.target.value)} className={field} />}
        </label>)}
      </div>
      <div className="mt-6 flex gap-3 [&>button]:min-h-12 [&>button]:flex-1">
        <Button variant="secondary" disabled={!applied.length} onClick={clearAll}>Clear all</Button>
        <Button onClick={() => setOpen(false)}>Show results</Button>
      </div>
    </Sheet>
  </div>;
}

/**
 * A page's main button: where it is written on desktop, floating above the bottom navigation on phones and tablets.
 * Put `BottomActionSpace` at the end of the page so it never covers the last row.
 */
export function BottomAction({ children, className }: { children: ReactNode; className?: string }) {
  const [body, setBody] = useState<HTMLElement | null>(null);
  useEffect(() => setBody(document.body), []);
  return <>
    <div className="contents max-lg:hidden">{children}</div>
    {/* Put straight on the body: inside the page, an animated parent would hold it at the end of the list instead of on screen.
        `bottom-nav` makes it step aside with the navigation while the keyboard is open. */}
    {body && createPortal(<div className={cn("bottom-nav fixed inset-x-0 bottom-[var(--bottom-nav)] z-20 border-t border-line bg-white px-4 py-3 lg:hidden", className)}>{children}</div>, body)}
  </>;
}

export const BottomActionSpace = () => <div aria-hidden className="h-16 lg:hidden" />;
