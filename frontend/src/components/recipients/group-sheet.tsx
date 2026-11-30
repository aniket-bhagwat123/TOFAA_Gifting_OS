"use client";

import { NoPeople } from "@/components/recipients/no-people";
import { useEffect, useId, useState } from "react";
import { Users, X } from "lucide-react";
import { toast } from "sonner";
import { Sheet } from "@/components/ui/sheet";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { Button } from "@/components/ui/button";
import { RequiredMark } from "@/components/ui/required-mark";
import { RecipientMultiSelect } from "@/components/modules/recipient-multi-select";
import { mutateModule } from "@/features/modules/module.service";
import { getApiErrorMessage } from "@/services/api-client";

export interface RecipientGroup { id: string; name: string; recipientIds: string[]; updatedAt?: string; crmGroupId?: string | null }

/** Create (group = "new") or edit/delete a recipient group — centered modal dialog. */
export function GroupSheet({ group, endpoint, recipients, presetIds, loadingRecipients = false, onClose, onSaved }: {
  group: RecipientGroup | "new" | null; endpoint: string; recipients: Record<string, unknown>[];
  presetIds?: string[]; loadingRecipients?: boolean; onClose: () => void; onSaved: () => void;
}) {
  const editing = group && group !== "new" ? group : null;
  const titleId = useId();
  const [name, setName] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<{ name?: string; ids?: string }>({});
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [addingPerson, setAddingPerson] = useState(false);
  const [added, setAdded] = useState<Record<string, unknown>[]>([]); // people added from inside this form
  useEffect(() => setAdded([]), [endpoint]);
  const people = added.length ? [...recipients.filter((row) => !added.some((a) => a.id === row.id)), ...added] : recipients;

  useEffect(() => {
    setName(editing?.name ?? "");
    setIds(editing?.recipientIds ?? presetIds ?? []);
    setErrors({});
    setConfirmDelete(false);
  }, [group]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Please give the group a name.";
    if (!ids.length) next.ids = "Choose at least one recipient.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await mutateModule(editing ? "put" : "post", editing ? `${endpoint}/${editing.id}` : endpoint, { name: name.trim(), recipientIds: ids });
      toast.success(editing ? "Group updated." : "Group created.");
      onSaved();
    } catch (error) { toast.error(getApiErrorMessage(error)); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    if (!editing) return;
    setBusy(true);
    try { await mutateModule("delete", `${endpoint}/${editing.id}`); toast.success("Group deleted."); onSaved(); }
    catch (error) { toast.error(getApiErrorMessage(error)); }
    finally { setBusy(false); }
  };

  return (
    <Sheet open={!!group} onClose={addingPerson ? () => undefined : onClose} labelledBy={titleId} locked={busy} className="max-w-lg">
      {(
        <form noValidate onSubmit={(e) => void save(e)}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Users size={22} /></span>
              <div>
                <h2 id={titleId} className="text-[17px] font-semibold text-ink">{editing ? "Edit Group" : "New Group"}</h2>
                <p className="text-sm text-muted">{editing ? "Change the name or recipients." : "Put people together to plan gifts as a group."}</p>
              </div>
            </div>
            <button type="button" aria-label="Close" disabled={busy} onClick={onClose} className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-black/5 disabled:opacity-50"><X size={18} /></button>
          </div>

          <div className="mt-6 space-y-5">
            <div className="space-y-1.5">
              <label htmlFor="group-name" className="block text-sm font-semibold text-ink">Group name<RequiredMark /></label>
              <input
                id="group-name" value={name} autoFocus
                onChange={(e) => { setName(e.target.value); setErrors((c) => ({ ...c, name: undefined })); }}
                placeholder="Enter group name"
                className={`min-h-[2.65rem] w-full rounded-xl border bg-white px-4 text-sm text-ink outline-none focus:border-brand focus:ring-4 focus:ring-brand/15 ${errors.name ? "border-rose-400" : "border-line"}`}
              />
              {errors.name && <p role="alert" className="text-sm text-rose-600">{errors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <span id="group-people-label" className="block text-sm font-semibold text-ink">Recipients<RequiredMark /></span>
              <RecipientMultiSelect
                options={people} selectedIds={ids} loading={loadingRecipients}
                loadError={null} error={errors.ids} labelId="group-people-label"
                onChange={(id, selected) => { setIds((c) => selected ? [...c, id] : c.filter((v) => v !== id)); setErrors((c) => ({ ...c, ids: undefined })); }}
              />
              {group && <NoPeople tenantId={endpoint.split("/")[2]} empty={!loadingRecipients && !people.length} onOpenChange={setAddingPerson}
                onAdded={(rows) => { setAdded(rows); setIds((c) => [...new Set([...c, ...rows.filter((row) => !people.some((p) => p.id === row.id)).map((row) => String(row.id))])]); }} />}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between gap-3">
            {editing
              ? <Button type="button" variant="ghost" className="text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete group</Button>
              : <span />}
            <div className="flex gap-3">
              <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Create group"}</Button>
            </div>
          </div>
        </form>
      )}
      <DeleteDialog open={confirmDelete} busy={busy} message={<>Are you sure you want to delete &ldquo;{editing?.name}&rdquo;? The recipients stay; only the group is removed.</>} onConfirm={() => void remove()} onClose={() => setConfirmDelete(false)} />
    </Sheet>
  );
}
