"use client";

import Link from "next/link";
import { useEffect, useState, type FocusEvent, type MouseEvent } from "react";
import { usePathname } from "next/navigation";
import { useAppSelector } from "@/store/hooks";
import { cn } from "@/lib/utils";
import { shortName, type ClientBranding } from "@/lib/use-client-branding";
import { moduleConfig, type PlatformRole } from "@/features/modules/module-config";
import { Home, Building2, Users, CalendarDays, ClipboardList, Gift, Wallet, CalendarRange, History, Lightbulb, Plug, X, ChevronLeft, ChevronRight } from "lucide-react";

type Role = PlatformRole;

export interface NavItem { label: string; href: string; icon: typeof Home; roles: Role[]; /** Extra paths that highlight this item. */ also?: string[] }

const item = (key: string, label: string, icon: typeof Home, also?: string[]): NavItem => ({ label, href: `/${key}`, icon, roles: moduleConfig[key].roles, also });

// Who can see what comes from each module's `roles` in module-config — one source of truth.
// "Users" (team-users) hidden from nav — backend module still active
export const NAV: NavItem[] = [
  { label: "Home", href: "/home", icon: Home, roles: ["CLIENT", "TOFAA_TEAM", "SUPER_ADMIN"] },
  item("occasions", "Gift Calendar", CalendarDays),
  item("gift-ideas", "Gift Ideas", Lightbulb),
  item("recipients", "People", Users, ["/recipient-groups"]),
  item("requests", "Gift requests", ClipboardList),
  item("credits", "Budgets", Wallet),
  item("activity", "Activity", History),
  item("gifts", "Gifts", Gift),
  item("events", "Events", CalendarRange),
  item("clients", "Clients", Building2),
  { label: "CRM connection", href: "/integrations", icon: Plug, roles: ["SUPER_ADMIN"] }
];

/** The top of the menu, as in TOFAA CRM: TOFAA's mark, or for a client's team their company's logo (its short name
 *  without one). In the icon-only menu just the mark shows. */
function Brand({ branding, collapsed }: { branding?: ClientBranding | null; collapsed?: boolean }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [branding?.logoUrl]);
  // Switched off for a client: their name is neither written in the menu nor shown on hover.
  const showName = branding?.showSidebarName !== false;
  const hoverName = showName ? branding?.name : undefined;
  // In the full menu a client's logo is shown large and whole, with the company name under it.
  if (branding?.logoUrl && !broken && !collapsed) return <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5 py-3" title={hoverName}>
    {/* eslint-disable-next-line @next/next/no-img-element -- the client's uploaded logo */}
    <img src={branding.logoUrl} alt={`${branding.name} logo`} onError={() => setBroken(true)} className="h-24 w-full object-contain" />
    {showName && <span className="w-full break-words text-center text-xs font-bold leading-tight text-slate-900 capitalize">{branding.name}</span>}
  </div>;
  return <div className="flex min-w-0 items-center gap-2.5 overflow-hidden" title={hoverName}>
    {branding?.logoUrl && !broken
      // eslint-disable-next-line @next/next/no-img-element -- the client's uploaded logo
      ? <img src={branding.logoUrl} alt={`${branding.name} logo`} onError={() => setBroken(true)} className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 bg-white object-contain" />
      : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white">{branding ? shortName(branding.name) : "T"}</span>}
    {!collapsed && showName && (branding
      // A company name is shown in full: smaller, and on a second (or third) line when it is long.
      ? <span className="line-clamp-3 min-w-0 break-words pr-2 text-xs font-bold leading-tight text-slate-900">{branding.name}</span>
      : <span className="truncate text-base font-bold tracking-tight text-slate-900">TOFAA Gifting</span>)}
  </div>;
}

