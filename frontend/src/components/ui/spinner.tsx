export function Spinner({ label = "Loading" }: { label?: string }) {
  return <div role="status" aria-label={label} className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" />;
}

/** The small spinner inside a button: it takes the button's own text colour, so it shows on any background. */
export function ButtonSpinner() {
  return <span aria-hidden="true" className="inline-block h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}
