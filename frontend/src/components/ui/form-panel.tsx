"use client";

import { useId, type FormEventHandler, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SidePanel } from "@/components/ui/side-panel";
import { useChosenClientName } from "@/components/layout/client-chooser";
import { cn } from "@/lib/utils";

/** Panel widths: sm for one or two fields, md for a normal form, lg for long forms, xl for two-column forms. */
const WIDTHS = { sm: "max-w-[26rem]", md: "max-w-[30rem]", lg: "max-w-[35rem]", xl: "max-w-[45rem]", "2xl": "max-w-[50rem]" } as const;
export type PanelWidth = keyof typeof WIDTHS;

/**
 * The one format for every add/edit form: a panel that slides in from the right with an icon, title and
 * description at the top, a scrolling body of numbered sections, and a Cancel / Save footer that stays in view.
 */
export function FormPanel({ open, onClose, title, description, icon, width = "md", locked = false, onSubmit, submitLabel, savingLabel = "Saving…", cancelLabel = "Cancel", footer, stepper, zIndex, children }: {
  /** Raised only when the panel opens above a dialog. */
  zIndex?: string;
  open: boolean; onClose: () => void; title: string; description?: string; icon?: ReactNode; width?: PanelWidth; locked?: boolean;
  onSubmit?: FormEventHandler<HTMLFormElement>;
  /** Text of the main button. Leave out when the form supplies its own `footer`. */
  submitLabel?: string; savingLabel?: string; cancelLabel?: string;
  footer?: ReactNode;
  /** Progress shown under the header, for forms that take several steps (see PanelSteps). */
  stepper?: ReactNode; children: ReactNode;
}) {
  const titleId = useId();
  const clientName = useChosenClientName();
  const defaultFooter = submitLabel && <div className="flex gap-3 max-sm:[&>button]:min-h-12">
    <Button type="button" variant="secondary" className="flex-1" disabled={locked} onClick={onClose}>{cancelLabel}</Button>
    <Button type="submit" className="flex-1" disabled={locked}>{locked ? savingLabel : submitLabel}</Button>
  </div>;
  const body = <>
    <header className="flex items-center gap-2 border-b border-slate-100 bg-gradient-to-r from-brand-soft to-white px-3 py-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:gap-3.5 sm:px-5 sm:py-4">
      {icon && <span aria-hidden className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:flex bg-brand-soft text-brand ring-1 ring-brand/20">{icon}</span>}
      <div className="min-w-0 flex-1"><h2 id={titleId} className="text-base font-semibold leading-tight tracking-tight text-slate-900">{title}</h2>{description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        {clientName && <p data-client-in-panel className="mt-1 flex w-fit max-w-full rounded-full bg-brand px-2.5 py-0.5 text-xs font-semibold text-white sm:hidden"><span className="truncate">Client: {clientName}</span></p>}</div>
      <button type="button" aria-label="Close" disabled={locked} onClick={onClose} className="press shrink-0 rounded-full p-2 text-slate-600 max-sm:order-first sm:text-slate-400 hover:bg-white/80 hover:text-slate-700 disabled:opacity-50"><X size={20} /></button>
    </header>
    {stepper && <div className="border-y border-line/70 px-3 py-3 sm:px-6">{stepper}</div>}
    <div className={cn("scroll-clean min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-6 pt-4 sm:px-5 sm:pb-4 sm:pt-5", stepper && "pt-4")}>{children}</div>
    {(footer ?? defaultFooter) && <footer className="border-t border-slate-100 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-5 sm:py-4">{footer ?? defaultFooter}</footer>}
  </>;
  return <SidePanel zIndex={zIndex} open={open} onClose={onClose} labelledBy={titleId} locked={locked} className={cn(WIDTHS[width], "flex flex-col overflow-hidden p-0 sm:p-0 max-sm:h-[100dvh] max-sm:max-h-[100dvh] max-sm:max-w-none max-sm:rounded-none")}>
    {onSubmit ? <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">{body}</form> : <div className="flex min-h-0 flex-1 flex-col">{body}</div>}
  </SidePanel>;
}

/** A numbered group of fields inside a FormPanel ("1. Recipient Details"). The first section has no rule above it. */
/** `highlight` draws the heading as a light grey bar with the number in a circle. */
export function FormSection({ number, title, hint, highlight, className, children }: { number?: number; title?: string; hint?: string; highlight?: boolean; className?: string; children: ReactNode }) {
  return <section className={cn("space-y-3 border-t border-line/70 pt-4 first:border-t-0 first:pt-0", className)}>
    {title && (highlight
      ? <div className="flex items-center gap-2.5 rounded-xl bg-slate-100 px-3 py-2.5">
          {number && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-ink ring-1 ring-slate-300">{number}</span>}
          <div className="min-w-0"><h3 className="text-sm font-bold text-ink">{title}</h3>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>
        </div>
      : <div><h3 className="text-sm font-semibold text-ink">{number ? `${number}. ` : ""}{title}</h3>{hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}</div>)}
    {children}
  </section>;
}

/** Numbered steps for a multi-step FormPanel. Finished steps can be clicked to go back. */
export function PanelSteps({ steps, current, onGo }: { steps: ReadonlyArray<{ label: string; hint: string }>; current: number; onGo: (step: number) => void }) {
  return <nav aria-label="Progress"><ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
    {steps.map((step, index) => {
      const done = index < current, active = index === current;
      return <li key={step.label} className="min-w-0">
        <button type="button" disabled={!done} onClick={() => onGo(index)} aria-current={active ? "step" : undefined} className="flex w-full min-w-0 items-center gap-2.5 text-left disabled:cursor-default">
          <span aria-hidden className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold", active ? "border-brand bg-brand text-white ring-4 ring-brand/15" : done ? "border-brand bg-brand text-white" : "border-line bg-white text-muted")}>{done ? <Check size={16} strokeWidth={3} /> : index + 1}</span>
          <span className="min-w-0"><span className={cn("block truncate text-sm font-semibold", active ? "text-ink" : "text-muted")}>{step.label}</span><span className="hidden truncate text-xs text-muted sm:block">{step.hint}</span></span>
        </button>
      </li>;
    })}
  </ol></nav>;
}
