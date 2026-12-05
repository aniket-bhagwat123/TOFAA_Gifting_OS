"use client";

import { useState } from "react";
import { Cake, CalendarDays, Check, ChevronRight, ChevronsUpDown, ChevronUp, ChevronDown, Gem, Gift, MoreVertical, Pencil, Phone, Archive, ArchiveRestore, Trash2, Upload, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { HoverScrollX } from "@/components/ui/hover-scroll-x";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet } from "@/components/ui/sheet";
import { iconButton, table } from "@/components/ui/table-styles";
import { cn } from "@/lib/utils";
import { useLongPress } from "@/hooks/use-long-press";
import { type DirectoryRow, longDate, occasionsOf, prettyMobile, relationshipMeta, shortMonthDay } from "./recipient-utils";

export type SortKey = "name" | "mobile" | "city" | "nextOccasion" | "updated";
export type SortState = { key: SortKey; descending: boolean };

const COLUMNS: Array<{ label: string; sort?: SortKey }> = [
  { label: "Recipient", sort: "name" }, { label: "Relationship" }, { label: "Group" }, { label: "Mobile", sort: "mobile" }, { label: "City", sort: "city" },
  { label: "Occasions", sort: "nextOccasion" }, { label: "Status" },
];
const COLUMN_COUNT = COLUMNS.length + 2;

function SortHeader({ label, sortKey, sort, onSort }: { label: string; sortKey?: SortKey; sort: SortState; onSort: (key: SortKey) => void }) {
  if (!sortKey) return <>{label}</>;
  const active = sort.key === sortKey;
  const Icon = !active ? ChevronsUpDown : sort.descending ? ChevronDown : ChevronUp;
  return <button type="button" onClick={() => onSort(sortKey)} aria-label={`Sort by ${label.toLowerCase()}`} className={cn("inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink", active && "text-ink")}>{label}<Icon size={12} /></button>;
}

