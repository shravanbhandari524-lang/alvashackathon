"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Loading from "@/components/Loading";
import ErrorState from "@/components/ErrorState";
import { ApiError } from "@/lib/errors";
import { setAuthToken } from "@/lib/api";
import { useAuth } from "@/lib/role-context";

function CallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshProfile, role, status } = useAuth();
  const [error, setError] = useState(null);
  const startedRef = useRef(false);

  useEffect(() => {
    let active = true;

    async function completeOAuth() {
      if (startedRef.current) return;
      startedRef.current = true;

      const queryErr = searchParams?.get("error");
      if (queryErr) {
        if (active) {
          setError(new ApiError("OAUTH_CALLBACK_ERROR", queryErr, 400));
        }
        return;
      }

      const rawHash =
        typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
      const hashParams = new URLSearchParams(rawHash);
      const token = hashParams.get("token");
      const nextRaw = hashParams.get("next") || searchParams?.get("next") || "";

      if (typeof window !== "undefined" && rawHash) {
        // Scrub JWT from URL fragment immediately
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      if (!token) {
        if (active) {
          setError(
            new ApiError(
              "OAUTH_TOKEN_MISSING",
              "Google sign-in did not return an authentication token. Please try again.",
              400
            )
          );
        }
        return;
      }

      try {
        setAuthToken(token);
        const profile = await refreshProfile(token);
        if (!active) return;

        if (!profile) {
          throw new ApiError("AUTH_FAILED", "Could not verify signed-in session.", 401);
        }

        const safeNext =
          nextRaw && nextRaw.startsWith("/") && !nextRaw.startsWith("//")
            ? nextRaw
            : profile.role === "admin"
            ? "/dashboard"
            : "/chat";
        router.replace(safeNext);
      } catch (err) {
        if (active) setError(err);
      }
    }

    completeOAuth();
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
      <Loading label="Completing Google sign-in..." />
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
