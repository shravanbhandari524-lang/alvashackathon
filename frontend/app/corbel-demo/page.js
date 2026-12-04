"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Loading from "@/components/Loading";
import { useAuth } from "@/lib/role-context";

export default function CorbelDemoRedirectPage() {
  const router = useRouter();
  const { status, role } = useAuth();

  useEffect(() => {
    if (status === "loading") return;
    if (status !== "authenticated") {
      router.replace("/login?next=/dashboard");
      return;
    }
    router.replace(role === "admin" ? "/dashboard" : "/chat");
  }, [status, role, router]);

  return (
    <div className="py-12">
      <Loading label="Redirecting to workspace..." />
    </div>
  );
}