function RowMenu({ row, archived, onEdit, onGift, onArchive, onDelete }: { row: DirectoryRow; archived: boolean; onEdit: () => void; onGift: () => void; onArchive: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const item = "flex min-h-9 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-ink hover:bg-slate-50";
  const run = (action: () => void) => () => { setOpen(false); action(); };
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><button type="button" aria-label={`More actions for ${row.name ?? "recipient"}`} className={iconButton}><MoreVertical size={16} /></button></PopoverTrigger>
    <PopoverContent align="end" className="w-48 p-1.5">
      <button type="button" className={item} onClick={run(onEdit)}><Pencil size={15} className="text-muted" /> Edit</button>
      <button type="button" className={item} onClick={run(onGift)}><Gift size={15} className="text-muted" /> Send gift</button>
      <button type="button" className={item} onClick={run(onArchive)}>{archived ? <ArchiveRestore size={15} className="text-muted" /> : <Archive size={15} className="text-muted" />}{archived ? "Restore" : "Archive"}</button>
      <button type="button" className={cn(item, "text-rose-700 hover:bg-rose-50")} onClick={run(onDelete)}><Trash2 size={15} /> Delete</button>
    </PopoverContent>
  </Popover>;
}

const SHOWN = 4;

function occasionLook(name: string) {
  const key = name.toLowerCase();
  if (key.includes("birthday")) return { Icon: Cake, tone: "bg-emerald-50 text-emerald-700" };
  if (key.includes("anniversary")) return { Icon: Gem, tone: "bg-amber-50 text-amber-700" };
  return { Icon: CalendarDays, tone: "bg-brand-soft text-brand" };
}

/** The first few occasions; "View more" opens all of them, with their dates, in a dialog. */
function OccasionsCell({ row }: { row: DirectoryRow }) {
  const [open, setOpen] = useState(false);
  const all = occasionsOf(row);
  if (!all.length) return <span className="text-muted">—</span>;
  const title = `occasions-${row.id}`;
  return <>
    <ul aria-label={`Occasions of ${row.name}`} className="flex max-w-[18rem] flex-wrap gap-1">
      {all.slice(0, SHOWN).map((o, i) => <li key={i} title={longDate(o.date)} className="whitespace-nowrap rounded-md bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">{o.name}<span className="font-normal tabular-nums text-muted"> · {shortMonthDay(o.date)}</span></li>)}
      {all.length > SHOWN && <li><button type="button" onClick={() => setOpen(true)} aria-label={`View all ${all.length} occasions of ${row.name}`} className="press whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold text-brand underline-offset-2 hover:underline">View more (+{all.length - SHOWN})</button></li>}
    </ul>
    <Sheet open={open} onClose={() => setOpen(false)} labelledBy={title} className="max-w-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={title} className="text-lg font-semibold capitalize text-ink">{String(row.name ?? "Occasions")}</h2>
          <p className="text-sm text-muted">{all.length} occasions</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="press shrink-0 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={20} /></button>
      </div>
      <ul className="mt-4 divide-y divide-line">
        {all.map((o, i) => {
          const { Icon, tone } = occasionLook(o.name);
          return <li key={i} className="flex items-center gap-3 py-3">
            <span aria-hidden className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", tone)}><Icon size={18} /></span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{o.name}</span>
            <span className="whitespace-nowrap text-sm tabular-nums text-muted">{longDate(o.date)}</span>
          </li>;
        })}
      </ul>
    </Sheet>
  </>;
}

function StatusCell({ status }: { status?: string }) {
  const archived = status === "ARCHIVED";
  return <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-ink"><span aria-hidden className={cn("h-2 w-2 rounded-full", archived ? "bg-slate-400" : "bg-emerald-500")} />{archived ? "Archived" : "Active"}</span>;
}

function PersonRow({ row, selected, onToggle, onOpen }: { row: DirectoryRow; selected: boolean; onToggle: (id: string) => void; onOpen: (row: DirectoryRow) => void }) {
  const id = String(row.id);
  const all = occasionsOf(row);
  const occasion = row.nextOccasion ? { name: row.nextOccasion.label, date: row.nextOccasion.date } : all[0];
  const tenant = row.tenantName ? String(row.tenantName) : ""; // set while all clients are shown
  const line = "flex items-center gap-2 text-sm text-muted";
  return <li className={cn("relative flex items-center gap-3 py-4", selected && "-mx-3 bg-brand-soft/40 px-3")}>
    <button type="button" onClick={() => onOpen(row)} aria-label={`Open ${row.name ?? "recipient"}`} className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand" />
    <label className="relative z-10 -m-2 flex shrink-0 cursor-pointer p-2"><input type="checkbox" aria-label={`Select ${row.name}`} checked={selected} onChange={() => onToggle(id)} className="h-5 w-5 rounded accent-brand" /></label>
    <Avatar name={String(row.name ?? "")} src={row.avatarUrl ?? undefined} className="h-12 w-12 text-base min-[390px]:h-14 min-[390px]:w-14" />
    <div className="min-w-0 flex-1 space-y-0.5">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 break-words text-base font-semibold capitalize leading-snug text-ink">{String(row.name ?? "Unnamed")}{row.isPrimary && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 align-middle text-[11px] font-medium text-brand">Primary</span>}</p>
        <span className="shrink-0"><StatusCell status={row.status} /></span>
      </div>
      <p className={line}><Gift size={15} aria-hidden className="shrink-0 text-brand" /><span className="truncate">{occasion ? `${occasion.name} · ${shortMonthDay(occasion.date)}` : "No occasion saved"}</span></p>
      <p className={cn(line, "tabular-nums")}><Phone size={15} aria-hidden className="shrink-0" /><span className="truncate">{prettyMobile(row.mobileNumber)}</span></p>
      {tenant && <p className="truncate text-xs text-muted">{tenant}</p>}
    </div>
    <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
  </li>;
}

