"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Loading from "@/components/Loading";
import ErrorState from "@/components/ErrorState";
import { ApiError } from "@/lib/errors";
import { useAuth } from "@/lib/role-context";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshProfile, role, status } = useAuth();
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;

    async function completeAuth() {
      if (!isSupabaseConfigured()) {
        router.replace("/login");
        return;
      }

      const authErrorDesc =
        searchParams?.get("error_description") || searchParams?.get("error");
      if (authErrorDesc) {
        if (active) {
          setError(new ApiError("OAUTH_CALLBACK_ERROR", authErrorDesc, 400));
        }
        return;
      }

      try {
        const supabase = getSupabaseBrowserClient();
        const code = searchParams?.get("code");
        const { data: existing } = await supabase.auth.getSession();

        if (!existing?.session && code) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exErr) throw new ApiError("OAUTH_EXCHANGE_FAILED", exErr.message, 400);
        }

        const profile = await refreshProfile();
        if (!active) return;

        const target =
          profile?.role === "admin" ? "/dashboard" : "/chat";
        router.replace(target);
      } catch (err) {
        if (active) setError(err);
      }
    }

    completeAuth();
    return () => {
      active = false;
    };
  }, [searchParams, refreshProfile, router]);

  useEffect(() => {
    if (status === "authenticated" && !error) {
      router.replace(role === "admin" ? "/dashboard" : "/chat");
    }
  }, [status, role, error, router]);

  if (error) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-12">
        <ErrorState error={error} />
        <Link
          href="/login"
          className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >
          Back to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="py-12">
      <Loading label="Completing sign-in..." />
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div className="py-12"><Loading label="Completing sign-in..." /></div>}>
      <CallbackContent />
    </Suspense>
  );
}
