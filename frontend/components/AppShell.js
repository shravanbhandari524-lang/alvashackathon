"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import RoleSwitcher from "@/components/RoleSwitcher";
import { getApiBaseUrl, isMockMode } from "@/lib/api";
import { useRole } from "@/lib/role-context";

const NAV_BY_ROLE = {
  customer: [
    { href: "/chat", label: "Chat" },
    { href: "/orders", label: "Orders" },
  ],
  admin: [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/chat", label: "Chat" },
    { href: "/approvals", label: "Approvals" },
    { href: "/audit", label: "Audit" },
  ],
};

function RoleNav({ items }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary navigation" className="flex items-center gap-2">
      {items.map((item) => {
        const active = pathname === item.href || pathname?.startsWith(`${item.href}/`);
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

export default function AppShell({ children }) {
  const { role, userId } = useRole();
  const navItems = NAV_BY_ROLE[role] || NAV_BY_ROLE.customer;
  const mocksEnabled = isMockMode();
  const baseUrl = getApiBaseUrl();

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
            <Link href="/" className="text-base font-semibold text-slate-900">
              Ops Copilot
            </Link>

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
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <RoleSwitcher />
            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-600">
              x-role: {role} | x-user-id: {userId}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
