"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { useAppSelector } from "@/store/hooks";
import { cn } from "@/lib/utils";
import type { PlatformRole } from "@/features/modules/module-config";
import { NAV } from "./sidebar";

/** The four most used screens, with short names; everything else is under "More" (the side menu). */
const TABS: Array<{ href: string; label: string }> = [
  { href: "/home", label: "Home" }, { href: "/occasions", label: "Calendar" },
  { href: "/requests", label: "Requests" }, { href: "/recipients", label: "People" }
];

const itemClass = "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium";
const pill = (active: boolean) => cn("flex h-7 w-14 items-center justify-center rounded-full transition-colors", active && "bg-brand-soft");

/** Android-style bottom navigation for phones and tablets. */
export function BottomNav({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const role = (useAppSelector((state) => state.auth.user?.platformRole) || "CLIENT") as PlatformRole;
  const tabs = TABS.flatMap((tab) => {
    const entry = NAV.find((item) => item.href === tab.href && item.roles.includes(role));
    if (!entry) return [];
    const active = [entry.href, ...(entry.also ?? [])].some((path) => pathname === path || pathname.startsWith(`${path}/`));
    return [{ ...tab, icon: entry.icon, active }];
  });
  const moreActive = !tabs.some((tab) => tab.active);

  return <nav aria-label="Primary" className="bottom-nav fixed inset-x-0 bottom-0 z-30 flex h-[var(--bottom-nav)] border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
    {tabs.map(({ href, label, icon: Icon, active }) => <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(itemClass, active ? "text-brand" : "text-slate-600")}>
      <span className={pill(active)}><Icon size={20} aria-hidden /></span>
      <span className="max-w-full truncate">{label}</span>
    </Link>)}
    <button type="button" onClick={onMore} aria-haspopup="dialog" className={cn(itemClass, moreActive ? "text-brand" : "text-slate-600")}>
      <span className={pill(moreActive)}><MoreHorizontal size={20} aria-hidden /></span>
      <span>More</span>
    </button>
  </nav>;
}
