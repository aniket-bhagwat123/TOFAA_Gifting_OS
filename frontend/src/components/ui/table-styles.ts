/**
 * The one table + control look used by every module (see gift-request UI standards).
 * Colours come from the existing Tailwind tokens (brand / line / ink / muted) — no new palette.
 */
export const table = {
  /** The scroll area: horizontal scroll stays inside the card, never on the page. */
  scroll: "overflow-x-auto",
  root: "m-table w-full border-collapse text-left text-sm",
  head: "border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500",
  headRow: "h-10",
  th: "whitespace-nowrap px-3 text-xs font-semibold",
  row: "h-14 border-b border-slate-100 transition-colors last:border-b-0 hover:bg-slate-50/80",
  /** Denser rows for simple data (ledger, members). */
  rowCompact: "h-14 border-b border-slate-100 transition-colors last:border-b-0 hover:bg-slate-50/80",
  td: "px-3 py-2.5 align-middle",
  primary: "text-sm font-semibold text-ink",
  secondary: "text-xs text-muted",
  number: "whitespace-nowrap text-sm font-semibold tabular-nums text-ink",
  footer: "flex flex-wrap items-center justify-between gap-3 [&_nav]:flex-wrap border-t border-line/70 px-4 py-3 sm:px-5",
} as const;

/** Inputs, selects and search boxes, as in TOFAA CRM. */
export const control = "h-10 rounded-xl border border-line bg-white px-3 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15";
/** Square icon-only buttons (row menus, pagination numbers). */
export const iconButton = "flex h-10 w-10 items-center justify-center rounded-lg sm:h-8 sm:w-8 text-muted transition hover:bg-slate-100 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50";
export const pageButton = "flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-sm font-semibold tabular-nums";
