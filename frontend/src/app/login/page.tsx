"use client";

import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAppDispatch } from "@/store/hooks";
import { loginUser } from "@/features/auth/auth.slice";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { AuthShell } from "@/components/auth/auth-shell";
import { ButtonSpinner } from "@/components/ui/spinner";
import { getApiErrorMessage } from "@/services/api-client";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import Link from "next/link";
import { Suspense, useState, type InputHTMLAttributes, type ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { cn } from "@/lib/utils";

const schema = z.object({
  email: z.string().trim().min(1, "Please enter your email").email("That doesn't look like an email address"),
  password: z.string().min(1, "Please enter your password")
});
type Values = z.infer<typeof schema>;

function LoginForm() {
  const dispatch = useAppDispatch();
  const router = useRouter();
  const params = useSearchParams();
  const [show, setShow] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } });

  const onSubmit = async (values: Values) => {
    try {
      await dispatch(loginUser(values)).unwrap();
      toast.success("Welcome back");
      const next = params.get("next");
      router.replace(next?.startsWith("/") ? next : "/home");
    } catch (error) { toast.error(typeof error === "string" ? error : getApiErrorMessage(error)); }
  };

  return <form noValidate onSubmit={handleSubmit(onSubmit)} className="space-y-4">
    <IconField icon={<Mail className="h-5 w-5" />} label="Email address" type="email" inputMode="email" autoComplete="username" autoFocus registration={register("email")} error={errors.email?.message} />
    <IconField icon={<Lock className="h-5 w-5" />} label="Password" type={show ? "text" : "password"} autoComplete="current-password" registration={register("password")} error={errors.password?.message}
      trailing={<button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} className="press flex h-9 w-9 items-center justify-center rounded-lg text-ink hover:bg-slate-100">{show ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}</button>} />
    <div className="flex justify-end pt-0.5">
      <Link href="/forgot-password" className="text-sm font-medium text-brand hover:underline">Forgot password?</Link>
    </div>
    <button type="submit" disabled={isSubmitting} className="press mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand text-base font-semibold text-white shadow-[0_10px_24px_-10px_rgba(11,107,87,0.8)] hover:bg-brand-dark disabled:opacity-70 sm:h-14">
      {isSubmitting ? <><ButtonSpinner />Signing in…</> : "Sign in"}
    </button>
  </form>;
}

type IconFieldProps = InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode; label: string; registration: UseFormRegisterReturn; error?: string; trailing?: ReactNode };

/** A field with a leading icon and the label as its placeholder (the label is still there for screen readers). */
function IconField({ icon, label, registration, error, trailing, ...rest }: IconFieldProps) {
  const id = registration.name;
  return <div className="space-y-1">
    <label htmlFor={id} className="sr-only">{label}</label>
    <div className={cn("flex h-12 items-center gap-3 rounded-2xl border bg-white pl-4 pr-2 transition-shadow focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/15 sm:h-14", error ? "border-red-400 ring-4 ring-red-100" : "border-slate-300/80")}>
      <span aria-hidden className="shrink-0 text-ink">{icon}</span>
      <input id={id} placeholder={label === "Password" ? "Enter password" : "Enter email"} aria-invalid={!!error || undefined} aria-describedby={error ? `${id}-error` : undefined} className="h-full min-w-0 flex-1 bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400 focus-visible:outline-none sm:text-sm" {...registration} {...rest} />
      {trailing}
    </div>
    {error && <p id={`${id}-error`} role="alert" className="px-1 text-xs font-medium text-red-600">{error}</p>}
  </div>;
}

export default function LoginPage() {
  return <AuthShell title="Welcome back" subtitle="Sign in with your email and password.">
    <Suspense fallback={<div className="text-sm text-muted">Loading…</div>}><LoginForm /></Suspense>
    <div className="mx-auto mt-7 flex max-w-sm items-center gap-4">
      <span className="h-px flex-1 bg-slate-200" />
      <p className="text-sm text-ink">Need an account? Ask your TOFAA contact.</p>
      <span className="h-px flex-1 bg-slate-200" />
    </div>
  </AuthShell>;
}
