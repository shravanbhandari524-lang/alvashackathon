"use client";

import { Suspense, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Loading from "@/components/Loading";
import NotificationBell from "@/components/NotificationBell";
import { getApiBaseUrl, isMockMode } from "@/lib/api";
import { useAuth } from "@/lib/role-context";

const PUBLIC_ROUTES = new Set(["/", "/login", "/signup", "/auth/callback"]);
const ADMIN_ROUTES = ["/dashboard", "/corbel-demo", "/approvals", "/audit"];

const NAV_BY_ROLE = {
  customer: [
    { href: "/chat", label: "Copilot Chat" },
  ],
  admin: [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/chat", label: "Admin Chat" },
    { href: "/approvals", label: "Approvals" },
    { href: "/audit", label: "Audit" },
  ],
};

function isAdminRoute(pathname) {
  return ADMIN_ROUTES.some(
    (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`)
  );
}

function RoleNav({ items }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary navigation" className="flex items-center gap-2">
      {items.map((item) => {
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname?.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              active
                ? "bg-slate-900 text-white"
                : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function AppShellInner({ children }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { status, role, user, signOut } = useAuth();
  const mocksEnabled = isMockMode();
  const baseUrl = getApiBaseUrl();

  const isDashboardShell =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    pathname === "/corbel-demo" ||
    pathname.startsWith("/corbel-demo/");
  const isPublic = PUBLIC_ROUTES.has(pathname);
  const requiresAdmin = isAdminRoute(pathname);
  const navItems = NAV_BY_ROLE[role] || NAV_BY_ROLE.customer;

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && mocksEnabled) {
      console.warn(
        "[startup-warning] NEXT_PUBLIC_USE_MOCKS=true is enabled in a production build. Disable mocks for live runs."
      );
    }
  }, [mocksEnabled]);

  useEffect(() => {
    if (status === "unauthenticated" && !isPublic) {
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (status === "authenticated" && requiresAdmin && role !== "admin") {
      router.replace("/chat");
    }
  }, [status, isPublic, requiresAdmin, role, pathname, router]);

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  let content = children;
  if (!isPublic) {
    if (status === "loading") {
      content = (
        <div className="py-12">
          <Loading label="Checking your session..." />
        </div>
      );
    } else if (status === "unauthenticated") {
      content = (
        <div className="py-12">
          <Loading label="Redirecting to login..." />
        </div>
      );
    } else if (requiresAdmin && role !== "admin") {
      content = (
        <div className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
            403 Forbidden
          </p>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">
            Admin Access Required
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            This page is restricted to the store owner account. You are signed in as{" "}
            <span className="font-medium text-slate-900">
              {user?.email || user?.name || "customer"}
            </span>
            .
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/chat"
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Go to Customer Chat
            </Link>
            <Link
              href="/orders"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              My Orders
            </Link>
          </div>
        </div>
      );
    }
  }

  if (isDashboardShell && status === "authenticated" && role === "admin") {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div
        role="region"
        aria-label="API connection mode"
        className={`border-b px-4 py-1.5 text-center text-xs font-medium ${
          mocksEnabled
            ? "border-amber-200 bg-amber-50 text-amber-900"
            : baseUrl
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-red-200 bg-red-50 text-red-900"
        }`}
      >
        {mocksEnabled
          ? "Mock mode — responses are served from in-browser mock handlers (no backend required)"
          : `Live mode (${baseUrl || "no base URL set"})`}
      </div>

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link
              href={status === "authenticated" ? (role === "admin" ? "/dashboard" : "/chat") : "/"}
              className="text-base font-semibold text-slate-900"
            >
              Vendora Assistant · Asha Traders
            </Link>

            {status === "authenticated" ? (
              <Suspense
                fallback={
                  <nav aria-label="Primary navigation" className="flex items-center gap-2">
                    {navItems.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="rounded px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </nav>
                }
              >
                <RoleNav items={navItems} />
              </Suspense>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {status === "authenticated" && user ? (
              <>
                <NotificationBell role={role} userId={user.id} />
                <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs text-slate-700">
                  <span className="font-medium text-slate-900">
                    {user.name || user.email}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-semibold uppercase tracking-wide ${
                      role === "admin"
                        ? "bg-teal-100 text-teal-900"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    {role}
                  </span>
                </span>
                <Link
                  href="/account"
                  className={`rounded border px-3 py-1.5 text-xs font-medium ${
                    pathname === "/account"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Password
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/login"
                  className={`rounded px-3 py-1.5 text-xs font-medium ${
                    pathname === "/login"
                      ? "bg-slate-900 text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  className={`rounded px-3 py-1.5 text-xs font-medium ${
                    pathname === "/signup"
                      ? "bg-slate-900 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">{content}</main>
    </div>
  );
}

export default function AppShell({ children }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 px-4 py-12">
          <Loading label="Loading..." />
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
