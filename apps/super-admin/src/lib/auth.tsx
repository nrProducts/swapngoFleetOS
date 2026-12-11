import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "./api";
import { configured, supabase } from "./supabase";

interface Me {
  id: string;
  email: string;
  full_name: string;
  mfa_required: boolean;
}

type Status = "loading" | "signed-out" | "needs-code" | "needs-enrolment" | "ready";

interface Auth {
  status: Status;
  me: Me | null;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ status: Status; me: Me | null; error: string | null }>({
    status: "loading",
    me: null,
    error: null,
  });

  const signedOut = (error: string | null = null) => setState({ status: "signed-out", me: null, error });

  const refresh = useCallback(async () => {
    if (!configured) return signedOut("Sign-in is not configured. Copy .env.example to .env.");
    const { data } = await supabase.auth.getSession();
    if (!data.session) return signedOut();
    try {
      // Succeeds only for platform users.
      const me = await api.get<Me>("/me");
      let status: Status = "ready";
      if (me.mfa_required) {
        const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (level.data?.currentLevel !== "aal2") {
          status = level.data?.nextLevel === "aal2" ? "needs-code" : "needs-enrolment";
        }
      }
      setState({ status, me, error: null });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) await supabase.auth.signOut();
      signedOut(err instanceof Error ? err.message : "Could not sign in.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        queryClient.clear();
        setState((current) => ({ status: "signed-out", me: null, error: current.error }));
      }
    });
    return () => data.subscription.unsubscribe();
  }, [refresh, queryClient]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    signedOut();
  }, []);

  return <AuthContext.Provider value={{ ...state, refresh, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