type Tip = { text: string; top: number; left: number } | null;
type ShowTip = (text: string) => (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => void;

function NavList({ collapsed, onNavigate, onTip, onTipEnd }: { collapsed?: boolean; onNavigate?: () => void; onTip?: ShowTip; onTipEnd?: () => void }) {
  const pathname = usePathname();
  const role = (useAppSelector((state) => state.auth.user?.platformRole) || "CLIENT") as Role;
  return <nav aria-label="Main" onScroll={onTipEnd} className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 pb-4 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {NAV.filter((entry) => entry.roles.includes(role)).map(({ label, href, icon: Icon, also }) => {
      const active = [href, ...(also ?? [])].some((path) => pathname === path || (path !== "/home" && pathname.startsWith(path)));
      return <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? label : undefined}
        onMouseEnter={onTip?.(label)} onMouseLeave={onTipEnd} onFocus={onTip?.(label)} onBlur={onTipEnd}
        className={cn("group relative flex items-center rounded-xl text-sm font-medium transition-colors", collapsed ? "h-11 justify-center" : "gap-3 px-3 py-2.5", active ? "bg-brand-soft text-brand" : "text-slate-600 hover:bg-slate-100")}>
        <Icon className="h-[1.15rem] w-[1.15rem] shrink-0" />
        {!collapsed && <span className="truncate">{label}</span>}
      </Link>;
    })}
  </nav>;
}

const Footer = ({ collapsed }: { collapsed?: boolean }) =>
  <div title="TOFAA India" className="shrink-0 border-t border-slate-100 px-2 py-3 text-center text-xs font-semibold text-slate-500">{collapsed ? "TI" : "TOFAA India"}</div>;

export function Sidebar({ mobileOpen = false, onClose = () => {}, branding, collapsed = false, onToggle }: {
  mobileOpen?: boolean; onClose?: () => void; branding?: ClientBranding | null; collapsed?: boolean; onToggle?: () => void;
}) {
  const pathname = usePathname();
  const [tip, setTip] = useState<Tip>(null);
  // In the icon-only menu each item shows its name beside it, on hover or keyboard focus.
  const showTip: ShowTip = (text) => (event) => {
    if (!collapsed) return;
    const box = event.currentTarget.getBoundingClientRect();
    setTip({ text, top: box.top + box.height / 2, left: box.right + 12 });
  };
  const hideTip = () => setTip(null);
  useEffect(hideTip, [collapsed, pathname]);
  useEffect(() => { onClose(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen, onClose]);

  return <>
    <aside className={cn("fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-slate-200 bg-white transition-[width] duration-200 ease-out lg:flex", collapsed ? "w-[4.5rem]" : "w-60")}>
      <div className={cn("flex min-h-14 shrink-0 items-center", collapsed ? "justify-center" : "px-4")}><Brand branding={branding} collapsed={collapsed} /></div>
      <NavList collapsed={collapsed} onTip={showTip} onTipEnd={hideTip} />
      {branding && <Footer collapsed={collapsed} />}
      {collapsed && tip && <span role="tooltip" style={{ top: tip.top, left: tip.left }} className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-float">
        {tip.text}<span aria-hidden="true" className="absolute -left-1 top-1/2 h-2 w-2 -translate-y-1/2 rotate-45 bg-slate-900" />
      </span>}
      {/* The round toggle sits on the menu's right border, as in the CRM. No translate: the press effect replaces `transform`. */}
      {onToggle && <button type="button" onClick={onToggle} aria-label={collapsed ? "Expand menu" : "Collapse menu"} aria-expanded={!collapsed} title={collapsed ? "Expand menu" : "Collapse menu"}
        className="press absolute -right-3 top-[15px] z-40 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-soft transition-colors hover:border-brand/40 hover:bg-brand-soft hover:text-brand">
        {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
      </button>}
    </aside>
    {mobileOpen && <div className="fixed inset-0 z-[60] lg:hidden" role="presentation">
      <div className="absolute inset-0 bg-slate-900/40 animate-fade-in" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 flex w-full flex-col bg-white sm:w-72 sm:rounded-r-3xl pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-float animate-drawer-in">
        <div className={cn("flex min-h-14 shrink-0 items-center justify-between gap-2 px-4", branding?.logoUrl && "max-sm:pl-[3.75rem]")}><Brand branding={branding} /><button onClick={onClose} aria-label="Close menu" className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"><X size={20} /></button></div>
        <NavList onNavigate={onClose} />
        {branding && <Footer />}
      </aside>
    </div>}
  </>;
}
