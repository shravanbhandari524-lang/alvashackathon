"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { isMockMode, setApiIdentity } from "@/lib/api";
import { MOCK_USERS } from "@/lib/mocks/data";

const RoleContext = createContext(null);

const LIVE_USERS = [
  {
    id: "ef07e1bb-168b-4087-a30b-d95df621c62d",
    name: "Asha Traders (Asha)",
    role: "customer",
  },
  {
    id: "43ed05df-6a6f-4186-800f-8412190bc6d9",
    name: "Ravi Stores (Ravi)",
    role: "customer",
  },
  {
    id: "ef07e1bb-168b-4087-a30b-d95df621c62d",
    name: "Asha (Asha Traders Owner)",
    role: "admin",
  },
  {
    id: "43ed05df-6a6f-4186-800f-8412190bc6d9",
    name: "Ravi (Ravi Stores Owner)",
    role: "admin",
  },
];

function getAvailableUsers() {
  return isMockMode() ? MOCK_USERS : LIVE_USERS;
}

function getDefaultUserForRole(role) {
  const users = getAvailableUsers();
  return users.find((u) => u.role === role) || users[0];
}

export function RoleProvider({ children }) {
  const initialUser = getDefaultUserForRole("customer");
  const [identity, setIdentity] = useState({
    role: initialUser.role,
    userId: initialUser.id,
  });

  // Keep api.js headers synced synchronously with current React context state.
  setApiIdentity(identity);

  const switchRole = useCallback((nextRole) => {
    const normalizedRole = nextRole === "admin" ? "admin" : "customer";
    const defaultUser = getDefaultUserForRole(normalizedRole);
    const nextIdentity = {
      role: normalizedRole,
      userId: defaultUser.id,
    };
    setApiIdentity(nextIdentity);
    setIdentity(nextIdentity);
  }, []);

  const selectUser = useCallback((nextUserId) => {
    const users = getAvailableUsers();
    setIdentity((prev) => {
      const matched =
        users.find((u) => u.id === nextUserId && u.role === prev.role) ||
        users.find((u) => u.id === nextUserId);
      const nextIdentity = matched
        ? { role: matched.role, userId: matched.id }
        : { role: prev.role, userId: nextUserId };
      setApiIdentity(nextIdentity);
      return nextIdentity;
    });
  }, []);

  const value = useMemo(() => {
    const users = getAvailableUsers();
    const usersForRole = users.filter((u) => u.role === identity.role);
    const currentUser =
      users.find((u) => u.id === identity.userId && u.role === identity.role) ||
      usersForRole[0] ||
      null;

    return {
      role: identity.role,
      userId: identity.userId,
      currentUser,
      usersForRole,
      allUsers: users,
      switchRole,
      selectUser,
    };
  }, [identity, switchRole, selectUser]);

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole() {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error("useRole must be used inside RoleProvider");
  }
  return ctx;
}
