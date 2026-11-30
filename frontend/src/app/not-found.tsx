import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";

/** Any address that does not exist, in the same layout as the sign-in screens. */
export default function NotFound() {
  return <AuthShell title="Page not found" subtitle="The page you were looking for doesn’t exist or has moved."
    footer={<Link href="/login" className="inline-flex items-center gap-1 font-medium text-brand hover:underline"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>}>
    <Link href="/home" className="press flex min-h-12 w-full items-center justify-center rounded-xl bg-brand text-sm font-semibold text-white shadow-sm hover:bg-brand-dark">Go to Home</Link>
  </AuthShell>;
}
