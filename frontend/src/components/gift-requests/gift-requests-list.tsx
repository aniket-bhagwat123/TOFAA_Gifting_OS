"use client";

import { useClientFirst } from "@/components/layout/client-chooser";
import { ownerOf } from "@/services/all-clients";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Gift, Plus, Search, Calendar as CalendarIcon, ListFilter, Users } from "lucide-react";
import { moduleConfig } from "@/features/modules/module-config";
import { loadAllModuleRecords } from "@/features/modules/module-utils";
import { getModuleRecords } from "@/features/modules/module.service";
import { getApiErrorMessage } from "@/services/api-client";
import { Tab, TabBar } from "@/components/ui/tab-bar";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterMenu } from "@/components/ui/filter-menu";
import { HoverScrollX } from "@/components/ui/hover-scroll-x";
import { control, pageButton, table } from "@/components/ui/table-styles";
import { Avatar } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { GiftRequestWizard } from "./gift-request-wizard";
import { UpcomingPanel } from "./upcoming-panel";
import { type GiftRequest, type GiftStatus, STATUS_META, STATUS_ORDER, StatusChip, budgetLabel, codeOf, day, roleShort, useTenantId } from "./shared";
import { DidYouMean, listNames } from "@/components/ui/did-you-mean";
import { CardList, CardsMessage } from "@/components/ui/record-card";
import { BottomAction, BottomActionSpace, MobileFilters } from "@/components/ui/mobile-filters";

const PAGE_SIZES = [10, 20, 30, 40, 50, 100]; // the API allows 100 at most
const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_KEY = "tofaa-gift-requests-page-size";
type StatusKey = "ALL" | "UPCOMING" | GiftStatus;
type DateKey = "ANY" | "TODAY" | "LAST_7" | "LAST_30" | "THIS_MONTH" | "CUSTOM";
const TABS: StatusKey[] = ["ALL", "DRAFT", "SUBMITTED", "IN_REVIEW", "NEEDS_INFO", "PROPOSAL_READY", "CONFIRMED", "UPCOMING"];
const tabLabel = (key: StatusKey) => (key === "ALL" ? "All" : key === "UPCOMING" ? "Upcoming" : STATUS_META[key].label);
const DATE_OPTIONS: Array<{ value: DateKey; label: string }> = [
  { value: "ANY", label: "Any date" }, { value: "TODAY", label: "Today" }, { value: "LAST_7", label: "Last 7 days" },
  { value: "LAST_30", label: "Last 30 days" }, { value: "THIS_MONTH", label: "This month" }, { value: "CUSTOM", label: "Custom range" },
];
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function dateRange(key: DateKey, from: string, to: string): { dateFrom?: string; dateTo?: string } {
  const today = new Date();
  const ago = (days: number) => { const date = new Date(today); date.setDate(date.getDate() - days); return iso(date); };
  switch (key) {
    case "TODAY": return { dateFrom: iso(today), dateTo: iso(today) };
    case "LAST_7": return { dateFrom: ago(6), dateTo: iso(today) };
    case "LAST_30": return { dateFrom: ago(29), dateTo: iso(today) };
    case "THIS_MONTH": return { dateFrom: iso(new Date(today.getFullYear(), today.getMonth(), 1)), dateTo: iso(today) };
    case "CUSTOM": return { dateFrom: from || undefined, dateTo: to || undefined };
    default: return {};
  }
}

