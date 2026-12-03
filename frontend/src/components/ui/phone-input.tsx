"use client";
import { AE, AU, GB, IN, SG, US } from "country-flag-icons/react/3x2";
import { Check, ChevronDown, Globe } from "lucide-react";
import { useId, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RequiredMark } from "@/components/ui/required-mark";
import { joinPhone, PHONE_COUNTRIES, type PhoneCountry, splitPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

const FLAGS = { IN, US, GB, AE, SG, AU };

function Flag({ country }: { country: PhoneCountry | null }) {
  if (!country) return <Globe size={16} className="text-slate-400" aria-hidden />;
  const Svg = FLAGS[country.iso];
  return <Svg aria-hidden="true" className="h-3.5 w-5 shrink-0 rounded-sm ring-1 ring-black/10" />;
}

type Props = { id?: string; value: string; onChange: (value: string) => void; invalid?: boolean };

/** Country (flag and code) and the number, in one box. The value is "+919876543210". */
export function PhoneInput({ id, value, onChange, invalid }: Props) {
  const [open, setOpen] = useState(false);
  const parsed = splitPhone(value);
  const [picked, setPicked] = useState<PhoneCountry>(PHONE_COUNTRIES[0]); // remembered while the box is empty
  const country = value ? parsed.country : picked;
  const number = value ? parsed.number : "";

  const choose = (next: PhoneCountry) => {
    setPicked(next);
    setOpen(false);
    onChange(joinPhone(next, number.replace(/^\+/, "")));
  };

  return <div className={cn("flex min-h-[2.65rem] overflow-hidden rounded-xl border bg-white transition focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15", invalid ? "border-rose-400" : "border-line")}>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-haspopup="listbox" aria-label={`Country code: ${country ? `${country.name} ${country.code}` : "other"}`} className="flex shrink-0 items-center gap-1.5 border-r border-line px-2.5 text-sm text-ink outline-none hover:bg-slate-50 focus-visible:bg-slate-100">
          <Flag country={country} />
          <span>{country?.code ?? "Other"}</span>
          <ChevronDown size={14} className={cn("text-slate-400 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <div role="listbox" aria-label="Country code" className="max-h-64 overflow-y-auto">
          {PHONE_COUNTRIES.map((c) => <button key={c.iso} type="button" role="option" aria-selected={c === country} onClick={() => choose(c)}
            className={cn("flex min-h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink hover:bg-slate-50", c === country && "bg-brand-soft font-medium text-brand")}>
            <Flag country={c} />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <span className="text-muted">{c.code}</span>
            {c === country && <Check size={15} className="shrink-0 text-brand" aria-hidden />}
          </button>)}
        </div>
      </PopoverContent>
    </Popover>
    <input id={id} type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="Enter mobile number" value={number} aria-invalid={invalid || undefined}
      onChange={(event) => onChange(joinPhone(country, event.target.value))}
      className="min-w-0 flex-1 bg-transparent px-3 text-sm text-ink outline-none placeholder:text-slate-400" style={{ border: 0, boxShadow: "none", borderRadius: 0 }} />
  </div>;
}

/** PhoneInput with its label and error, for forms. */
export function PhoneField({ label, required, error, hint, ...rest }: Omit<Props, "id" | "invalid"> & { label: string; required?: boolean; error?: string; hint?: string }) {
  const id = useId();
  return <div className="space-y-1">
    <label htmlFor={id} className="block text-sm font-medium text-slate-700">{label}{required && <RequiredMark />}</label>
    <PhoneInput id={id} invalid={!!error} {...rest} />
    {error ? <p role="alert" className="text-xs text-rose-600">{error}</p> : hint ? <p className="text-xs text-muted">{hint}</p> : null}
  </div>;
}
