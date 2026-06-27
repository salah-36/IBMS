import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiClientError, apiRequest } from "../lib/api";
import type { UserPreferences } from "../lib/format";
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";

export type User = {
  id: string;
  name: string;
  email: string;
  roles: string[];
  permissions: string[];
  preferences: UserPreferences;
  organization: {
    id: string;
    name: string;
    slug: string;
    currency: string;
  };
};

type AuthState = {
  user: User | null;
  accessToken: string | null;
};

type AuthContextValue = AuthState & {
  checkingSession: boolean;
  login: (input: { email: string; password: string; organizationSlug?: string; mfaCode?: string; recoveryCode?: string }) => Promise<void>;
  passkeyLogin: (input: { email: string; organizationSlug: string }) => Promise<void>;
  register: (input: { organizationName: string; name: string; email: string; password: string; acceptTerms: true; acceptPrivacy: true }) => Promise<{ requiresEmailVerification: boolean }>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function grantsPermission(granted: string[], required: string) {
  if (granted.includes("*") || granted.includes(required)) return true;
  const [resource] = required.split(":");
  return Boolean(resource && granted.includes(`${resource}:*`));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, accessToken: null });
  const [checkingSession, setCheckingSession] = useState(true);

  const refreshSession = useCallback(async () => {
    const refreshed = await apiRequest<{ accessToken: string }>("/auth/refresh", { method: "POST", body: {} });
    const me = await apiRequest<User>("/auth/me", { token: refreshed.data.accessToken });
    setState({ user: me.data, accessToken: refreshed.data.accessToken });
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST", body: {} });
    } finally {
      setState({ user: null, accessToken: null });
      setCheckingSession(false);
    }
  }, []);

  const login = useCallback(async (input: { email: string; password: string; organizationSlug?: string; mfaCode?: string; recoveryCode?: string }) => {
    const response = await apiRequest<{ user: User; tokens: { accessToken: string } }>("/auth/login", { method: "POST", body: input });
    setState({ user: response.data.user, accessToken: response.data.tokens.accessToken });
  }, []);

  const passkeyLogin = useCallback(async (input: { email: string; organizationSlug: string }) => {
    const challenge = await apiRequest<{ challengeId: string; options: PublicKeyCredentialRequestOptionsJSON }>("/auth/passkeys/options", { method: "POST", body: input });
    const response = await startAuthentication({ optionsJSON: challenge.data.options });
    const authenticated = await apiRequest<{ user: User; tokens: { accessToken: string } }>("/auth/passkeys/verify", {
      method: "POST",
      body: { challengeId: challenge.data.challengeId, response }
    });
    setState({ user: authenticated.data.user, accessToken: authenticated.data.tokens.accessToken });
  }, []);

  const register = useCallback(async (input: { organizationName: string; name: string; email: string; password: string; acceptTerms: true; acceptPrivacy: true }) => {
    const response = await apiRequest<{ user: User; tokens?: { accessToken: string }; requiresEmailVerification: boolean }>("/auth/register", { method: "POST", body: input });
    if (response.data.tokens?.accessToken) {
      setState({ user: response.data.user, accessToken: response.data.tokens.accessToken });
    }
    return { requiresEmailVerification: response.data.requiresEmailVerification };
  }, []);

  useEffect(() => {
    let active = true;
    refreshSession()
      .catch((error) => {
        if (active && !(error instanceof ApiClientError && error.status === 0)) setState({ user: null, accessToken: null });
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [refreshSession]);

  const hasPermission = useCallback((permission: string) => grantsPermission(state.user?.permissions ?? [], permission), [state.user?.permissions]);
  const value = useMemo(() => ({ ...state, checkingSession, login, passkeyLogin, register, logout, hasPermission }), [state, checkingSession, login, passkeyLogin, register, logout, hasPermission]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

export function useApiToken() {
  return useAuth().accessToken;
}
