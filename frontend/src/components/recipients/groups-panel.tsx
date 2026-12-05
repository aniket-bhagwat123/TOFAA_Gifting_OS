"use client";

import { useClientFirst } from "@/components/layout/client-chooser";
import { ownerOf } from "@/services/all-clients";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Gift, Pencil, Plus, Search, Trash2, UserMinus, UserPlus, UsersRound, X } from "lucide-react";
import { toast } from "sonner";
import { useAppSelector } from "@/store/hooks";
import { moduleConfig } from "@/features/modules/module-config";
import { loadAllModuleRecords } from "@/features/modules/module-utils";
import { getModuleRecords, mutateModule } from "@/features/modules/module.service";
import { getApiErrorMessage } from "@/services/api-client";
import { control, table } from "@/components/ui/table-styles";
import { SearchInput } from "@/components/ui/search-input";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { PeopleTabs } from "@/components/modules/people-tabs";
import { useTenantId } from "@/components/gift-requests/shared";
import { SendGiftDialog, type SendGiftTarget } from "./send-gift-dialog";
import { GroupSheet, type RecipientGroup } from "./group-sheet";
import { AddRecipientsSheet } from "./add-recipients-sheet";
import { DidYouMean } from "@/components/ui/did-you-mean";
import { type DirectoryRow, PersonCardLines, cardBudget, occasionsOf, relationshipMeta, shortMonthDay } from "./recipient-utils";
import { CardList, RecordCard } from "@/components/ui/record-card";
import { BottomAction, BottomActionSpace } from "@/components/ui/mobile-filters";
import { useLongPress } from "@/hooks/use-long-press";
import { cn } from "@/lib/utils";

type Row = Record<string, unknown>;
/** The people of one open group, as fetched for exactly the IDs the group had at that moment. */
interface Members { signature: string; status: "loading" | "ready" | "error"; rows: Row[]; error?: string }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const IDS_PER_REQUEST = 50;

const shortDate = (value: unknown) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(value ?? "")); return m ? `${Number(m[2])} ${MONTHS[Number(m[1]) - 1]}` : "—"; };
const prettyMobile = (value: unknown) => { const text = String(value ?? ""); const m = /^\+91(\d{5})(\d{5})$/.exec(text); return m ? `+91 ${m[1]} ${m[2]}` : text || "—"; };
const updated = (value?: string) => { const d = value ? new Date(value) : null; return d && !Number.isNaN(d.getTime()) ? `Updated ${d.getDate()} ${MONTHS[d.getMonth()]}` : ""; };
const people = (count: number) => `${count} ${count === 1 ? "recipient" : "recipients"}`;
const signatureOf = (group: RecipientGroup) => group.recipientIds.join(",");
const cityOf = (row?: Row) => String((row?.address as Row | undefined)?.city ?? "—");

/** Asks the recipients list for just these IDs (in small batches, so the address stays short). */
async function fetchMembers(endpoint: string, ids: string[]): Promise<Row[]> {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) batches.push(ids.slice(i, i + IDS_PER_REQUEST));
  const parts = await Promise.all(batches.map((batch) => loadAllModuleRecords(`${endpoint}?recipientIds=${batch.join(",")}`)));
  return parts.flat();
}

// One action tile in the phone's selection bar: icon over a short label, as on iPhone.
const TILE = "press flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-medium text-ink active:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40";

