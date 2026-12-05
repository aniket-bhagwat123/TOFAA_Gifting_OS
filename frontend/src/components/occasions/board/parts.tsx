"use client";

import Link from "next/link";
import { ChevronRight, MoreVertical } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { day, inr } from "@/components/gift-requests/shared";
import { cn } from "@/lib/utils";
import { KIND_META, STATUS_META, actionFor, countdownText, type OverviewItem } from "./types";

export function StatusPill({ status }: { status: OverviewItem["status"] }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold", meta.chip)}><Icon size={14} aria-hidden />{meta.label}</span>;
}

/** The face of a row: the person's photo, or an icon for a company occasion. */
export function Subject({ item, size = "h-11 w-11" }: { item: OverviewItem; size?: string }) {
  if (item.sourceType === "RECIPIENT") return <Avatar name={item.name} src={item.recipientAvatarUrl} className={size} />;
  const { icon: Icon, tint } = KIND_META[item.kind];
  return <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-full", size, tint)}><Icon size={20} /></span>;
}

/** Phones (under 768px): the same compact card as People. Tapping it opens the request if there is one, else the occasion. */
export function OccasionCard({ item, canPlan, onOpen, onAct }: { item: OverviewItem; canPlan: boolean; onOpen: () => void; onAct: () => void }) {
  const action = actionFor(item);
  const plans = action.kind === "plan" || action.kind === "create";
  const requestId = plans ? null : item.requestId;
  const { icon: KindIcon } = KIND_META[item.kind];
  const about = [item.sourceType === "COMPANY" ? "Company Event" : item.relationship, item.tenantName].filter(Boolean).join(" · ");
  const label = `Open ${item.name}, ${item.label}`;
  const cover = "absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
  return <li className="relative rounded-xl border border-line bg-white px-3 py-2 transition active:bg-brand-soft/30">
    {requestId ? <Link href={`/requests/${requestId}`} aria-label={label} className={cover} /> : <button type="button" onClick={onOpen} aria-label={label} className={cover} />}
    <div className="flex items-center gap-2.5">
      <Subject item={item} size="h-9 w-9 text-xs" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold capitalize leading-snug text-ink">{item.name}</p>
        <p className="truncate text-xs capitalize text-muted">{about || countdownText(item.daysAway)}</p>
      </div>
      <span className="shrink-0 [&>span]:gap-1 [&>span]:px-2 [&>span]:py-1 [&>span]:text-[11px]"><StatusPill status={item.status} /></span>
    </div>
    <div className="mt-1.5 flex items-center gap-2 border-t border-line/70 pt-1.5">
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink"><KindIcon size={14} aria-hidden className="shrink-0 text-brand" /><span className="truncate">{item.label}</span>{item.budget ? <span className="shrink-0 font-semibold tabular-nums">· {inr(item.budget)}</span> : null}</p>
        <p className="truncate text-[11px] tabular-nums text-muted">{day(item.date)} · {countdownText(item.daysAway)}</p>
      </div>
      {plans ? <button type="button" disabled={!canPlan} onClick={onAct} className={cn("press relative inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-xs font-semibold disabled:opacity-50", action.kind === "plan" ? "bg-brand text-white" : "bg-brand-soft text-brand")}>{action.label}</button>
        : requestId ? <button type="button" aria-label={`Occasion options for ${item.name}, ${item.label}`} onClick={onOpen} className="press relative -mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted active:bg-slate-100"><MoreVertical size={18} /></button>
          : <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />}
    </div>
  </li>;
}
