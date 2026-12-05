"use client";

import { useState, type ReactNode } from "react";
import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { CardList } from "@/components/ui/record-card";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type Row = Record<string, unknown>;
export type CardAction = { label: string; Icon: LucideIcon; danger?: boolean; run: () => void };
/** What one row shows: a picture or tile, the name, up to two short lines, and what the actions sheet says under the name. */
export type CardLook = { leading: ReactNode; title: string; lines: string[]; about?: string };

/** A module's rows below `lg`: one compact card each, as on Gift requests. Tapping a card opens its actions in a bottom sheet. */
export function CompactCards({ label, rows, look, status, actionsFor }: {
  label: string; rows: Row[]; look: (row: Row) => CardLook; status: (row: Row) => ReactNode; actionsFor: (row: Row) => CardAction[];
}) {
  const [chosen, setChosen] = useState<Row | null>(null);
  const shown = chosen ? look(chosen) : null;
  return <>
    <CardList label={label} className="gap-2 md:grid-cols-1">
      {rows.map((row, i) => {
        const { leading, title, lines } = look(row);
        const tappable = actionsFor(row).length > 0;
        return <li key={String(row.id ?? i)} className="relative flex min-w-0 items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-2 transition active:bg-brand-soft/30">
          {tappable && <button type="button" aria-haspopup="dialog" aria-label={`Actions for ${title}`} onClick={() => setChosen(row)} className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />}
          {leading}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold capitalize leading-snug text-ink">{title}</p>
            {lines.filter(Boolean).map((line) => <p key={line} className="truncate text-xs tabular-nums text-muted">{line}</p>)}
          </div>
          <span className="shrink-0">{status(row)}</span>
          {tappable && <MoreHorizontal size={18} aria-hidden className="shrink-0 text-muted" />}
        </li>;
      })}
    </CardList>
    <Sheet open={!!chosen} onClose={() => setChosen(null)} labelledBy="card-actions-title" className="max-w-sm">
      {chosen && shown && <>
        <h2 id="card-actions-title" className="truncate text-center text-base font-semibold capitalize text-ink">{shown.title}</h2>
        {shown.about && <p className="text-center text-xs text-muted">{shown.about}</p>}
        <div className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line">
          {actionsFor(chosen).map(({ label: name, Icon, danger, run }) => <button key={name} type="button" onClick={() => { setChosen(null); run(); }} className={cn("press flex min-h-12 w-full items-center gap-3 px-4 text-left text-base font-medium active:bg-slate-100", danger ? "text-rose-700" : "text-ink")}>
            <Icon size={18} aria-hidden className={danger ? undefined : "text-brand"} />{name}
          </button>)}
        </div>
        <button type="button" onClick={() => setChosen(null)} className="press mt-3 min-h-12 w-full rounded-2xl bg-slate-100 text-base font-semibold text-ink active:bg-slate-200">Cancel</button>
      </>}
    </Sheet>
  </>;
}