/** A group on a phone (under 768px). Tap to open its people; press and hold to start selecting, then tap to add or remove. */
function GroupCard({ group, expanded, selected, selecting, onOpen, onSelect }: { group: RecipientGroup; expanded: boolean; selected: boolean; selecting: boolean; onOpen: () => void; onSelect: () => void }) {
  const press = useLongPress(onSelect);
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return <div className="md:hidden">
    <button type="button" {...press.handlers} onClick={() => { if (press.tapped()) { if (selecting) onSelect(); else onOpen(); } }} aria-expanded={selecting ? undefined : expanded} aria-pressed={selecting ? selected : undefined}
      className="flex w-full select-none items-center gap-2.5 rounded-xl px-3 py-2 text-left [-webkit-touch-callout:none] active:bg-brand-soft/30">
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
        <UsersRound size={17} aria-hidden />
        {selected && <span aria-hidden className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-brand text-white"><Check size={10} strokeWidth={4} /></span>}
      </span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold leading-snug text-ink">{group.name}</span><span className="block truncate text-xs text-muted">{people(group.recipientIds.length)}</span></span>
      <span className="shrink-0 text-xs tabular-nums text-muted">{updated(group.updatedAt)}</span>
      {!selecting && <Chevron size={18} aria-hidden className="shrink-0 text-muted" />}
    </button>
    <input type="checkbox" aria-label={`Select ${group.name}`} checked={selected} onChange={onSelect} className="sr-only" />
  </div>;
}

/** A group's person on a phone: the same compact card as on People, with gift and remove as icons. */
function MemberCard({ row, removeDisabled, onGift, onRemove }: { row?: Row; removeDisabled: boolean; onGift?: () => void; onRemove: () => void }) {
  const person = row as DirectoryRow | undefined;
  const name = row ? String(row.name ?? "Unnamed") : "Removed recipient";
  const first = person ? occasionsOf(person)[0] : undefined;
  const occasion = person?.nextOccasion ? { name: person.nextOccasion.label, date: person.nextOccasion.date } : first;
  const city = person?.address?.city || person?.city;
  const budget = person ? cardBudget(person) : undefined;
  const icon = "press flex h-10 w-10 shrink-0 items-center justify-center rounded-full active:bg-slate-100 disabled:opacity-40";
  return <li className="rounded-xl border border-line bg-white py-2 pl-3 pr-1.5">
    <div className="flex items-center gap-2.5">
      <Avatar name={String(row?.name ?? "")} src={person?.avatarUrl ?? undefined} className="h-9 w-9 text-xs" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold capitalize leading-snug text-ink">{name}</p>
        {row && <p className="truncate text-xs tabular-nums text-muted">{[prettyMobile(row.mobileNumber), city].filter(Boolean).join(" · ")}</p>}
      </div>
      <div className="flex shrink-0">
        {onGift && <button type="button" aria-label={`Send gift to ${name}`} onClick={onGift} className={cn(icon, "text-brand")}><Gift size={18} /></button>}
        <button type="button" aria-label={`Remove ${name}`} disabled={removeDisabled} onClick={onRemove} className={cn(icon, "text-rose-700")}><UserMinus size={18} /></button>
      </div>
    </div>
    {row && <p className="mt-1.5 flex items-center justify-between gap-3 border-t border-line/70 pr-1.5 pt-1.5 text-xs">
      <span className="flex min-w-0 items-center gap-1.5 text-ink"><Gift size={14} aria-hidden className="shrink-0 text-brand" /><span className="truncate">{occasion ? `${occasion.name} · ${shortMonthDay(occasion.date)}` : "No occasion saved"}</span></span>
      {budget && <span className="shrink-0 font-semibold tabular-nums text-ink">{budget}</span>}
    </p>}
  </li>;
}

/** Recipient groups: open a group to load and see its people, search them, or remove someone. */
export function GroupsPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const user = useAppSelector((state) => state.auth.user);
  const selectedTenantId = useAppSelector((state) => state.modules.selectedTenantId);

  const urls = useMemo(() => {
    try {
      if (!user) return null;

      return { groups: moduleConfig["recipient-groups"].endpoint(user, selectedTenantId), recipients: moduleConfig.recipients.endpoint(user, selectedTenantId) };
    } catch (error) { return { error: error instanceof Error ? error.message : "This account isn't linked to an organisation yet." }; }
  }, [user, selectedTenantId]);
  const ready = urls && !("error" in urls) ? urls : null;

  const [groups, setGroups] = useState<RecipientGroup[]>([]);
  const [recipientCount, setRecipientCount] = useState<number | undefined>(undefined);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [members, setMembers] = useState<Record<string, Members>>({});
  const [memberSearch, setMemberSearch] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groupSheet, setGroupSheet] = useState<RecipientGroup | "new" | null>(null);
  const [everyone, setEveryone] = useState<Row[] | null>(null);
  const [everyoneLoading, setEveryoneLoading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<{ group: RecipientGroup; id: string; name: string } | null>(null);
  const [deletingGroups, setDeletingGroups] = useState(false);
  const [addingTo, setAddingTo] = useState<RecipientGroup | null>(null);
  const [sendTarget, setSendTarget] = useState<SendGiftTarget | null>(null);
  const { tenantId } = useTenantId();
  // Gifts are sent by the client themselves, not by staff.
  const canSend = user?.platformRole === "CLIENT" && !!tenantId;


  // Only the newest load may write, so a slow answer for the previous client never appears here.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const loadId = ++latest.current;
    if (!ready) { setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const [list, summary] = await Promise.all([
        loadAllModuleRecords(ready.groups),
        getModuleRecords(`${ready.recipients}/summary`, {}).catch(() => null),
      ]);
      if (loadId === latest.current) {
        setGroups(list as unknown as RecipientGroup[]);
        if (summary) setRecipientCount((summary as { active?: number }).active);
      }
    } catch (err) { if (loadId === latest.current) setError(getApiErrorMessage(err)); }
    finally { if (loadId === latest.current) setLoading(false); }
  }, [ready]);
  useEffect(() => { void load(); }, [load]);
  /** The gift form needs real names, so a group that isn't opened yet is fetched first. */
  const sendToGroup = async (group: RecipientGroup) => {
    if (!ready) return;
    const known = members[group.id];
    let rows = known?.status === "ready" && known.signature === signatureOf(group) ? known.rows : null;
    if (!rows) {
      const waiting = toast.loading("Getting the group's people…");
      try { rows = await fetchMembers(ready.recipients, group.recipientIds); }
      catch (err) { toast.error(getApiErrorMessage(err)); return; }
      finally { toast.dismiss(waiting); }
    }
    const names = new Map(rows.map((r) => [String(r.id), String(r.name ?? "Recipient")]));
    setSendTarget({ title: group.name, wholeGroup: true, people: group.recipientIds.map((id) => ({ id, name: names.get(id) ?? "Recipient" })) });
  };
  const sendToPerson = (group: RecipientGroup, id: string, name: string) => setSendTarget({ title: name, wholeGroup: false, people: [{ id, name }] });
  useEffect(() => { setGroups([]); setOpen(new Set()); setMembers({}); setMemberSearch({}); setEveryone(null); }, [ready]);

  const loadMembers = useCallback(async (group: RecipientGroup) => {
    if (!ready) return;
    const signature = signatureOf(group);
    setMembers((current) => ({ ...current, [group.id]: { signature, status: "loading", rows: [] } }));
    try {
      const rows = await fetchMembers(ready.recipients, group.recipientIds);
      setMembers((current) => current[group.id]?.signature === signature ? { ...current, [group.id]: { signature, status: "ready", rows } } : current);
    } catch (err) {
      setMembers((current) => current[group.id]?.signature === signature ? { ...current, [group.id]: { signature, status: "error", rows: [], error: getApiErrorMessage(err) } } : current);
    }
  }, [ready]);

  // A group's people are fetched only once the group is opened, and again only if its members change.
  useEffect(() => {
    for (const id of open) {
      const group = groups.find((g) => g.id === id);
      if (group && members[id]?.signature !== signatureOf(group)) void loadMembers(group);
    }
  }, [open, groups, members, loadMembers]);

  // The full list is needed only to pick people (edit group, add recipients), so it is fetched once, when first needed.
  const ensureEveryone = useCallback(async () => {
    if (!ready || everyone || everyoneLoading) return;
    setEveryoneLoading(true);
    try { setEveryone(await loadAllModuleRecords(ready.recipients)); }
    catch (err) { toast.error(getApiErrorMessage(err)); }
    finally { setEveryoneLoading(false); }
  }, [ready, everyone, everyoneLoading]);
  const openSheet = (target: RecipientGroup | "new") => { setGroupSheet(target); void ensureEveryone(); };
  const sheetAsk = useClientFirst({ active: !!groupSheet, fixed: groupSheet && groupSheet !== "new" ? ownerOf(groupSheet.id) : undefined, onCancel: () => setGroupSheet(null) });
  const addingOwner = ownerOf(addingTo?.id);
  /** Only one client's people can be in its group. */
  const peopleOf = (tenantId: string | undefined, rows: Row[]) => (tenantId ? rows.filter((row) => row.tenantId === tenantId) : rows);
  const openAdd = (group: RecipientGroup) => { setAddingTo(group); void ensureEveryone(); };

  const filtered = useMemo(() => { const q = search.trim().toLowerCase(); return q ? groups.filter((g) => g.name.toLowerCase().includes(q)) : groups; }, [groups, search]);
  const uniquePeople = new Set(groups.flatMap((g) => g.recipientIds)).size;
  // One group open at a time: opening another closes the one that was open.
  const pick = (id: string) => setPicked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const deleteGroups = async () => {
    if (!ready || !picked.size) return;
    setDeletingGroups(true);
    try {
      const ids = [...picked];
      let deleted = 0; const blocked: string[] = [];
      for (let i = 0; i < ids.length; i += 200) {
        const result = await mutateModule("post", `${ready.groups}/bulk-delete`, { groupIds: ids.slice(i, i + 200) }) as { deleted?: number; blocked?: string[] };
        deleted += result?.deleted ?? 0; blocked.push(...(result?.blocked ?? []));
      }
      if (deleted) toast.success(`${deleted} group${deleted === 1 ? "" : "s"} deleted.`);
      if (blocked.length) toast.error(`${blocked.length} could not be deleted because an occasion uses ${blocked.length === 1 ? "it" : "them"}: ${blocked.slice(0, 3).join(", ")}${blocked.length > 3 ? "…" : ""}`);
      setPicked(new Set()); setConfirmDelete(false); await load();
    } catch (err) { toast.error(getApiErrorMessage(err)); }
    finally { setDeletingGroups(false); }
  };
  const toggle = (id: string) => setOpen((current) => (current.has(id) ? new Set<string>() : new Set([id])));

  // The one chosen group, for the actions that work on a single group.
  const only = picked.size === 1 ? groups.find((g) => picked.has(g.id)) : undefined;
  const actOnOnly = (action: (group: RecipientGroup) => void) => () => { if (!only) return; setPicked(new Set()); action(only); };

  const removeMember = async (group: RecipientGroup, recipientId: string, name: string) => {
    if (!ready) return;
    setRemoving(recipientId);
    const remaining = group.recipientIds.filter((id) => id !== recipientId);
    try {
      await mutateModule("put", `${ready.groups}/${group.id}`, { name: group.name, recipientIds: remaining });
      // Drop them from what is already on screen, so the refreshed group doesn't trigger another fetch.
      setMembers((current) => current[group.id] ? { ...current, [group.id]: { ...current[group.id], signature: remaining.join(","), rows: current[group.id].rows.filter((r) => String(r.id) !== recipientId) } } : current);
      toast.success(`${name || "Recipient"} removed from ${group.name}.`);
      await load();
    } catch (err) { toast.error(getApiErrorMessage(err)); }
    finally { setRemoving(null); }
  };

  const addMembers = async (group: RecipientGroup, ids: string[], rows: Row[]) => {
    if (!ready) return;
    const next = [...group.recipientIds, ...ids];
    await mutateModule("put", `${ready.groups}/${group.id}`, { name: group.name, recipientIds: next });
    // Show them straight away from what we already have, so the refreshed group doesn't trigger another fetch.
    setMembers((current) => current[group.id]?.status === "ready" ? { ...current, [group.id]: { ...current[group.id], signature: next.join(","), rows: [...current[group.id].rows, ...rows] } } : current);
    toast.success(`${people(ids.length)} added to ${group.name}.`);
    setAddingTo(null);
    await load();
  };

  return <>
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      {embedded ? <span /> : <PeopleTabs active="recipient-groups" counts={{ recipients: recipientCount, groups: groups.length }} className="w-fit" />}
      <BottomAction className={cn("border-t-0 bg-canvas", picked.size > 0 && "max-md:hidden")}><Button className="max-lg:min-h-12 max-lg:w-full max-lg:!rounded-full" disabled={!ready} onClick={() => openSheet("new")}><Plus size={16} /> New group</Button></BottomAction>
    </div>

    {urls && "error" in urls && <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">{urls.error}</p>}
    {error && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800"><span>We couldn&apos;t load your groups. {error}</span><Button size="sm" variant="secondary" onClick={() => void load()}>Try again</Button></div>}

    <section className="overflow-hidden rounded-lg border border-line bg-white" aria-label="Recipient groups">
      <div className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="relative w-full sm:max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search groups" placeholder="Search groups" className={`${control} w-full pl-9`} />
        </div>
        <p className="text-sm text-muted" aria-live="polite">{loading ? "Loading…" : `${groups.length} ${groups.length === 1 ? "group" : "groups"} · ${people(uniquePeople)}`}</p>
      </div>

      {picked.size > 0 && <div role="region" aria-label="Selected groups" aria-live="polite" className="flex flex-wrap items-center gap-2 border-b border-line bg-brand-soft/60 px-4 py-2.5 max-md:hidden sm:px-6">
        <button type="button" role="checkbox" aria-checked="true" aria-label="Unselect all groups" onClick={() => setPicked(new Set())} className="press flex h-5 w-5 items-center justify-center rounded bg-brand text-white"><Check size={14} strokeWidth={3} /></button>
        <span className="text-xs font-semibold text-ink">{picked.size} selected</span>
        {picked.size < filtered.length && <button type="button" onClick={() => setPicked(new Set(filtered.map((g) => g.id)))} className="press inline-flex h-8 items-center rounded-md px-2.5 text-xs font-semibold text-brand hover:bg-white/70">Select all {filtered.length} groups</button>}
        <button type="button" onClick={() => setConfirmDelete(true)} className="press inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-white px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-50"><Trash2 size={15} /> Delete</button>
        <button type="button" aria-label="Clear selection" onClick={() => setPicked(new Set())} className="press ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-black/5"><X size={16} /></button>
      </div>}

      {loading ? <div className="space-y-3 p-6">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />)}</div>
        : !filtered.length ? <><p className="px-6 py-12 text-center text-muted">{search ? "No groups match your search." : "No groups yet. Create one to gift many people at once."}</p><DidYouMean term={search} onPick={setSearch} names={groups.map((g) => g.name)} /></>
          : <ul className="max-md:space-y-2 max-md:p-3">
            {filtered.map((group) => {
              const expanded = open.has(group.id);
              const state = members[group.id];
              const found = new Map((state?.rows ?? []).map((r) => [String(r.id), r]));
              const query = (memberSearch[group.id] ?? "").trim().toLowerCase();
              const shown = group.recipientIds
                .map((id) => ({ id, row: found.get(id) }))
                .filter(({ row }) => !query || (row && `${row.name ?? ""} ${row.mobileNumber ?? ""} ${cityOf(row)}`.toLowerCase().includes(query)));
              const canRemove = group.recipientIds.length > 1;
              return <li key={group.id} className={cn("border-t border-line md:first:border-t-0 max-md:rounded-xl max-md:border", picked.has(group.id) && "max-md:border-brand max-md:bg-brand-soft/40")}>
                <GroupCard group={group} expanded={expanded} selected={picked.has(group.id)} selecting={picked.size > 0} onOpen={() => toggle(group.id)} onSelect={() => pick(group.id)} />
                <div className="flex items-center hover:bg-slate-50/60 max-md:hidden">
                <label className="flex shrink-0 cursor-pointer items-center py-4 pl-4 sm:pl-6"><input type="checkbox" aria-label={`Select ${group.name}`} checked={picked.has(group.id)} onChange={() => pick(group.id)} className="h-4 w-4 rounded accent-brand" /></label>
                <button type="button" aria-expanded={expanded} onClick={() => toggle(group.id)} className="press flex w-full items-center gap-4 px-4 py-4 text-left sm:pr-6">
                  {expanded ? <ChevronDown className="size-5 shrink-0 text-muted" /> : <ChevronRight className="size-5 shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold text-ink">{group.name}</span><span className="block text-sm text-muted">{people(group.recipientIds.length)}</span></span>
                  <span className="hidden shrink-0 text-sm text-muted sm:block">{updated(group.updatedAt)}</span>
                </button>
                </div>

                {expanded && <div className="space-y-4 px-3 pb-3 pt-1 md:px-6 md:pb-5 md:pt-0 md:pl-[3.70rem]">
                  <div className="flex flex-col gap-3 rounded-xl border border-line bg-slate-50 px-4 py-3 max-md:flex-row max-md:items-center max-md:gap-2 max-md:border-0 max-md:bg-transparent max-md:p-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative w-full max-md:min-w-0 max-md:max-w-none max-md:flex-1 sm:max-w-xs">
                      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input type="search" value={memberSearch[group.id] ?? ""} onChange={(event) => setMemberSearch((current) => ({ ...current, [group.id]: event.target.value }))} aria-label={`Search recipients in ${group.name}`} placeholder="Search recipients" className="min-h-10 w-full rounded-lg border border-line bg-white py-2 max-md:rounded-full max-md:bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-4 focus:ring-brand/15" />
                    </div>
                    <div className="flex shrink-0 gap-2 max-md:gap-1.5 max-md:[&>button]:h-10 max-md:[&>button]:min-h-10 max-md:[&>button]:w-10 max-md:[&>button]:!rounded-full max-md:[&>button]:!px-0">
                      {canSend && <Button size="sm" variant="secondary" onClick={() => void sendToGroup(group)}><Gift size={14} /> <span className="max-md:sr-only">Send gift</span></Button>}
                      <Button size="sm" onClick={() => openAdd(group)}><Plus size={14} /> <span className="max-md:sr-only">Add recipients</span></Button>
                      <Button size="sm" variant="secondary" onClick={() => openSheet(group)}><Pencil size={14} className="md:hidden" /> <span className="max-md:sr-only">Edit group</span></Button>
                    </div>
                  </div>

                  {!state || state.status === "loading" ? <div className="space-y-2 rounded-xl border border-line p-4" aria-busy="true">{Array.from({ length: Math.min(group.recipientIds.length, 4) }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />)}</div>
                    : state.status === "error" ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-800"><span>We couldn&apos;t load these recipients. {state.error}</span><Button size="sm" variant="secondary" onClick={() => void loadMembers(group)}>Try again</Button></div>
                      : !shown.length ? <><p className="rounded-xl border border-line px-4 py-8 text-center text-muted">No recipients match your search.</p><DidYouMean term={memberSearch[group.id] ?? ""} onPick={(name) => setMemberSearch((current) => ({ ...current, [group.id]: name }))} names={(members[group.id]?.rows ?? []).map((r) => String(r.name ?? ""))} /></>
                        : <>
                        <ul aria-label={`Recipients in ${group.name}`} className="space-y-2 md:hidden">
                          {shown.map(({ id, row }) => <MemberCard key={id} row={row} removeDisabled={removing === id || !canRemove}
                            onGift={canSend && row ? () => sendToPerson(group, id, String(row.name ?? "Recipient")) : undefined} onRemove={() => setMemberToRemove({ group, id, name: String(row?.name ?? "") })} />)}
                        </ul>
                        <CardList label={`Recipients in ${group.name}`} className="!p-0 max-md:hidden">
                          {shown.map(({ id, row }) => <RecordCard key={id} title={<span className="capitalize">{row ? String(row.name ?? "Unnamed") : "Removed recipient"}</span>}
                            avatar={<Avatar name={String(row?.name ?? "")} src={(row as DirectoryRow | undefined)?.avatarUrl ?? undefined} className="h-11 w-11 text-sm" />}
                            subtitle={relationshipMeta((row as DirectoryRow | undefined)?.relationship)?.label} value={row ? cardBudget(row) : undefined}
                            actions={<>{canSend && row && <Button size="sm" variant="secondary" className="min-h-10" onClick={() => sendToPerson(group, id, String(row.name ?? "Recipient"))}><Gift size={14} /> Send gift</Button>}<Button size="sm" variant="secondary" className="min-h-10 text-rose-700" disabled={removing === id || !canRemove} onClick={() => setMemberToRemove({ group, id, name: String(row?.name ?? "") })}>Remove</Button></>}>
                            {row && <PersonCardLines row={row} />}
                          </RecordCard>)}
                        </CardList>
                        <div className="overflow-x-auto rounded-xl border border-line max-lg:hidden">
                          <table className={`${table.root} min-w-[38rem]`}>
                            <thead className={table.head}><tr className={table.headRow}>
                              <th className={table.th}>Recipient</th><th className={table.th}>Mobile</th><th className={table.th}>City</th><th className={table.th}>Birthday</th><th className={`${table.th} text-right`}>Actions</th>
                            </tr></thead>
                            <tbody>
                              {shown.map(({ id, row }) => <tr key={id} className={table.rowCompact}>
                                <td className={`${table.td} text-sm font-semibold capitalize text-ink`}>{row ? String(row.name ?? "Unnamed") : <span className="text-muted">Removed recipient</span>}</td>
                                <td className={`${table.td} whitespace-nowrap tabular-nums text-slate-600`}>{prettyMobile(row?.mobileNumber)}</td>
                                <td className={`${table.td} text-slate-600`}>{cityOf(row)}</td>
                                <td className={`${table.td} whitespace-nowrap tabular-nums text-slate-600`}>{shortDate(row?.dateOfBirth)}</td>
                                <td className={`${table.td} space-x-2 whitespace-nowrap text-right`}>{canSend && row && <Button size="sm" variant="secondary" onClick={() => sendToPerson(group, id, String(row.name ?? "Recipient"))}><Gift size={14} /> Send gift</Button>}<Button size="sm" variant="secondary" className="text-rose-700" disabled={removing === id || !canRemove} title={canRemove ? undefined : "A group needs at least one recipient"} aria-label={`Remove ${String(row?.name ?? "recipient")} from ${group.name}`} onClick={() => setMemberToRemove({ group, id, name: String(row?.name ?? "") })}>Remove</Button></td>
                              </tr>)}
                            </tbody>
                          </table>
                        </div></>}
                </div>}
              </li>;
            })}
          </ul>}
    </section>

    <BottomActionSpace />
    {/* Phones: the actions stay at the bottom of the screen, in place of "New group". */}
    {picked.size > 0 && <>
      <div aria-hidden className="h-14 md:hidden" />
      <BottomAction className="px-2 py-1.5 md:hidden">
        <div role="region" aria-label="Selected groups" className="md:hidden">
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Clear selection" onClick={() => setPicked(new Set())} className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink active:bg-slate-100"><X size={20} /></button>
            <p className="min-w-0 flex-1 truncate text-base font-semibold tabular-nums text-ink" aria-live="polite">{picked.size} selected</p>
            {picked.size < filtered.length && <button type="button" onClick={() => setPicked(new Set(filtered.map((g) => g.id)))} className="press h-10 shrink-0 rounded-lg px-3 text-sm font-semibold text-brand">Select all ({filtered.length})</button>}
          </div>
          <div className={cn("grid gap-1 border-t border-line/70 pt-1", canSend ? "grid-cols-4" : "grid-cols-3")}>
            <button type="button" disabled={!only} onClick={actOnOnly(openSheet)} className={TILE}><Pencil size={20} className="text-brand" />Edit</button>
            <button type="button" disabled={!only} onClick={actOnOnly(openAdd)} className={TILE}><UserPlus size={20} className="text-brand" />Add people</button>
            {canSend && <button type="button" disabled={!only} onClick={actOnOnly((group) => void sendToGroup(group))} className={TILE}><Gift size={20} className="text-brand" />Gift</button>}
            <button type="button" onClick={() => setConfirmDelete(true)} className={cn(TILE, "text-rose-700")}><Trash2 size={20} />Delete</button>
          </div>
        </div>
      </BottomAction>
    </>}

    {sheetAsk.dialog}
    {canSend && <SendGiftDialog target={sendTarget} tenantId={ownerOf(sendTarget?.people[0]?.id) ?? tenantId!} onClose={() => setSendTarget(null)} onSent={() => setSendTarget(null)} />}
    <DeleteDialog open={!!memberToRemove} busy={!!memberToRemove && removing === memberToRemove.id} title="Remove" confirmLabel="Yes, Remove" message={`Are you sure you want to remove ${memberToRemove?.name || "this recipient"} from ${memberToRemove?.group.name ?? "this group"}? They stay in your recipients.`}
      onConfirm={async () => { const m = memberToRemove; if (!m) return; await removeMember(m.group, m.id, m.name); setMemberToRemove(null); }} onClose={() => setMemberToRemove(null)} />
    <DeleteDialog open={confirmDelete} busy={deletingGroups} message={`Are you sure you want to delete ${picked.size === 1 ? "this group" : `${picked.size} groups`}? The people in ${picked.size === 1 ? "it" : "them"} stay in your recipients.`} onConfirm={() => void deleteGroups()} onClose={() => setConfirmDelete(false)} />
    <AddRecipientsSheet group={addingTo} recipients={everyone && peopleOf(addingOwner, everyone)} loading={everyoneLoading || (!!addingTo && !everyone)} onClose={() => setAddingTo(null)} onSubmit={(ids, rows) => addMembers(addingTo!, ids, rows)} />
    <GroupSheet group={sheetAsk.ready ? groupSheet : null} endpoint={sheetAsk.tenantId && user ? moduleConfig["recipient-groups"].endpoint(user, sheetAsk.tenantId) : ready?.groups ?? ""} recipients={peopleOf(sheetAsk.tenantId, everyone ?? [])} loadingRecipients={everyoneLoading} onClose={() => setGroupSheet(null)} onSaved={() => { setGroupSheet(null); void load(); }} />
  </>;
}
