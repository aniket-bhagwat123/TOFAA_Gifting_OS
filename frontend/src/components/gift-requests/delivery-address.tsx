"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { InputField } from "@/components/ui/input-field";
import { PinAssist } from "@/components/ui/pin-assist";
import { type Errors, validateAddress } from "@/components/recipients/wizard/wizard-types";
import { mutateModule } from "@/features/modules/module.service";
import { getApiErrorMessage } from "@/services/api-client";
import { cn } from "@/lib/utils";

export type AddressType = "PERMANENT" | "CURRENT" | "OFFICE";
export type NewAddress = { label: AddressType; line1: string; line2: string; city: string; state: string; postalCode: string };
export type AddressOption = { text: string; label: string };

const BLANK: NewAddress = { label: "PERMANENT", line1: "", line2: "", city: "", state: "", postalCode: "" };
/** The same types a recipient's profile uses, so a saved address reads the same everywhere. */
const TYPES: Array<{ value: AddressType; label: string }> = [{ value: "PERMANENT", label: "Permanent" }, { value: "CURRENT", label: "Current" }, { value: "OFFICE", label: "Office" }];
const TYPE_NAMES: Record<string, string> = { PERMANENT: "Permanent", RESIDENTIAL: "Permanent", CURRENT: "Current", OTHER: "Current", OFFICE: "Office" };
export const addressTypeName = (label: unknown) => TYPE_NAMES[String(label)] ?? "Saved";

export function formatAddress(address?: Record<string, unknown> | null): string {
  if (!address) return "";
  const city = [address.city, address.postalCode].filter(Boolean).join(" – ");
  return [address.addressLine1, address.addressLine2, city, address.state].filter(Boolean).join(", ");
}

export const hasUnsavedAddress = (draft: NewAddress | null) => !!draft && [draft.line1, draft.line2, draft.city, draft.postalCode].some((value) => value.trim());

/** Pick one of the recipient's saved addresses, or add another. The typed address is held by the wizard so changing step keeps it. */
export function DeliveryAddress({ url, options, selected, draft, onDraft, onSelect, onSaved }: {
  /** The recipient's address list in the API. Empty until a recipient is chosen. */
  url: string;
  options: AddressOption[]; selected: string;
  draft: NewAddress | null; onDraft: (draft: NewAddress | null) => void;
  onSelect: (text: string) => void;
  onSaved: (option: AddressOption) => void;
}) {
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const adding = !!draft || !options.length;
  const value = draft ?? BLANK;
  const set = (patch: Partial<NewAddress>) => { onDraft({ ...value, ...patch }); setErrors({}); };

  async function save() {
    if (saving) return;
    const found = validateAddress({ ...value, key: "", isDefault: false });
    if (Object.keys(found).length) return setErrors(found);
    const body = { label: value.label, addressLine1: value.line1.trim(), addressLine2: value.line2.trim() || null, city: value.city.trim(), state: value.state || null, postalCode: value.postalCode.trim() };
    setSaving(true);
    try {
      if (!url) throw new Error("Choose a recipient first.");
      await mutateModule("post", url, body);
      toast.success("Address saved to the recipient.");
    } catch (err) {
      // The address book is kept in TOFAA CRM; if it cannot be reached the gift must still get an address.
      toast.warning(`Used for this request only. It was not saved to the recipient: ${getApiErrorMessage(err)}`);
    }
    setSaving(false);
    onSaved({ text: formatAddress(body), label: addressTypeName(value.label) });
  }

  return <div className="space-y-3">
    {options.length > 0 && <div role="radiogroup" aria-label="Saved addresses" className="space-y-2">
      {options.map((option) => {
        const on = !draft && option.text === selected;
        return <label key={option.text} className={cn("flex cursor-pointer items-start gap-3 rounded-xl border bg-white px-4 py-3", on ? "border-brand ring-2 ring-brand/20" : "border-line hover:bg-slate-50")}>
          <input type="radio" name="gr-address" checked={on} onChange={() => { onDraft(null); setErrors({}); onSelect(option.text); }} className="mt-1 h-4 w-4 shrink-0 accent-brand" />
          <span className="min-w-0"><span className="block text-xs font-semibold text-muted">{option.label}</span><span className="block break-words text-sm text-ink">{option.text}</span></span>
        </label>;
      })}
    </div>}
    {!adding && <button type="button" onClick={() => onDraft(BLANK)} className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-brand hover:underline"><Plus size={15} /> Add another address</button>}
    {adding && <div className="space-y-4 rounded-xl border border-line bg-white p-4" onKeyDown={(event) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") { event.preventDefault(); void save(); } }}>
      {!options.length && <p className="text-sm text-muted">This recipient has no saved address. Add where the gift should go.</p>}
      <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <legend className="mb-1.5 text-sm font-medium text-ink">Address type</legend>
        {TYPES.map((type) => <label key={type.value} className="flex min-h-8 cursor-pointer items-center gap-2 text-sm text-ink"><input type="radio" name="gr-address-type" checked={value.label === type.value} onChange={() => set({ label: type.value })} className="h-4 w-4 accent-brand" />{type.label}</label>)}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><InputField label="Address" maxLength={300} autoComplete="off" placeholder="Flat, building, street" value={value.line1} onChange={(event) => set({ line1: event.target.value })} error={errors.line1} /></div>
        <div className="sm:col-span-2"><InputField label="Address line 2" maxLength={150} autoComplete="off" placeholder="Area, landmark (optional)" value={value.line2} onChange={(event) => set({ line2: event.target.value })} /></div>
        <InputField label="City" maxLength={100} placeholder="Enter city" value={value.city} onChange={(event) => set({ city: event.target.value })} error={errors.city} />
        <PinAssist pin={value.postalCode} city={value.city} onFill={(found) => set({ postalCode: found.pin, state: found.state, ...(found.city && { city: found.city }) })}>
          <InputField label="PIN code" inputMode="numeric" maxLength={6} placeholder="Enter PIN code" value={value.postalCode} onChange={(event) => set({ postalCode: event.target.value, state: "" })} error={errors.postalCode} />
        </PinAssist>
      </div>
      <div className="flex justify-end gap-2">
        {options.length > 0 && <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={() => { onDraft(null); setErrors({}); }}>Cancel</Button>}
        <Button type="button" size="sm" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save address"}</Button>
      </div>
    </div>}
  </div>;
}
