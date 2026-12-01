"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ConnectionPanel } from "@/components/layout/connection-panel";
import { PageHeader } from "@/components/ui/page-header";
import { useAppSelector } from "@/store/hooks";

export default function IntegrationsPage() {
  const role = useAppSelector((state) => state.auth.user?.platformRole);
  const router = useRouter();
  useEffect(() => { if (role && role !== "SUPER_ADMIN") router.replace("/home"); }, [role, router]);
  if (role !== "SUPER_ADMIN") return null;
  return <div className="mx-auto max-w-3xl space-y-4"><PageHeader description="Connect Gifting OS with TOFAA CRM." /><ConnectionPanel /></div>;
}
