"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  getAuthMe,
  getAuthToken,
  getGoogleOAuthStartUrl,
  isMockMode,
  loginWithPassword,
  setApiIdentity,
  setAuthToken,
  signupWithPassword,
  updatePassword as apiUpdatePassword,
} from "@/lib/api";
import { MOCK_USERS } from "@/lib/mocks/data";

const AuthContext = createContext(null);

const INITIAL_STATE = {
  status: "loading", // "loading" | "authenticated" | "unauthenticated"
  user: null,
  role: null,
  userId: null,
  authError: null,
};

export function RoleProvider({ children }) {
  const mocksEnabled = isMockMode();
  const [state, setState] = useState(() => {
    if (mocksEnabled) {
      const mockCustomer =
        MOCK_USERS.find((u) => u.role === "customer") || MOCK_USERS[0];
      setApiIdentity({ role: mockCustomer.role, userId: mockCustomer.id });
      return {
        status: "authenticated",
        user: {
          id: mockCustomer.id,
          email: "demo@example.test",
          name: mockCustomer.name,
          businessName: mockCustomer.name,
          role: mockCustomer.role,
          hasPassword: true,
          googleLinked: false,
        },
        role: mockCustomer.role,
        userId: mockCustomer.id,
        authError: null,
      };
    }
    return INITIAL_STATE;
  });

  const activeSyncIdRef = useRef(0);

  const syncWithToken = useCallback(async (token) => {
    const syncId = ++activeSyncIdRef.current;

    if (!token) {
      setAuthToken(null);
      if (syncId === activeSyncIdRef.current) {
        setState({
          status: "unauthenticated",
          user: null,
          role: null,
          userId: null,
          authError: null,
        });
      }
      return null;
    }

    setAuthToken(token);

    try {
      const profile = await getAuthMe(token);
      if (syncId !== activeSyncIdRef.current) return profile;

      const safeRole = profile?.role === "admin" ? "admin" : "customer";
      const normalizedUser = {
        id: profile.id,
        email: profile.email || null,
        name: profile.name || profile.email || "User",
        businessName: profile.businessName || profile.name || null,
        role: safeRole,
        hasPassword: Boolean(profile.hasPassword),
        googleLinked: Boolean(profile.googleLinked),
      };

      setState({
        status: "authenticated",
        user: normalizedUser,
        role: safeRole,
        userId: normalizedUser.id,
        authError: null,
      });
      return normalizedUser;
    } catch (err) {
      if (syncId !== activeSyncIdRef.current) return null;

      if (err?.status === 401 || err?.code === "UNAUTHORIZED") {
        setAuthToken(null);
        setState({
          status: "unauthenticated",
          user: null,
          role: null,
          userId: null,
          authError: null,
        });
        return null;
      }

      setState({
        status: "unauthenticated",
        user: null,
        role: null,
        userId: null,
        authError: err,
      });
      return null;
    }
  }, []);

  useEffect(() => {
    if (mocksEnabled) return undefined;
    const existingToken = getAuthToken();
    const timer = setTimeout(() => {
      syncWithToken(existingToken);
    }, 0);
    return () => clearTimeout(timer);
  }, [mocksEnabled, syncWithToken]);

  const signInWithEmail = useCallback(
    async ({ email, password }) => {
      const res = await loginWithPassword({ email, password });
      if (mocksEnabled && res?.user) {
        setApiIdentity({ role: res.user.role, userId: res.user.id });
        setState({
          status: "authenticated",
          user: res.user,
          role: res.user.role,
          userId: res.user.id,
          authError: null,
        });
        return { user: res.user };
      }

      const token = res?.token;
      if (token) {
        setAuthToken(token);
      }
      if (res?.user) {
        const safeRole = res.user.role === "admin" ? "admin" : "customer";
        const normalized = { ...res.user, role: safeRole };
        setState({
          status: "authenticated",
          user: normalized,
          role: safeRole,
          userId: normalized.id,
          authError: null,
        });
        return { user: normalized };
      }

      const profile = await syncWithToken(token);
      return { user: profile };
    },
    [mocksEnabled, syncWithToken]
  );

  const signUpWithEmail = useCallback(
    async ({ email, password, ownerName = "", businessName = "" }) => {
      const res = await signupWithPassword({
        ownerName,
        businessName,
        email,
        password,
      });

      if (mocksEnabled && res?.user) {
        setApiIdentity({ role: res.user.role, userId: res.user.id });
        setState({
          status: "authenticated",
          user: res.user,
          role: res.user.role,
          userId: res.user.id,
          authError: null,
        });
        return { user: res.user };
      }

      const token = res?.token;
      if (token) {
        setAuthToken(token);
      }
      if (res?.user) {
        const safeRole = res.user.role === "admin" ? "admin" : "customer";
        const normalized = { ...res.user, role: safeRole };
        setState({
          status: "authenticated",
          user: normalized,
          role: safeRole,
          userId: normalized.id,
          authError: null,
        });
        return { user: normalized };
      }

      const profile = await syncWithToken(token);
      return { user: profile };
    },
    [mocksEnabled, syncWithToken]
  );

  const signInWithGoogle = useCallback(
    async (nextPath = "/chat") => {
      if (mocksEnabled) {
        return signInWithEmail({ email: "google-demo@example.test", password: "mock" });
      }
      const url = getGoogleOAuthStartUrl({ nextPath });
      if (typeof window !== "undefined") {
        window.location.assign(url);
      }
      return { url };
    },
    [mocksEnabled, signInWithEmail]
  );

  const updatePassword = useCallback(
    async ({ currentPassword = "", newPassword }) => {
      const result = await apiUpdatePassword({ currentPassword, newPassword });
      setState((prev) => ({
        ...prev,
        user: prev.user ? { ...prev.user, hasPassword: true } : prev.user,
      }));
      return result;
    },
    []
  );

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setState({
      status: "unauthenticated",
      user: null,
      role: null,
      userId: null,
      authError: null,
    });
  }, []);

  const refreshProfile = useCallback(
    async (tokenOverride = null) => {
      if (mocksEnabled) return state.user;
      const token = tokenOverride || getAuthToken();
      return syncWithToken(token);
    },
    [mocksEnabled, state.user, syncWithToken]
  );

  const value = useMemo(
    () => ({
      status: state.status,
      isAuthenticated: state.status === "authenticated",
      isLoading: state.status === "loading",
      user: state.user,
      currentUser: state.user,
      role: state.role,
      userId: state.userId,
      authError: state.authError,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      updatePassword,
      signOut,
      refreshProfile,
    }),
    [
      state,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      updatePassword,
      signOut,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const AuthProvider = RoleProvider;

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth / useRole must be used inside RoleProvider");
  }
  return ctx;
}

export function useRole() {
  return useAuth();
}
