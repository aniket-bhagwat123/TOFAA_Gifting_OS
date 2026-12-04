"use client";

import { useRef, useState } from "react";
import { Loader2, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/services/api-client";

const TYPES = ["image/png", "image/jpeg", "image/webp"];

/** A dashed box to click or drop a picture on. A large picture is compressed when it is sent. */
export function ImageDrop({ src, noun, onPick, onRemove }: {
  src: string | null; noun: "logo" | "photo"; onPick: (file: File) => void | Promise<void>; onRemove?: () => void | Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const run = async (work: () => void | Promise<void>) => {
    setBusy(true);
    try { await work(); } catch (error) { toast.error(getApiErrorMessage(error)); } finally { setBusy(false); }
  };
  const choose = (file?: File) => {
    if (!file || busy) return;
    if (!TYPES.includes(file.type)) { toast.error("Choose a PNG, JPG or WebP image."); return; }
    void run(() => onPick(file));
  };
  return (
    <div className="relative">
      <input ref={input} type="file" accept={TYPES.join(",")} className="sr-only" tabIndex={-1} aria-label={`Choose a ${noun}`}
        onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files?.[0]); }}
        className={`flex min-h-[6rem] w-full items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-4 py-4 text-left transition hover:border-brand/40 hover:bg-brand/5 ${over ? "border-brand bg-brand/5" : "border-line bg-slate-50/60"}`}>
        {busy ? <Loader2 size={30} className="shrink-0 animate-spin text-brand" />
          // eslint-disable-next-line @next/next/no-img-element -- the chosen or saved picture
          : src ? <img src={src} alt={`${noun} preview`} className={`h-14 w-14 shrink-0 rounded-xl border border-line bg-white ${noun === "logo" ? "object-contain" : "object-cover"}`} />
          : <UploadCloud size={34} strokeWidth={1.75} className="shrink-0 text-brand" />}
        <span>
          <span className="block text-sm font-semibold text-ink">{busy ? "Saving…" : `${src ? "Change" : "Upload"} ${noun}`}</span>
          <span className="block text-xs text-muted">PNG, JPG or WebP • Max 2MB</span>
        </span>
      </button>
      {src && onRemove && !busy && (
        <button type="button" onClick={() => void run(onRemove)} aria-label={`Remove ${noun}`} title={`Remove ${noun}`}
          className="press absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
          <Trash2 size={15} />
        </button>
      )}
    </div>
  );
}
