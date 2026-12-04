"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Plus, Search, UserPlus } from "lucide-react";
import { DidYouMean } from "@/components/ui/did-you-mean";

export function SearchableSelect({ name, labelId, options, value, loading, loadError, placeholder, error, required = false, onChange, onAdd, addLabel = "Add recipient", addTo = "your recipients" }: {
  name: string;
  labelId: string;
  options: Array<{ id: string; label: string; searchText?: string }>;
  value: string;
  loading: boolean;
  loadError: string | null;
  placeholder: string;
  error?: string;
  required?: boolean;
  onChange: (value: string) => void;
  /** Offered when a search finds nothing (button or Enter): add one with the typed name. A recipient unless worded otherwise. */
  onAdd?: (name: string) => void;
  addLabel?: string;
  addTo?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);
  const AddIcon = addLabel === "Add recipient" ? UserPlus : Plus;
  const selected = options.find((option) => option.id === value);
  const filteredOptions = options.filter((option) => `${option.label} ${option.searchText ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const add = () => { const name = search.trim(); setOpen(false); setSearch(""); onAdd?.(name); };
  return <div ref={rootRef} className="relative">
    <input type="hidden" name={name} value={value} />
    <button type="button" aria-labelledby={labelId} aria-haspopup="listbox" aria-expanded={open} aria-invalid={!!error} disabled={loading || !!loadError} onClick={() => setOpen((current) => !current)} className={`flex min-h-[2.65rem] w-full items-center justify-between gap-3 rounded-xl border bg-white px-3 py-2 text-left text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:bg-slate-50 ${open ? "border-brand ring-4 ring-brand/15" : error ? "border-rose-400" : "border-line"}`}>
      <span className={selected ? "truncate text-ink" : "text-muted"}>{selected?.label ?? (loadError ? "Unable to load options" : loading ? "Loading options…" : placeholder)}</span>
      <ChevronDown size={16} className={`shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-xl border border-line bg-white p-2 shadow-lg">
      <div className="relative mb-2"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input autoFocus type="search" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key !== "Enter" || !onAdd) return; event.preventDefault(); if (!loading && !filteredOptions.length && search.trim()) add(); }} placeholder={`Search ${placeholder.toLowerCase()}...`} className="w-full rounded-lg border border-line py-2 pl-9 pr-3 text-sm outline-none focus:border-brand" /></div>
      {loading ? <p className="p-3 text-sm text-muted">Loading options…</p> : loadError ? <p className="p-3 text-sm text-rose-600">{loadError}</p> : <div role="listbox" aria-labelledby={labelId} className="scroll-clean max-h-56 overflow-y-auto">
        {!required && <button type="button" role="option" aria-selected={!value} onClick={() => { onChange(""); setOpen(false); setSearch(""); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-slate-50">Clear selection</button>}
        {filteredOptions.map((option) => <button key={option.id} type="button" role="option" aria-selected={option.id === value} onClick={() => { onChange(option.id); setOpen(false); setSearch(""); }} className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-slate-50">{option.label}</button>)}
        {!filteredOptions.length && (onAdd && search.trim() ? <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 p-3 text-sm text-muted">
          <span className="min-w-0 break-words">“{search.trim()}” is not in {addTo}.</span>
          <button type="button" onClick={add} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"><AddIcon size={15} aria-hidden />{addLabel}</button>
        </p> : <p className="p-3 text-sm text-muted">No matching options.</p>)}
        {!filteredOptions.length && <DidYouMean inline term={search} onPick={setSearch} names={options.map((o) => o.label)} />}
      </div>}
    </div>}
  </div>;
}
