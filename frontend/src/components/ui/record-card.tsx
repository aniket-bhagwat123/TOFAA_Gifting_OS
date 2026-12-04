import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Where a table has rows, phones and tablets (below `lg`) have these cards: one column, two from `md`. */
export function CardList({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return <ul aria-label={label} className={cn("grid gap-3 p-3 md:grid-cols-2 lg:hidden", className)}>{children}</ul>;
}

/**
 * One record as a card: a small top line, who it is about with a figure on the right, then the details.
 * With `href` or `onOpen` the whole card is tappable; `leading`, `menu` and `actions` stay separately tappable.
 */
export function RecordCard({ href, onOpen, openLabel, eyebrow, badge, avatar, title, subtitle, value, leading, menu, children, actions, className }: {
  href?: string; onOpen?: () => void; openLabel?: string;
  eyebrow?: ReactNode; badge?: ReactNode; avatar?: ReactNode; title: ReactNode; subtitle?: ReactNode; value?: ReactNode;
  leading?: ReactNode; menu?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string;
}) {
  const tappable = !!(href || onOpen);
  const cover = "absolute inset-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
  return <li className={cn("relative flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-white p-3.5", tappable && "transition active:bg-brand-soft/30", className)}>
    {href ? <Link href={href} aria-label={openLabel} className={cover} /> : onOpen ? <button type="button" onClick={onOpen} aria-label={openLabel} className={cover} /> : null}
    {(eyebrow || badge || leading || menu) && <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2.5 text-xs tabular-nums text-muted">{leading && <span className="relative z-10 flex">{leading}</span>}<span className="truncate">{eyebrow}</span></span>
      <span className="flex shrink-0 items-center gap-2">{badge}{menu && <span className="relative z-10 flex">{menu}</span>}</span>
    </div>}
    <div className="flex items-center gap-3">
      {avatar}
      {/* A long figure drops under the name when both do not fit on one line. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 flex-1 basis-36">
          <p className="break-words text-base font-semibold leading-snug text-ink">{title}</p>
          {subtitle && <p className="break-words text-xs text-muted">{subtitle}</p>}
        </div>
        {value && <p className="ml-auto text-right text-base font-semibold tabular-nums text-ink">{value}</p>}
      </div>
    </div>
    {children && <div className="flex items-end gap-2 border-t border-line/70 pt-3">
      <div className="min-w-0 flex-1 space-y-1.5 text-sm">{children}</div>
      {tappable && <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />}
    </div>}
    {actions && <div className="relative z-10 flex flex-wrap justify-end gap-2">{actions}</div>}
  </li>;
}

/** "Label   value" inside a card. */
export function CardField({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <p className="flex items-start justify-between gap-3"><span className="shrink-0 text-muted">{label}</span><span className="min-w-0 break-words text-right text-ink">{children}</span></p>;
}

/** The cards' loading and empty states, so a list never looks blank. */
export function CardsMessage({ children }: { children: ReactNode }) {
  return <div className="flex min-h-40 flex-col items-center justify-center p-3 text-center lg:hidden">{children}</div>;
}
