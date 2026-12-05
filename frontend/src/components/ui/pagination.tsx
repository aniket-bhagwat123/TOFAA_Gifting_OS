import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { pageButton } from "@/components/ui/table-styles";
import { cn } from "@/lib/utils";

/**
 * The one page footer of Gifting OS. From `md`: what is shown, rows per page and page numbers.
 * Phones: a single iPhone-style pill, ‹ Page 2 of 9 ›; tapping the middle opens the phone's own page picker.
 */
export function Pagination({ page, pages, onPage, total, pageSize, noun, nouns, sizes, onPageSize, busy = false, className }: {
  page: number; pages: number; onPage: (page: number) => void; total: number; pageSize: number; noun: string; nouns?: string;
  /** Give both to offer "Rows per page". */
  sizes?: number[]; onPageSize?: (size: number) => void; busy?: boolean; className?: string;
}) {
  const many = nouns ?? `${noun}s`;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const shown = total ? `${from}–${to} of ${total} ${total === 1 ? noun : many}` : `Showing 0 ${many}`;
  const numbers = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 1);
  const arrow = cn(pageButton, "press border border-line bg-white text-ink hover:bg-slate-50 disabled:opacity-40");
  const round = "press flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brand active:bg-brand-soft disabled:text-slate-300";
  // Phones: the footer is at the bottom of a long list, so a new page starts again from the top.
  const toTop = () => window.scrollTo({ top: 0 });
  const go = (next: number) => { onPage(next); toTop(); };
  const rows = (id: string, phone = false) => sizes && onPageSize && <label className="flex items-center gap-2 text-xs text-muted">Rows per page
    <select aria-label="Rows per page" name={id} value={pageSize} onChange={(event) => { onPageSize(Number(event.target.value)); if (phone) toTop(); }} className="h-9 rounded-md border border-line bg-white px-2 text-xs font-medium text-ink outline-none focus:border-brand max-md:rounded-full max-md:px-3">
      {sizes.map((size) => <option key={size} value={size}>{size}</option>)}
    </select>
  </label>;

  return <div className={className}>
    <div className="flex flex-wrap items-center justify-between gap-3 max-md:hidden">
      <p className="text-xs tabular-nums text-muted" aria-live="polite">{total ? `Showing ${shown}` : shown}</p>
      <div className="flex flex-wrap items-center gap-3">
        {rows("rows-per-page")}
        {pages > 1 && <nav aria-label="Pagination" className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-label="Previous page" disabled={busy || page <= 1} onClick={() => onPage(page - 1)} className={arrow}><ChevronLeft size={16} /></button>
          {numbers.map((n, i) => <span key={n} className="flex items-center gap-1.5">
            {i > 0 && n - numbers[i - 1] > 1 && <span aria-hidden className="px-1 text-muted">…</span>}
            <button type="button" aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined} disabled={busy} onClick={() => onPage(n)} className={cn(pageButton, "press", n === page ? "bg-brand text-white" : "border border-line bg-white text-ink hover:bg-slate-50")}>{n}</button>
          </span>)}
          <button type="button" aria-label="Next page" disabled={busy || page >= pages} onClick={() => onPage(page + 1)} className={arrow}><ChevronRight size={16} /></button>
        </nav>}
      </div>
    </div>

    <div className="flex flex-col items-center gap-2 md:hidden">
      {pages > 1 && <nav aria-label="Pagination" className="flex w-full max-w-xs items-center justify-between rounded-full border border-line bg-white p-1 shadow-sm">
        <button type="button" aria-label="Previous page" disabled={busy || page <= 1} onClick={() => go(page - 1)} className={round}><ChevronLeft size={22} /></button>
        <span className="relative flex min-w-0 flex-1 flex-col items-center leading-tight">
          <span className="flex items-center gap-1 text-sm font-semibold tabular-nums text-ink">Page {page} of {pages}<ChevronDown size={14} aria-hidden className="text-muted" /></span>
          <span className="max-w-full truncate text-[11px] tabular-nums text-muted">{shown}</span>
          <select aria-label="Go to page" value={page} disabled={busy} onChange={(event) => go(Number(event.target.value))} className="absolute inset-0 w-full opacity-0">
            {Array.from({ length: pages }, (_, i) => <option key={i + 1} value={i + 1}>Page {i + 1}</option>)}
          </select>
        </span>
        <button type="button" aria-label="Next page" disabled={busy || page >= pages} onClick={() => go(page + 1)} className={round}><ChevronRight size={22} /></button>
      </nav>}
      {pages <= 1 && <p className="text-xs tabular-nums text-muted">{shown}</p>}
      {rows("rows-per-page-phone", true)}
    </div>
  </div>;
}
