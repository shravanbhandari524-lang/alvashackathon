"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import RoleSwitcher from "@/components/RoleSwitcher";
import { isMockMode } from "@/lib/api";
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

export default function AppShell({ children }) {
  const pathname = usePathname();
  const { role, userId } = useRole();
  const navItems = NAV_BY_ROLE[role] || NAV_BY_ROLE.customer;
  const mocksEnabled = isMockMode();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/" className="text-base font-semibold text-slate-900">
              Ops Copilot
            </Link>

            <nav aria-label="Primary navigation" className="flex items-center gap-2">
              {navItems.map((item) => {
                const active = pathname === item.href;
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
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <RoleSwitcher />
            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-[11px] text-slate-600">
              x-role: {role} | x-user-id: {userId}
            </span>
            <span className="rounded border border-slate-200 bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
              {mocksEnabled ? "MOCK MODE" : "LIVE API"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