/** Phones (under 768px): the same compact card as a gift request. Under 480px the occasion and client take a second line. */
function PersonCard({ row, selected, selecting, onToggle, onOpen }: { row: DirectoryRow; selected: boolean; selecting: boolean; onToggle: (id: string) => void; onOpen: (row: DirectoryRow) => void }) {
  const id = String(row.id);
  const all = occasionsOf(row);
  const occasion = row.nextOccasion ? { name: row.nextOccasion.label, date: row.nextOccasion.date } : all[0];
  const tenant = row.tenantName ? String(row.tenantName) : ""; // set while all clients are shown
  const press = useLongPress(() => onToggle(id));
  return <li className={cn("relative flex min-w-0 select-none [-webkit-touch-callout:none] items-center gap-2.5 rounded-xl border px-3 py-2 transition active:bg-brand-soft/30 max-[479px]:flex-wrap max-[479px]:gap-y-1.5", selected ? "border-brand bg-brand-soft/40" : "border-line bg-white")}>
    {/* Hold to start selecting; while selecting, a tap adds or removes. */}
    <button type="button" {...press.handlers} onClick={() => { if (press.tapped()) { if (selecting) onToggle(id); else onOpen(row); } }} aria-label={`${selecting ? "Select" : "Open"} ${row.name ?? "recipient"}`} aria-pressed={selecting ? selected : undefined} className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
    <input type="checkbox" aria-label={`Select ${row.name}`} checked={selected} onChange={() => onToggle(id)} className="sr-only" />
    <span className="relative shrink-0">
      <Avatar name={String(row.name ?? "")} src={row.avatarUrl ?? undefined} className="h-9 w-9 text-xs" />
      {selected && <span aria-hidden className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-brand text-white"><Check size={10} strokeWidth={4} /></span>}
    </span>
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1.5 text-sm font-semibold capitalize leading-snug text-ink"><span className="truncate">{String(row.name ?? "Unnamed")}</span>{row.isPrimary && <span className="shrink-0 rounded-full bg-brand-soft px-1.5 text-[11px] font-medium text-brand">Primary</span>}</p>
      <p className="truncate text-xs tabular-nums text-muted">{prettyMobile(row.mobileNumber)}</p>
    </div>
    <div className="min-w-0 flex-1 max-[479px]:order-last max-[479px]:flex max-[479px]:basis-full max-[479px]:items-center max-[479px]:justify-between max-[479px]:gap-3 max-[479px]:border-t max-[479px]:border-line/70 max-[479px]:pt-1.5">
      <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink"><Gift size={14} aria-hidden className="shrink-0 text-brand" /><span className="truncate">{occasion ? `${occasion.name} · ${shortMonthDay(occasion.date)}` : "No occasion saved"}</span></p>
      {tenant && <p className="truncate text-xs text-muted max-[479px]:max-w-[55%] max-[479px]:shrink-0">{tenant}</p>}
    </div>
    <span className="shrink-0"><StatusCell status={row.status} /></span>
  </li>;
}

export function RecipientsTable({ rows, loading, selected, onToggle, onTogglePage, sort, onSort, archivedView, filtered, canAdd, onOpen, onGift, onArchive, onDelete, onAdd, onImport }: {
  rows: DirectoryRow[]; loading: boolean; selected: Set<string>; onToggle: (id: string) => void; onTogglePage: () => void;
  sort: SortState; onSort: (key: SortKey) => void; archivedView: boolean; filtered: boolean; canAdd: boolean;
  onOpen: (row: DirectoryRow) => void; onGift: (row: DirectoryRow) => void; onArchive: (row: DirectoryRow) => void; onDelete: (row: DirectoryRow) => void; onAdd: () => void; onImport?: () => void;
}) {
  const allOnPage = rows.length > 0 && rows.every((row) => selected.has(String(row.id)));
  return <>
    {/* Phones: compact cards; tablets: one line-divided list. Edit is a tap; gift, archive and delete are on the selection bar. */}
    {loading ? <ul aria-label="Loading recipients" className="space-y-3 p-3 lg:hidden">{Array.from({ length: 3 }).map((_, i) => <li key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}</ul>
      : rows.length > 0 && <>
        <ul aria-label="Recipients" className="space-y-2 p-3 md:hidden">
          {rows.map((row) => <PersonCard key={String(row.id)} row={row} selected={selected.has(String(row.id))} selecting={selected.size > 0} onToggle={onToggle} onOpen={onOpen} />)}
        </ul>
        <ul aria-label="Recipients" className="divide-y divide-line px-3 max-md:hidden lg:hidden">
          {rows.map((row) => <PersonRow key={String(row.id)} row={row} selected={selected.has(String(row.id))} onToggle={onToggle} onOpen={onOpen} />)}
        </ul>
      </>}
    <HoverScrollX wrapperClassName="max-lg:hidden">
    <table className={cn(table.root, "min-w-[62rem]")}>
      <thead className={table.head}><tr className={table.headRow}>
        <th className="w-12 px-4"><input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={onTogglePage} disabled={!rows.length} className="h-4 w-4 rounded accent-brand" /></th>
        {COLUMNS.map((column) => <th key={column.label} scope="col" aria-sort={column.sort && sort.key === column.sort ? (sort.descending ? "descending" : "ascending") : undefined} className={table.th}><SortHeader label={column.label} sortKey={column.sort} sort={sort} onSort={onSort} /></th>)}
        <th scope="col" className={cn(table.th, "text-right")}>Actions</th>
      </tr></thead>
      <tbody>
        {loading ? Array.from({ length: 6 }).map((_, i) => <tr key={i} className={table.row}><td colSpan={COLUMN_COUNT} className={table.td}><div className="h-4 animate-pulse rounded bg-slate-100" /></td></tr>)
          : rows.map((row) => {
            const id = String(row.id);
            const relationship = relationshipMeta(row.relationship)?.label;
            const groups = row.groups ?? [];
            const td = table.td;
            return <tr key={id} className={cn(table.row, selected.has(id) && "bg-brand-soft/40 hover:bg-brand-soft/50")}>
              <td className={table.td}><input type="checkbox" aria-label={`Select ${row.name}`} checked={selected.has(id)} onChange={() => onToggle(id)} className="h-4 w-4 rounded accent-brand" /></td>
              <td className={td}>
                <button type="button" onClick={() => onOpen(row)} className="press flex items-center gap-2.5 rounded-md text-left">
                  <Avatar name={String(row.name ?? "")} src={row.avatarUrl ?? undefined} className="h-8 w-8 text-xs" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2"><span className="block max-w-[10rem] truncate text-sm font-semibold capitalize text-ink">{String(row.name ?? "Unnamed")}</span>{row.isPrimary && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">Primary</span>}</span>
                    <span className="block max-w-[12rem] truncate text-xs text-muted">{[row.designation, row.tenantName].filter(Boolean).map(String).join(" · ")}</span>
                  </span>
                </button>
              </td>
              <td className={cn(td, "whitespace-nowrap text-sm text-ink")}>{relationship ?? "—"}</td>
              <td className={td}>{groups.length
                ? <span title={groups.map((g) => g.name).join(", ")} className="inline-flex items-center gap-1"><span className="max-w-[6rem] truncate whitespace-nowrap rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">{groups[0].name}</span>{groups.length > 1 && <span className="shrink-0 text-xs font-medium text-muted">+{groups.length - 1}</span>}</span>
                : <span className="text-muted">—</span>}</td>
              <td className={cn(td, "whitespace-nowrap text-sm tabular-nums text-ink")}>{prettyMobile(row.mobileNumber)}</td>
              <td className={cn(td, "whitespace-nowrap text-sm text-ink")}>{row.city || row.address?.city || "—"}</td>
              <td className={td}><OccasionsCell row={row} /></td>
              <td className={td}><StatusCell status={row.status} /></td>
              <td className={table.td}><div className="flex justify-end"><RowMenu row={row} archived={archivedView} onEdit={() => onOpen(row)} onGift={() => onGift(row)} onArchive={() => onArchive(row)} onDelete={() => onDelete(row)} /></div></td>
            </tr>;
          })}
      </tbody>
    </table>
    </HoverScrollX>
    {!loading && !rows.length && <EmptyState title={filtered ? "No recipients match" : archivedView ? "No archived recipients" : "No recipients yet"} description={filtered ? "Try a different search or clear the filters." : archivedView ? "People you archive will be listed here." : "Add the people you gift and we'll remind you before every important date."} action={!filtered && !archivedView && canAdd ? <div className="flex flex-wrap items-center justify-center gap-2"><button type="button" onClick={onAdd} className="press inline-flex min-h-10 items-center rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark">Add recipient</button>{onImport && <button type="button" onClick={onImport} className="press inline-flex min-h-10 items-center gap-1.5 rounded-md border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-slate-50"><Upload size={15} />Import</button>}</div> : undefined} />}
  </>;
}