/** "Today, 11:30 AM" for today, otherwise "Mar 10, 2025". */
function createdLabel(value: string) {
  const when = new Date(value);
  if (when.toDateString() === new Date().toDateString()) return `Today, ${when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  return when.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function GiftRequestsList({ startNew = false }: { startNew?: boolean }) {
  const { user, tenantId, isClient } = useTenantId();
  const canCreate = !!user; // client users, KAMs and super admins
  const router = useRouter();
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<StatusKey>("ALL");
  const [dateKey, setDateKey] = useState<DateKey>("ANY");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [recipients, setRecipients] = useState<Array<{ value: string; label: string; hint?: string }>>([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  // The chosen size is remembered in this browser.
  useEffect(() => { try { const saved = Number(window.localStorage.getItem(PAGE_SIZE_KEY)); if (PAGE_SIZES.includes(saved)) setPageSize(saved); } catch { /* the default is fine */ } }, []);
  const changePageSize = (size: number) => { setPageSize(size); setPage(1); try { window.localStorage.setItem(PAGE_SIZE_KEY, String(size)); } catch { /* ignore */ } };
  const [items, setItems] = useState<GiftRequest[] | null>(null);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<{ total: number; byStatus: Record<string, number> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wizard, setWizard] = useState<{ editId?: string } | null>(startNew || searchParams.get("new") === "1" ? {} : null);
  const [refresh, setRefresh] = useState(0);
  const ask = useClientFirst({ active: !!wizard, fixed: ownerOf(wizard?.editId), onCancel: () => closeWizard() });

  useEffect(() => { const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300); return () => clearTimeout(timer); }, [search]);

  // The recipient filter is filled from the client's own recipient list.
  useEffect(() => {
    if (!user || !tenantId) return;
    let cancelled = false;
    loadAllModuleRecords(moduleConfig.recipients.endpoint(user, tenantId)).then((rows) => {
      if (cancelled) return;
      setRecipients(rows.map((row) => ({ value: String(row.id), label: String(row.name ?? "Unnamed"), hint: String((row.address as { city?: string } | undefined)?.city ?? row.mobileNumber ?? "") })).sort((a, b) => a.label.localeCompare(b.label)));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user, tenantId]);

  const range = useMemo(() => dateRange(dateKey, customFrom, customTo), [dateKey, customFrom, customTo]);
  const load = useCallback(async () => {
    if (!tenantId || status === "UPCOMING") return;
    try {
      const list = await getModuleRecords(`/tenants/${tenantId}/gift-requests`, { page, limit: pageSize, status: status === "ALL" ? undefined : status, search: query || undefined, recipientId: recipientId || undefined, dateFrom: range.dateFrom, dateTo: range.dateTo });
      const data = list as { items: GiftRequest[]; pagination?: { totalRecords?: number; total_records?: number } };
      setItems(data.items ?? []);
      setTotal(Number(data.pagination?.totalRecords ?? data.pagination?.total_records ?? data.items?.length ?? 0));
      setError(null);
    } catch (err) { setError(getApiErrorMessage(err)); setItems([]); }
  }, [tenantId, page, pageSize, status, query, recipientId, range]);
  useEffect(() => { setItems(null); void load(); }, [load, refresh]);
  useEffect(() => {
    if (!tenantId) return;
    getModuleRecords(`/tenants/${tenantId}/gift-requests/summary`, {}).then((summary) => setCounts(summary as { total: number; byStatus: Record<string, number> })).catch(() => setCounts({ total: 1, byStatus: {} }));
  }, [tenantId, refresh]);

  const filtered = (status !== "ALL" && status !== "UPCOMING") || !!query || !!recipientId || dateKey !== "ANY";
  const reset = () => { setStatus("ALL"); setDateKey("ANY"); setCustomFrom(""); setCustomTo(""); setRecipientId(""); setSearch(""); setQuery(""); setPage(1); };
  const closeWizard = () => { setWizard(null); if (startNew || searchParams.get("new") === "1") router.replace("/requests"); };

  if (!tenantId) return <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-base text-amber-900">{isClient ? "Your account isn't linked to an organisation yet. Please contact TOFAA." : "Choose a tenant from the “Viewing” menu at the top first."}</div>;

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const countOf = (key: StatusKey) => (key === "ALL" ? counts?.total : key === "UPCOMING" ? undefined : counts?.byStatus[key]) ?? 0;
  // With no requests at all the empty card holds the one "New request" button; the top one appears once there is data.
  // (The Upcoming tab has no such card, so it keeps the top button.)
  const showTopNew = canCreate && (status === "UPCOMING" || (counts?.total ?? 0) > 0);
  const pageNumbers = Array.from({ length: pages }, (_, index) => index + 1).filter((number) => number === 1 || number === pages || Math.abs(number - page) <= 1);
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const statusOptions = [{ value: "ALL", label: "All statuses" }, ...STATUS_ORDER.map((key) => ({ value: key, label: STATUS_META[key].label }))];

  const tabBar = <TabBar label="Filter by status" wrapperClassName="min-w-0 max-w-full">
    {TABS.map((key) => <Tab key={key} active={status === key} count={key === "UPCOMING" ? undefined : countOf(key)} onClick={() => { setStatus(key); setPage(1); }}>{tabLabel(key)}</Tab>)}
  </TabBar>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 max-lg:hidden">{tabBar}</div>
      {showTopNew && <BottomAction><Button className="max-lg:min-h-12 max-lg:w-full" onClick={() => setWizard({})}><Plus size={16} /> New request</Button></BottomAction>}
    </div>
    {status !== "UPCOMING" && (counts?.total ?? 0) > 0 && <MobileFilters className="!mt-0" search={{ value: search, onChange: setSearch, placeholder: "Search requests…" }} onClear={reset} filters={[
      { key: "status", label: "Status", value: status === "ALL" ? "" : status, onChange: (value) => { setStatus((value || "ALL") as StatusKey); setPage(1); }, options: [{ value: "", label: "Any status" }, ...statusOptions.slice(1)] },
      { key: "date", label: "Created", value: dateKey, none: "ANY", onChange: (value) => { setDateKey(value as DateKey); setPage(1); }, options: DATE_OPTIONS },
      ...(dateKey === "CUSTOM" ? [{ key: "from", label: "From", value: customFrom, onChange: (value: string) => { setCustomFrom(value); setPage(1); } }, { key: "to", label: "To", value: customTo, onChange: (value: string) => { setCustomTo(value); setPage(1); } }] : []),
      { key: "recipient", label: "Recipient", value: recipientId, onChange: (value) => { setRecipientId(value); setPage(1); }, options: [{ value: "", label: "Any recipient" }, ...recipients] },
    ]} />}

    <div className="grid items-start gap-6">
      <div className="min-w-0">
        {status === "UPCOMING" ? <UpcomingPanel /> : counts === null ? <Card className="flex min-h-[22rem] items-center justify-center"><Spinner /></Card> : counts.total === 0 ? <Card className="p-4">
          <EmptyState title="No gift requests yet" description="Ready to send something special? Start a gift request." action={canCreate ? <Button onClick={() => setWizard({})}><Plus size={17} /> New request</Button> : undefined} />
        </Card> : <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line/70 px-4 py-3 max-lg:hidden sm:px-5">
            <div className="relative min-w-full flex-1 sm:min-w-[17.5rem] sm:max-w-[26rem]">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by recipient, occasion or request ID…" aria-label="Search gift requests" className={cn(control, "w-full pl-9")} />
            </div>
            <div className="chip-row w-full sm:contents">
            <FilterMenu icon={<CalendarIcon size={16} />} label="Any date" value={dateKey} options={DATE_OPTIONS} onChange={(value) => { setDateKey(value as DateKey); setPage(1); }} />
            {dateKey === "CUSTOM" && <div className="flex items-center gap-2 text-sm">
              <input type="date" aria-label="From date" value={customFrom} max={customTo || undefined} onChange={(event) => { setCustomFrom(event.target.value); setPage(1); }} className={control} />
              <span className="text-muted">to</span>
              <input type="date" aria-label="To date" value={customTo} min={customFrom || undefined} onChange={(event) => { setCustomTo(event.target.value); setPage(1); }} className={control} />
            </div>}
            <FilterMenu icon={<Users size={16} />} label="Any recipient" searchable width="w-72" value={recipientId} options={[{ value: "", label: "Any recipient" }, ...recipients]} onChange={(value) => { setRecipientId(value); setPage(1); }} />
            <FilterMenu icon={<ListFilter size={16} />} label="Any status" value={status === "ALL" ? "" : status} options={[{ value: "", label: "Any status" }, ...statusOptions.slice(1)]} onChange={(value) => { setStatus((value || "ALL") as StatusKey); setPage(1); }} />
            <Button variant="ghost" className="min-h-9 px-3 text-sm" onClick={reset} disabled={!filtered}>Reset</Button>
            </div>
          </div>

          {error && <div role="alert" className="mx-4 mb-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">We couldn't load your requests. {error}</div>}
          {items === null ? <CardsMessage><Spinner /></CardsMessage> : !items.length ? <CardsMessage>
            <EmptyState title={filtered ? "No requests match" : "No gift requests yet"} description={filtered ? "Try a different search or filter." : "Ready to send something special? Start a gift request."} action={filtered ? <Button variant="secondary" onClick={reset}>Reset filters</Button> : undefined} />
            <DidYouMean term={query ? search : ""} onPick={setSearch} watch={`${tenantId}|${status}|${recipientId}|${range.dateFrom}|${range.dateTo}`} load={() => listNames(`/tenants/${tenantId}/gift-requests`, { status: status === "ALL" ? undefined : status, recipientId: recipientId || undefined, dateFrom: range.dateFrom, dateTo: range.dateTo }, (r: GiftRequest) => [r.recipientName, r.title])} />
          </CardsMessage> : <CardList label="Gift requests" className="gap-2 md:grid-cols-1">
            {items.map((request) => {
              const occasionDate = request.occasionDate ?? request.eventDate ?? request.deliveryDate;
              const occasion = request.occasionName ?? request.eventName ?? "—";
              const about = [request.relationship, (request as GiftRequest & { tenantName?: string }).tenantName].filter(Boolean).join(" · ");
              // One row per request. Under 480px the occasion and requester do not fit beside the rest: they take a second line.
              return <li key={request.id} className="relative flex min-w-0 items-center gap-2.5 rounded-xl border max-[479px]:flex-wrap max-[479px]:gap-y-1.5 border-line bg-white px-3 py-2 transition active:bg-brand-soft/30">
                <Link href={`/requests/${request.id}`} aria-label={`Open request ${codeOf(request)} for ${request.recipientName ?? "recipient"}`} className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
                <Avatar name={request.recipientName} src={request.recipientAvatarUrl} className="h-9 w-9 text-xs" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold leading-snug text-ink">{request.recipientName ?? "—"}</p>
                  <p className="truncate text-xs tabular-nums text-muted">{codeOf(request)}{about && ` · ${about}`}</p>
                </div>
                <div className="min-w-0 flex-1 max-[479px]:order-last max-[479px]:flex max-[479px]:basis-full max-[479px]:items-center max-[479px]:justify-between max-[479px]:gap-3 max-[479px]:border-t max-[479px]:border-line/70 max-[479px]:pt-1.5">
                  <p className="flex min-w-0 items-center gap-1.5 text-sm leading-snug text-ink max-[479px]:text-xs"><Gift size={14} aria-hidden className="shrink-0 text-brand" /><span className="truncate">{occasion}</span></p>
                  <p className="truncate text-xs text-muted max-[479px]:shrink-0 max-[479px]:max-w-[55%]">By {request.createdByName ?? "—"}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold leading-snug tabular-nums text-ink">{budgetLabel(request)}</p>
                  <p className="text-xs tabular-nums text-muted">{occasionDate ? day(occasionDate) : "—"}</p>
                </div>
                <span className="shrink-0"><StatusChip status={request.status} /></span>
              </li>;
            })}
          </CardList>}
          <HoverScrollX wrapperClassName="max-lg:hidden">
            <table className={cn(table.root, "min-w-[52rem]")}>
              <thead className={table.head}><tr className={table.headRow}>
                {["Request", "Recipient", "Occasion", "Requested by", "Budget", "Status"].map((heading, index) => <th key={heading} scope="col" className={cn(table.th, "md:px-4 md:first:pl-5 md:last:pr-5", index === 5 && "text-right")}>{heading}</th>)}
              </tr></thead>
              <tbody>
                {items === null ? <tr><td colSpan={6} className="h-72 p-0"><div className="flex h-72 w-full items-center justify-center"><Spinner /></div></td></tr> : !items.length ? <tr><td colSpan={6} className="p-2">
                  <><EmptyState title={filtered ? "No requests match" : "No gift requests yet"} description={filtered ? "Try a different status, recipient or search." : "Ready to send something special? Start a gift request."} action={filtered ? <Button variant="secondary" onClick={reset}>Reset filters</Button> : undefined} /><DidYouMean term={query ? search : ""} onPick={setSearch} watch={`${tenantId}|${status}|${recipientId}|${range.dateFrom}|${range.dateTo}`} load={() => listNames(`/tenants/${tenantId}/gift-requests`, { status: status === "ALL" ? undefined : status, recipientId: recipientId || undefined, dateFrom: range.dateFrom, dateTo: range.dateTo }, (r: GiftRequest) => [r.recipientName, r.title])} /></>
                </td></tr> : items.map((request) => {
                  const occasion = request.occasionName ?? request.eventName;
                  const occasionDate = request.occasionDate ?? request.eventDate ?? request.deliveryDate;
                  const cell = cn(table.td, "md:px-4 md:first:pl-5 md:last:pr-5");
                  return <tr key={request.id} onClick={() => router.push(`/requests/${request.id}`)} className={cn(table.row, "group cursor-pointer")}>
                    <td className={cell}>
                      <Link href={`/requests/${request.id}`} onClick={(event) => event.stopPropagation()} className="block whitespace-nowrap text-sm font-semibold leading-snug text-ink hover:underline">{codeOf(request)}</Link>
                      <span className="block whitespace-nowrap text-xs leading-snug tabular-nums text-muted">{createdLabel(request.createdAt)}</span>
                    </td>
                    <td className={cell}>
                      <div className="flex items-center gap-3"><Avatar name={request.recipientName} src={request.recipientAvatarUrl} className="h-9 w-9 text-xs" /><div className="min-w-0"><p className="max-w-[12rem] truncate text-sm font-semibold leading-snug text-ink">{request.recipientName ?? "—"}</p><p className="max-w-[12rem] truncate text-xs leading-snug text-muted">{[request.relationship, (request as GiftRequest & { tenantName?: string }).tenantName].filter(Boolean).join(" · ") || "—"}</p></div></div>
                    </td>
                    <td className={cell}>
                      <div className="flex items-center gap-3"><span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><Gift size={18} /></span><div className="min-w-0"><p className="max-w-[12rem] truncate text-sm font-medium leading-snug text-ink">{occasion ?? "—"}</p><p className="whitespace-nowrap text-xs leading-snug tabular-nums text-muted">{occasionDate ? day(occasionDate) : "—"}</p></div></div>
                    </td>
                    <td className={cell}>
                      <div className="flex items-center gap-3"><Avatar name={request.createdByName} src={request.createdByAvatarUrl} className="h-9 w-9 text-xs" /><div className="min-w-0"><p className="max-w-[11rem] truncate text-sm font-medium leading-snug text-ink">{request.createdByName ?? "—"}</p><p className="text-xs leading-snug text-muted">{roleShort(request.createdByRole) || "—"}</p></div></div>
                    </td>
                    <td className={cn(cell, "whitespace-nowrap text-sm font-semibold tabular-nums text-ink")}>{budgetLabel(request)}</td>
                    <td className={cn(cell, "text-right")}><StatusChip status={request.status} /></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </HoverScrollX>
          <div className={table.footer}>
            <p className="text-sm tabular-nums text-muted">{items?.length ? `Showing ${from}–${from + items.length - 1} of ${total} request${total === 1 ? "" : "s"}` : items ? "Showing 0 requests" : ""}</p>
            <label className="flex items-center gap-2 text-xs text-muted">Rows per page
              <select aria-label="Rows per page" value={pageSize} onChange={(event) => changePageSize(Number(event.target.value))} className="h-9 rounded-md border border-line bg-white px-2 text-xs font-medium text-ink outline-none focus:border-brand">
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <nav aria-label="Pagination" className="flex items-center gap-1.5">
              <Button size="sm" variant="secondary" className="min-h-9 rounded-lg px-3" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
              {pageNumbers.map((number, index) => <span key={number} className="flex items-center gap-1.5">
                {index > 0 && number - pageNumbers[index - 1] > 1 && <span className="text-muted">…</span>}
                <button type="button" aria-label={`Page ${number}`} aria-current={number === page ? "page" : undefined} onClick={() => setPage(number)} className={cn(pageButton, number === page ? "bg-brand text-white" : "border border-line bg-white text-ink hover:bg-slate-50")}>{number}</button>
              </span>)}
              <Button size="sm" variant="secondary" className="min-h-9 rounded-lg px-3" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
            </nav>
          </div>
        </Card>}
      </div>
    </div>

    {ask.dialog}
    {showTopNew && <BottomActionSpace />}
    {wizard && ask.ready && (canCreate || wizard.editId) && <GiftRequestWizard requestId={wizard.editId} forTenant={ask.tenantId} onClose={closeWizard} onChanged={() => setRefresh((value) => value + 1)} />}
  </div>;
}
