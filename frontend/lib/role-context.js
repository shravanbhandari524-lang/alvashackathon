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
import { ApiError } from "@/lib/errors";
import { getAuthMe, isMockMode, setApiIdentity, setAuthToken } from "@/lib/api";
import { MOCK_USERS } from "@/lib/mocks/data";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";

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
  const supabaseConfigured = isSupabaseConfigured();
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
        },
        role: mockCustomer.role,
        userId: mockCustomer.id,
        authError: null,
      };
    }
    if (!supabaseConfigured) {
      return {
        status: "unauthenticated",
        user: null,
        role: null,
        userId: null,
        authError: new ApiError(
          "AUTH_NOT_CONFIGURED",
          "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
          503
        ),
      };
    }
    return INITIAL_STATE;
  });

  const activeSyncIdRef = useRef(0);

  const syncFromSession = useCallback(async (session) => {
    const syncId = ++activeSyncIdRef.current;

    if (!session?.access_token) {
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

    setAuthToken(session.access_token);

    try {
      const profile = await getAuthMe(session.access_token);
      if (syncId !== activeSyncIdRef.current) return profile;

      const safeRole = profile?.role === "admin" ? "admin" : "customer";
      const normalizedUser = {
        id: profile.id,
        authUserId: profile.authUserId || session.user?.id || profile.id,
        email: profile.email || session.user?.email || null,
        name: profile.name || session.user?.email || "User",
        businessName: profile.businessName || profile.name || null,
        role: safeRole,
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
        try {
          const client = getSupabaseBrowserClient();
          await client.auth.signOut({ scope: "local" });
        } catch {}
        setState({
          status: "unauthenticated",
          user: null,
          role: null,
          userId: null,
          authError: err,
        });
        return null;
      }

      setState({
        status: "authenticated",
        user: {
          id: session.user?.id || "",
          authUserId: session.user?.id || "",
          email: session.user?.email || null,
          name: session.user?.email || "User",
          businessName: null,
          role: "customer",
        },
        role: "customer",
        userId: session.user?.id || "",
        authError: err,
      });
      return null;
    }
  }, []);

  useEffect(() => {
    if (mocksEnabled || !supabaseConfigured) return undefined;

    let active = true;
    const supabase = getSupabaseBrowserClient();

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        return syncFromSession(data?.session || null);
      })
      .catch((err) => {
        if (!active) return;
        setState({
          status: "unauthenticated",
          user: null,
          role: null,
          userId: null,
          authError: err,
        });
      });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      syncFromSession(session || null);
    });

    return () => {
      active = false;
      listener?.subscription?.unsubscribe();
    };
  }, [mocksEnabled, supabaseConfigured, syncFromSession]);

  const signInWithEmail = useCallback(
    async ({ email, password }) => {
      if (mocksEnabled) {
        const matched = MOCK_USERS.find((u) => u.role === "customer") || MOCK_USERS[0];
        setApiIdentity({ role: matched.role, userId: matched.id });
        const mockUser = {
          id: matched.id,
          email: String(email || "demo@example.test"),
          name: matched.name,
          businessName: matched.name,
          role: matched.role,
        };
        setState({
          status: "authenticated",
          user: mockUser,
          role: mockUser.role,
          userId: mockUser.id,
          authError: null,
        });
        return { user: mockUser };
      }

      const supabase = getSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(email || "").trim(),
        password: String(password || ""),
      });

      if (error) {
        throw new ApiError("AUTH_FAILED", error.message || "Invalid email or password", 401);
      }

      const profile = await syncFromSession(data.session);
      return { user: profile };
    },
    [mocksEnabled, syncFromSession]
  );

  const signUpWithEmail = useCallback(
    async ({ email, password, ownerName = "", businessName = "" }) => {
      if (mocksEnabled) {
        return signInWithEmail({ email, password });
      }

      const supabase = getSupabaseBrowserClient();
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/auth/callback`
          : undefined;

      const { data, error } = await supabase.auth.signUp({
        email: String(email || "").trim(),
        password: String(password || ""),
        options: {
          emailRedirectTo: redirectTo,
          data: {
            owner_name: String(ownerName || "").trim(),
            business_name: String(businessName || ownerName || "").trim(),
          },
        },
      });

      if (error) {
        throw new ApiError("SIGNUP_FAILED", error.message || "Sign up failed", 400);
      }

      if (data?.session) {
        const profile = await syncFromSession(data.session);
        return { user: profile, needsEmailConfirmation: false };
      }

      return { user: null, needsEmailConfirmation: true };
    },
    [mocksEnabled, signInWithEmail, syncFromSession]
  );

  const signInWithGoogle = useCallback(async () => {
    if (mocksEnabled) {
      return signInWithEmail({ email: "google-demo@example.test", password: "mock" });
    }

    const supabase = getSupabaseBrowserClient();
    const redirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}/auth/callback`
        : undefined;

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
      },
    });

    if (error) {
      throw new ApiError("OAUTH_FAILED", error.message || "Google sign-in failed", 400);
    }
    return data;
  }, [mocksEnabled, signInWithEmail]);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    if (!mocksEnabled && isSupabaseConfigured()) {
      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      }
    }
    setState({
      status: "unauthenticated",
      user: null,
      role: null,
      userId: null,
      authError: null,
    });
  }, [mocksEnabled]);

  const refreshProfile = useCallback(async () => {
    if (mocksEnabled || !isSupabaseConfigured()) return null;
    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase.auth.getSession();
    return syncFromSession(data?.session || null);
  }, [mocksEnabled, syncFromSession]);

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
      signOut,
      refreshProfile,
    }),
    [
      state,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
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
