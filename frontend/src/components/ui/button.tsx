import * as React from "react";
import { cn } from "@/lib/utils";
import { ButtonSpinner } from "@/components/ui/spinner";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
};
export function Button({ className, variant = "primary", size = "md", type = "button", children, ...props }: Props) {
  const variants = {
    primary: "bg-brand text-white shadow-sm hover:bg-brand-dark",
    secondary: "border border-slate-300/80 bg-white text-slate-700 hover:bg-slate-50",
    ghost: "text-slate-600 hover:bg-slate-100",
    danger: "bg-red-600 text-white shadow-sm hover:bg-red-700"
  };
  const sizes = { sm: "min-h-9 sm:min-h-8 px-3 py-1 text-xs", md: "min-h-[2.5rem] px-4 py-2 text-sm", lg: "min-h-11 px-5 py-2.5 text-sm" };
  // A button working on something says so with a label ending in "…" ("Saving…"): it gets a spinner in place of its icon.
  const busy = React.Children.toArray(children).some((child) => typeof child === "string" && child.trim().endsWith("…"));
  return <button type={type} aria-busy={busy || undefined} className={cn("press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium disabled:cursor-not-allowed disabled:opacity-60 [&_svg]:shrink-0", sizes[size], variants[variant], busy && "[&>svg]:hidden", className)} {...props}>{busy && <ButtonSpinner />}{children}</button>;
}
