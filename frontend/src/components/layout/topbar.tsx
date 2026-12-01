"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, LogOut, Menu, Eye, ChevronDown, User } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { shortName, type ClientBranding } from "@/lib/use-client-branding";
import { ButtonSpinner } from "@/components/ui/spinner";
import Link from "next/link";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { logoutUser } from "@/features/auth/auth.slice";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { displayName } from "@/lib/utils";
import { selectedTenantKey, setSelectedTenant } from "@/features/modules/modules.slice";
import { ALL_CLIENTS } from "@/services/all-clients";

const moduleTitles: Record<string, string> = {
  home: "Home",
  requests: "Gift requests",
  gifts: "Gifts",
  events: "Events",
  occasions: "Gift Calendar",
  "gift-ideas": "Gift Ideas",
  credits: "Budgets",
  clients: "Clients",
  recipients: "People",
  "recipient-groups": "Recipient groups",
  "team-users": "Users",
  activity: "Activity",
  profile: "My profile"
};

/** A client's team sees their company's logo here on phones and tablets, where the side menu is closed. */
function ClientLogo({ branding }: { branding: ClientBranding }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [branding.logoUrl]);
  return branding.logoUrl && !broken
    // eslint-disable-next-line @next/next/no-img-element -- the client's uploaded logo
    ? <img src={branding.logoUrl} alt={`${branding.name} logo`} title={branding.showSidebarName === false ? undefined : branding.name} onError={() => setBroken(true)} className="h-9 w-auto min-w-9 max-w-[6rem] shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5 lg:hidden" />
    : <span role="img" aria-label={branding.name} title={branding.showSidebarName === false ? undefined : branding.name} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-bold text-white lg:hidden">{shortName(branding.name)}</span>;
}

