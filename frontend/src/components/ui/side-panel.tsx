"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** The add / edit / details dialog, styled as in TOFAA CRM: centred on larger screens, a bottom sheet on phones.
 *  Closes on Escape or a tap on the dimmed area. */
export function SidePanel({ open, onClose, labelledBy, children, className, locked = false, zIndex = "z-[70]" }: {
  open: boolean; onClose: () => void; labelledBy: string; children: ReactNode; className?: string; locked?: boolean; zIndex?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !locked) onClose(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [open, onClose, locked]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!open || !mounted) return null;
  return createPortal(<div className={cn("fixed inset-0 flex items-end justify-center bg-slate-900/40 animate-fade-in sm:items-center sm:p-6", zIndex)} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !locked) onClose(); }}>
    <aside role="dialog" aria-modal="true" aria-labelledby={labelledBy} className={cn("scroll-clean max-h-[92vh] w-full max-w-md animate-sheet-in overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-6 shadow-sheet sm:max-h-[88vh] sm:rounded-3xl sm:p-6", className)}>
      {children}
    </aside>
  </div>, document.body);
}
