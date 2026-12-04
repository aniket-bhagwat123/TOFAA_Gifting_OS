"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/password-field";
import { Spinner } from "@/components/ui/spinner";
import { useAppDispatch } from "@/store/hooks";
import { loadCurrentUser } from "@/features/auth/auth.slice";
import { authService } from "@/features/auth/auth.service";
import { getApiErrorMessage } from "@/services/api-client";
import { forgetBrand } from "@/lib/brand-cache";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/password";

/** Recovery links from email arrive as #access_token=…&refresh_token=…; keep that session so the update call is authenticated. */
function adoptSessionFromLink() {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const access = hash.get("access_token");
  const refresh = hash.get("refresh_token");
  if (access && refresh) {
    forgetBrand(); // the link may belong to another account than the last one here
    window.localStorage.setItem("tofaa-session", JSON.stringify({ access_token: access, refresh_token: refresh }));
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }
}

function ResetPasswordForm() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const firstTime = useSearchParams().get("flow") === "invite";
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adoptSessionFromLink();
    let signedIn = false;
    try { signedIn = !!JSON.parse(window.localStorage.getItem("tofaa-session") || "null")?.access_token; } catch { /* treated as signed out */ }
    if (!signedIn) { router.replace("/login?next=/reset-password"); return; }
    setReady(true);
  }, [router]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    if (password.length < PASSWORD_MIN) next.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (password.length > PASSWORD_MAX) next.password = `Use ${PASSWORD_MAX} characters or fewer.`;
    if (confirm !== password) next.confirm = "The two passwords don't match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSaving(true);
    try {
      await authService.resetPassword(password);
      await dispatch(loadCurrentUser()); // clears the "temporary password" flag in the store
      toast.success("Your password has been updated.");
      router.replace("/home");
    } catch (error) { toast.error(getApiErrorMessage(error)); }
    finally { setSaving(false); }
  };

  if (!ready) return <div className="flex justify-center py-10"><Spinner /></div>;
  return <form noValidate onSubmit={submit} className="space-y-5">
    <PasswordField label="New password" required value={password} onChange={(value) => { setPassword(value); setErrors((current) => ({ ...current, password: undefined })); }} error={errors.password} showStrength allowGenerate autoFocus placeholder="Enter new password" />
    <PasswordField label="Confirm new password" required value={confirm} onChange={(value) => { setConfirm(value); setErrors((current) => ({ ...current, confirm: undefined })); }} error={errors.confirm} placeholder="Re-enter new password" />
    <Button type="submit" size="lg" className="w-full py-3" disabled={saving}>{saving ? "Saving…" : firstTime ? "Set password and continue" : "Update password"}</Button>
  </form>;
}

export default function ResetPasswordPage() {
  return <AuthShell title={<Suspense fallback={null}><Title /></Suspense>} subtitle={<Suspense fallback={null}><Subtitle /></Suspense>} footer={<Suspense fallback={null}><Cancel /></Suspense>}>
    <Suspense fallback={<div className="flex justify-center py-10"><Spinner /></div>}><ResetPasswordForm /></Suspense>
  </AuthShell>;
}

function Title() {
  return <>{useSearchParams().get("flow") === "invite" ? "Choose your own password" : "Change your password"}</>;
}

function Subtitle() {
  return <>{useSearchParams().get("flow") === "invite" ? "You signed in with a temporary password. Pick one only you know to continue." : "Choose a new password for your account."}</>;
}

/** Leaving is offered only when changing a password by choice: a temporary password has to be replaced. */
function Cancel() {
  if (useSearchParams().get("flow") === "invite") return null;
  return <Link href="/home" className="inline-flex items-center gap-1 font-medium text-brand hover:underline"><ArrowLeft className="h-4 w-4" /> Cancel</Link>;
}