export function Topbar({ onMenu, branding }: { onMenu: () => void; branding?: ClientBranding | null }) {
  const user = useAppSelector((state) => state.auth.user);
  const tenants = useAppSelector((state) => (state.modules.byKey.tenantOptions?.data as any)?.items ?? []);
  const selectedTenantId = useAppSelector((state) => state.modules.selectedTenantId);
  const dispatch = useAppDispatch();
  const router = useRouter();
  const pathname = usePathname();
  const segment = pathname.split("/").filter(Boolean)[0] ?? "home";
  const moduleTitle = moduleTitles[segment] ?? segment.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());

  // Inner screens (a request, a new recipient) show a back arrow on phones, as an Android app does.
  const inner = pathname.split("/").filter(Boolean).length > 1;
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen && !confirmOpen) return;
    const onDown = (event: MouseEvent) => { if (menuOpen && !menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenuOpen(false); if (!signingOut) setConfirmOpen(false); } };
    document.addEventListener("mousedown", onDown); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [menuOpen, confirmOpen, signingOut]);

  async function handleLogout() {
    setSigningOut(true);
    try { await dispatch(logoutUser()).unwrap(); setConfirmOpen(false); router.replace("/login"); }
    catch { toast.error("We couldn't sign you out. Please try again."); }
    finally { setSigningOut(false); }
  }

  const shownName = displayName(user);
  const roleLabel = user?.platformRole === "SUPER_ADMIN" ? "Super Admin"
    : user?.platformRole === "TOFAA_TEAM" ? "Account Manager"
    : user?.clientRole === "OWNER" ? "Owner"
    : user?.clientRole === "EA" ? "EA to Director"
    : user?.clientRole === "HR" ? "HR"
    : user?.platformRole === "CLIENT" ? "Client"
    : null;
  // Translucent chrome: content scrolls beneath it, separated by a hairline only.
  return <header className="material material-edge sticky top-0 z-20 flex h-[calc(3.5rem+env(safe-area-inset-top,0px))] items-center justify-between gap-2 px-2 pt-[env(safe-area-inset-top)] sm:px-4 md:px-6">
    <div className="flex min-w-0 items-center gap-1 sm:gap-2">
      {inner
        ? <button onClick={() => router.back()} className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-black/5 lg:hidden" aria-label="Go back"><ArrowLeft size={22} /></button>
        : <button onClick={onMenu} className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-black/5 lg:hidden" aria-label="Open menu"><Menu size={22} /></button>}
      {branding && <ClientLogo branding={branding} />}
      <h1 className="truncate text-lg lg:text-base font-semibold tracking-tight text-slate-900">{moduleTitle}</h1>
    </div>
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
      {user?.platformRole !== "CLIENT" && tenants.length > 0 && segment !== "clients" && (() => {
        const activeTenant = selectedTenantId === ALL_CLIENTS ? { name: "All clients" } : tenants.find((t: { id: string; name: string }) => t.id === selectedTenantId);
        return (
          <div className="relative">
            <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 sm:gap-2.5 sm:rounded-lg sm:px-3 shadow-[0_1px_3px_rgba(0,0,0,0.07)] transition-shadow hover:shadow-[0_2px_6px_rgba(0,0,0,0.11)]">
              <Eye size={14} className="shrink-0 text-brand opacity-70" />
              <div className="flex flex-col leading-none">
                <span className="hidden text-[9px] sm:block font-semibold uppercase tracking-[0.1em] text-slate-400">Viewing Tenant</span>
                <span className={`max-w-[7rem] truncate text-[13px] font-semibold leading-tight sm:mt-0.5 sm:max-w-none ${activeTenant ? "text-slate-800" : "text-slate-400"}`}>
                  {activeTenant ? activeTenant.name : "Choose tenant"}
                </span>
              </div>
              <ChevronDown size={13} className="shrink-0 text-slate-400" />
              <select
                aria-label="Tenant you are working on"
                value={selectedTenantId ?? ""}
                onChange={(event) => { window.localStorage.setItem(selectedTenantKey(user?.id), event.target.value); dispatch(setSelectedTenant(event.target.value)); }}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                <option value="" disabled>Choose a tenant</option>
                <option value={ALL_CLIENTS}>All clients</option>
                {tenants.map((tenant: { id: string; name: string }) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
              </select>
            </div>
            {!selectedTenantId && (
              <span className="animate-pulse-ring absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-white" />
            )}
          </div>
        );
      })()}
      <div ref={menuRef} className="relative pl-1">
        <button type="button" onClick={() => setMenuOpen((open) => !open)} aria-haspopup="menu" aria-expanded={menuOpen} aria-label="Open account menu" className="press flex items-center gap-2.5 rounded-full outline-none focus-visible:ring-4 focus-visible:ring-brand/20">
          <Avatar name={shownName} src={user?.avatarUrl} />
          <div className="hidden flex-col text-left leading-none md:flex">
            <span className="text-[13px] font-medium text-ink capitalize">{shownName}</span>
            {roleLabel && <span className="mt-0.5 text-[11px] text-slate-400">{roleLabel}</span>}
          </div>
          <ChevronDown size={14} className={`hidden text-slate-400 transition md:block ${menuOpen ? "rotate-180" : ""}`} />
        </button>
        {menuOpen && <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-44 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-lg">
          <Link href="/profile" role="menuitem" onClick={() => setMenuOpen(false)} className="flex items-center gap-2.5 px-3 py-2 text-sm text-ink hover:bg-slate-50"><User size={16} className="text-slate-500" />Profile</Link>
          <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setConfirmOpen(true); }} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50"><LogOut size={16} />Logout</button>
        </div>}
      </div>
    </div>
    {confirmOpen && createPortal(<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 backdrop-blur-[2px]" onMouseDown={(event) => { if (event.target === event.currentTarget && !signingOut) setConfirmOpen(false); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="logout-title" aria-describedby="logout-desc" className="w-full max-w-sm animate-rise-in rounded-3xl bg-white px-6 pb-6 pt-7 text-center shadow-xl">
        <span aria-hidden className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600"><LogOut size={26} /></span>
        <h2 id="logout-title" className="mt-4 text-lg font-semibold text-ink">Logout</h2>
        <p id="logout-desc" className="mt-1.5 text-sm text-muted">Are you sure you want to logout?</p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button type="button" autoFocus disabled={signingOut} onClick={() => setConfirmOpen(false)} className="press min-h-10 rounded-xl border border-line bg-white px-5 text-sm font-medium text-ink hover:bg-slate-50 disabled:opacity-60">No</button>
          <button type="button" disabled={signingOut} onClick={handleLogout} className="press min-h-10 rounded-xl bg-rose-600 px-5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">{signingOut ? <span className="inline-flex items-center justify-center gap-2"><ButtonSpinner />Logging out…</span> : "Yes, Logout"}</button>
        </div>
      </div>
    </div>, document.body)}
  </header>;
}
