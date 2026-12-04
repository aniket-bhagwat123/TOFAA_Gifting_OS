import { Cake, Gem, Gift } from "lucide-react";
import { inr } from "@/components/gift-requests/shared";

export type NextOccasion = { kind: "BIRTHDAY" | "ANNIVERSARY"; label: string; date: string; daysAway: number };
export type DirectoryRow = Record<string, unknown> & {
  id?: string; name?: string; mobileNumber?: string; designation?: string | null; relationship?: string | null; status?: string;
  avatarUrl?: string | null; city?: string | null; email?: string | null; completeness?: { percent: number; needsAttention: boolean } | null; isPrimary?: boolean; groups?: Array<{ id: string; name: string }>; address?: { addressLine1?: string; city?: string; postalCode?: string }; nextOccasion?: NextOccasion | null;
  dateOfBirth?: string | null; anniversaryDate?: string | null; events?: Array<{ name: string; date: string }>;
  budget?: number | string | null; birthdayBudget?: number | string | null; anniversaryBudget?: number | string | null;
};

/** A person's dated occasions: birthday, anniversary and their events (own or joined). One listed without a date is left
 *  out of the table, as it is hard to read there. */
export function occasionsOf(row: DirectoryRow): Array<{ name: string; date: string }> {
  const all = [
    ...(row.dateOfBirth ? [{ name: "Birthday", date: row.dateOfBirth }] : []),
    ...(row.anniversaryDate ? [{ name: "Anniversary", date: row.anniversaryDate }] : []),
    ...(row.events ?? []),
  ];
  // The same occasion on the same day of the year (a birthday also saved as an event, say) is listed once.
  return Array.from(new Map(all.map((o) => [`${o.name.trim().toLowerCase()}|${o.date.slice(5, 10)}`, o])).values());
}
/** The figure on a person's card: the budget for their next birthday or anniversary, else their usual one. */
export function cardBudget(row: DirectoryRow) {
  const kind = row.nextOccasion?.kind;
  const own = kind === "BIRTHDAY" ? row.birthdayBudget : kind === "ANNIVERSARY" ? row.anniversaryBudget : null;
  const amount = own ?? row.budget;
  return Number(amount) > 0 ? inr(amount) : undefined;
}

/** The lower half of a person's card, laid out like a gift request's: occasion and date, then how to reach them. */
export function PersonCardLines({ row, note }: { row: DirectoryRow; note?: string }) {
  const all = occasionsOf(row);
  const next = row.nextOccasion;
  const name = next?.label ?? all[0]?.name;
  return <>
    <p className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-1.5 text-ink"><Gift size={15} aria-hidden className="shrink-0 text-brand" /><span className="truncate">{name ?? "No occasion saved"}</span>{all.length > 1 && <span className="shrink-0 text-xs text-muted">+{all.length - 1} more</span>}</span>
      {name && <span className="shrink-0 text-xs tabular-nums text-muted">{next ? longDate(next.date) : shortMonthDay(all[0].date)}</span>}
    </p>
    <p className="break-words text-xs text-muted">{[prettyMobile(row.mobileNumber), row.city || row.address?.city, note].filter((part) => part && part !== "—").join(" · ") || "—"}</p>
  </>;
}

export type Summary = { total: number; active: number; archived: number; cities: string[]; relationships: string[] };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-24" → "24 Nov 2026" without any timezone shifting. */
export function longDate(value: unknown) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return match ? `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}` : "—";
}
export const shortMonthDay = (value: unknown) => {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  return match ? `${Number(match[2])} ${MONTHS[Number(match[1]) - 1]}` : "";
};
export const prettyMobile = (value: unknown) => { const text = String(value ?? ""); const m = /^\+91(\d{5})(\d{5})$/.exec(text); return m ? `+91 ${m[1]} ${m[2]}` : text || "—"; };
export const updatedLabel = (value?: string) => { const d = value ? new Date(value) : null; return d && !Number.isNaN(d.getTime()) ? `Updated ${d.getDate()} ${MONTHS[d.getMonth()]}` : ""; };

/** Existing status-style colours, one per relationship. */
export const RELATIONSHIPS: Array<{ value: string; label: string; pill: string }> = [
  { value: "CLIENT", label: "Client", pill: "bg-emerald-50 text-emerald-700" },
  { value: "EMPLOYEE", label: "Employee", pill: "bg-blue-50 text-blue-700" },
  { value: "PARTNER", label: "Partner", pill: "bg-violet-50 text-violet-700" },
  { value: "ADVISOR", label: "Advisor", pill: "bg-amber-50 text-amber-800" },
  { value: "VENDOR", label: "Vendor", pill: "bg-sky-50 text-sky-700" },
  { value: "FAMILY", label: "Family", pill: "bg-rose-50 text-rose-700" },
  { value: "SPOUSE", label: "Spouse", pill: "bg-rose-50 text-rose-700" },
  { value: "CHILD", label: "Child", pill: "bg-rose-50 text-rose-700" },
  { value: "PARENT", label: "Parent", pill: "bg-rose-50 text-rose-700" },
  { value: "SIBLING", label: "Sibling", pill: "bg-rose-50 text-rose-700" },
  { value: "FRIEND", label: "Friend", pill: "bg-teal-50 text-teal-700" },
  { value: "OTHER", label: "Other", pill: "bg-slate-100 text-slate-700" },
];
export const relationshipMeta = (value?: string | null) => RELATIONSHIPS.find((item) => item.value === value);

export const UPCOMING_OPTIONS = [
  { value: "", label: "Any time" }, { value: "7", label: "Next 7 days" }, { value: "30", label: "Next 30 days" }, { value: "90", label: "Next 90 days" },
];

export function OccasionIcon({ kind }: { kind: NextOccasion["kind"] }) {
  const Icon = kind === "BIRTHDAY" ? Cake : Gem;
  return <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${kind === "BIRTHDAY" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}><Icon size={16} /></span>;
}

/** Quotes a value for CSV, and defuses spreadsheet formulas (=, +, -, @). */
const cell = (value: unknown) => {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export function recipientsToCsv(rows: DirectoryRow[]) {
  const head = ["Name", "Designation", "Relationship", "Mobile", "City", "Birthday", "Anniversary", "Status"];
  const lines = rows.map((r) => [r.name, r.designation, relationshipMeta(r.relationship)?.label, r.mobileNumber, r.address?.city, r.dateOfBirth, r.anniversaryDate, r.status].map(cell).join(","));
  return [head.join(","), ...lines].join("\n");
}
