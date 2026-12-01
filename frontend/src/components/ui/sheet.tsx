"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

// Count how many Sheet instances are open so scroll is only restored when the last one closes.
let _openSheets = 0;

/**
 * Modal sheet: dims the background (modal task), animates in with Apple's sheet curve,
 * and closes on Escape or scrim tap. Always centred on screen.
 */
export function Sheet({ open, onClose, labelledBy, children, className, locked = false, zIndex = "z-[80]" }: {
  open: boolean; onClose: () => void; labelledBy: string; children: ReactNode; className?: string; locked?: boolean; zIndex?: string;
}) {
  useEffect(() => {
    if (!open) return;
    _openSheets++;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !locked) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      _openSheets--;
      if (_openSheets === 0) document.body.style.overflow = "";
    };
  }, [open, onClose, locked]);
  // Rendered on <body> so the dialog centres on the whole screen, never inside the page content area.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!open || !mounted) return null;
  return createPortal(<div className={cn("fixed inset-0 flex items-end justify-center bg-slate-900/40 animate-fade-in sm:items-center sm:p-6", zIndex)} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !locked) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby={labelledBy} className={cn("scroll-clean max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-sheet animate-sheet-in sm:max-h-[90vh] sm:rounded-3xl sm:p-6", className ?? "max-w-[30rem]", "max-sm:max-w-none")}>
      {children}
    </section>
  </div>, document.body);
}
