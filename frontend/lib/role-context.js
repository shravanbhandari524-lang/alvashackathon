"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { setApiIdentity } from "@/lib/api";
import { MOCK_USERS } from "@/lib/mocks/data";

const RoleContext = createContext(null);

function getDefaultUserForRole(role) {
  return MOCK_USERS.find((u) => u.role === role) || MOCK_USERS[0];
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
    const matched = MOCK_USERS.find((u) => u.id === nextUserId);
    setIdentity((prev) => {
      const nextIdentity = matched
        ? { role: matched.role, userId: matched.id }
        : { role: prev.role, userId: nextUserId };
      setApiIdentity(nextIdentity);
      return nextIdentity;
    });
  }, []);

  const value = useMemo(() => {
    const usersForRole = MOCK_USERS.filter((u) => u.role === identity.role);
    const currentUser =
      MOCK_USERS.find((u) => u.id === identity.userId) || usersForRole[0] || null;

    return {
      role: identity.role,
      userId: identity.userId,
      currentUser,
      usersForRole,
      allUsers: MOCK_USERS,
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
