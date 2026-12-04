"use client";

import { useRole } from "@/lib/role-context";

export default function RoleSwitcher() {
  const { role, userId, usersForRole, switchRole, selectUser } = useRole();

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <div className="flex items-center gap-1 rounded border border-slate-300 bg-slate-50 p-0.5">
        <button
          type="button"
          onClick={() => switchRole("customer")}
          aria-pressed={role === "customer"}
          className={`rounded px-2.5 py-1 text-xs font-medium ${
            role === "customer"
              ? "bg-slate-900 text-white"
              : "text-slate-700 hover:bg-slate-200"
          }`}
        >
          Customer
        </button>
        <button
          type="button"
          onClick={() => switchRole("admin")}
          aria-pressed={role === "admin"}
          className={`rounded px-2.5 py-1 text-xs font-medium ${
            role === "admin"
              ? "bg-slate-900 text-white"
              : "text-slate-700 hover:bg-slate-200"
          }`}
        >
          Admin
        </button>
      </div>

      <label className="flex items-center gap-1.5 text-xs text-slate-600">
        <span>User:</span>
        <select
          aria-label="Select user for x-user-id header"
          value={userId}
          onChange={(e) => selectUser(e.target.value)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800"
        >
          {usersForRole.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name} ({user.id})
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
