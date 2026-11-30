"use client";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api } from "@/services/api-client";
import { endpoints } from "@/services/endpoints";
import { toast } from "sonner";
import { InputField } from "@/components/ui/input-field";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AuthShell } from "@/components/auth/auth-shell";

const schema = z.object({ email: z.string().trim().min(1, "Please enter your email").email("That doesn't look like an email address") });
export default function ForgotPasswordPage() {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{email:string}>({ resolver: zodResolver(schema) });
  const submit = async (values: {email:string}) => {
    try { const { data } = await api.post(endpoints.auth.forgotPassword, values); toast.success(data.message || "If that email has an account, we've sent help on its way."); }
    catch { toast.error("We couldn't send that just now. Please try again."); }
  };
  return <AuthShell title="Forgot your password?" subtitle="Enter your email and we’ll send you a link to set a new one."
    footer={<Link href="/login" className="inline-flex items-center gap-1 font-medium text-brand hover:underline"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>}>
    <form noValidate onSubmit={handleSubmit(submit)} className="space-y-4">
      <InputField label="Email" required type="email" inputMode="email" autoComplete="username" autoFocus placeholder="Enter email" registration={register("email")} error={errors.email?.message} />
      <Button className="w-full py-3" size="lg" type="submit" disabled={isSubmitting}>{isSubmitting ? "Sending…" : "Send reset link"}</Button>
    </form>
  </AuthShell>;
}
