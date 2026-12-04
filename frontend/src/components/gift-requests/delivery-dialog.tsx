"use client";

import { useState } from "react";
import { toast } from "sonner";
import { mutateModule } from "@/features/modules/module.service";
import { getApiErrorMessage } from "@/services/api-client";
import { Button } from "@/components/ui/button";
import { DatePickerField } from "@/components/ui/date-picker-field";
import { Sheet } from "@/components/ui/sheet";
import { type GiftRequest, inputClass } from "./shared";

/** Change where and when a submitted request is delivered. Mounted only while open, so it starts from the request. */
export function DeliveryDialog({ path, request, onClose, onSaved }: { path: string; request: GiftRequest; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(request.deliveryDate ?? "");
  const [address, setAddress] = useState(request.deliveryAddress ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const nextDate = date && date !== (request.deliveryDate ?? "") ? date : undefined;
    const nextAddress = address.trim() && address.trim() !== (request.deliveryAddress ?? "") ? address.trim() : undefined;
    if (request.deliveryAddress && !address.trim()) { setError("The delivery address cannot be empty."); return; }
    if (!nextDate && !nextAddress) { setError("Nothing was changed."); return; }
    setBusy(true);
    try {
      await mutateModule("patch", `${path}/delivery`, { deliveryDate: nextDate, deliveryAddress: nextAddress, reason: reason.trim() || undefined });
      toast.success("Delivery details updated.");
      onSaved();
      onClose();
    } catch (err) { setError(getApiErrorMessage(err)); }
    finally { setBusy(false); }
  };

  return <Sheet open locked={busy} labelledBy="gr-delivery-title" className="max-w-md" onClose={onClose}>
    <form noValidate onSubmit={save} className="space-y-5">
      <h2 id="gr-delivery-title" className="text-2xl font-semibold text-ink">Edit delivery details</h2>
      <DatePickerField id="gr-edit-delivery-date" label="Required delivery date" value={date} onChange={(value) => { setDate(value); setError(null); }} minDate={today} placeholder="Select date" />
      <label className="block space-y-1.5 text-sm font-medium text-ink">Delivery address
        <textarea value={address} onChange={(event) => { setAddress(event.target.value); setError(null); }} rows={3} maxLength={600} className={inputClass} />
      </label>
      <label className="block space-y-1.5 text-sm font-medium text-ink">Reason <span className="font-normal text-muted">(optional)</span>
        <textarea value={reason} onChange={(event) => { setReason(event.target.value); setError(null); }} rows={2} maxLength={500} className={inputClass} />
      </label>
      {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
      <div className="flex flex-col-reverse gap-3 border-t border-line/70 pt-5 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Close</Button>
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>
  </Sheet>;
}
