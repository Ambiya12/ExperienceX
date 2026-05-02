import type { PropsWithChildren } from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError } from "../../lib/api";
import { queryKeys } from "../../lib/queryKeys";
import { authApi, type LoginPayload } from "./api";
import type { SessionResponse, SignupPayload } from "./types";

interface AuthContextValue {
  session: SessionResponse | null;
  csrfToken: string | null;
  isBootstrapping: boolean;
  authError: ApiError | null;
  isLoggingIn: boolean;
  isSigningUp: boolean;
  isLoggingOut: boolean;
  login: (payload: LoginPayload) => Promise<SessionResponse>;
  signup: (payload: SignupPayload) => Promise<SessionResponse>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<SessionResponse | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [csrfToken, setCsrfToken] = useState<string | null>(null);

  const sessionQuery = useQuery({
    queryKey: queryKeys.session,
    queryFn: authApi.getSession,
    retry: false,
  });

  useEffect(() => {
    void authApi
      .getCsrf()
      .then((result) => setCsrfToken(result.csrfToken))
      .catch(() => setCsrfToken(null));
  }, []);

  const loginMutation = useMutation({
    mutationFn: async (payload: LoginPayload) => {
      const session = await authApi.login(payload);
      try {
        const csrf = await authApi.getCsrf();
        setCsrfToken(csrf.csrfToken);
      } catch {
        // Login already established the session cookie. Avoid treating a CSRF refresh hiccup as a failed login.
      }
      return { user: session.user } satisfies SessionResponse;
    },
    onSuccess: async (session) => {
      queryClient.setQueryData(queryKeys.session, session);
      await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    },
  });

  const signupMutation = useMutation({
    mutationFn: async (payload: SignupPayload) => {
      const session = await authApi.signup(payload);
      try {
        const csrf = await authApi.getCsrf();
        setCsrfToken(csrf.csrfToken);
      } catch {
        // Signup already established the session cookie. Avoid masking success on a follow-up CSRF request failure.
      }
      return { user: session.user } satisfies SessionResponse;
    },
    onSuccess: async (session) => {
      queryClient.setQueryData(queryKeys.session, session);
      await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    },
  });

  const logoutMutation = useMutation({
    mutationFn: async () => {
      await authApi.logout(csrfToken);
      setCsrfToken(null);
    },
    onSettled: async () => {
      queryClient.setQueryData(queryKeys.session, null);
      queryClient.removeQueries({ queryKey: queryKeys.session });
      try {
        const csrf = await authApi.getCsrf();
        setCsrfToken(csrf.csrfToken);
      } catch {
        setCsrfToken(null);
      }
    },
  });

  const logoutAllMutation = useMutation({
    mutationFn: async () => {
      await authApi.logoutAll(csrfToken);
      setCsrfToken(null);
    },
    onSettled: async () => {
      queryClient.setQueryData(queryKeys.session, null);
      queryClient.removeQueries({ queryKey: queryKeys.session });
      try {
        const csrf = await authApi.getCsrf();
        setCsrfToken(csrf.csrfToken);
      } catch {
        setCsrfToken(null);
      }
    },
  });

  const value = useMemo<AuthContextValue>(
    () => ({
      session:
        sessionQuery.error instanceof ApiError && sessionQuery.error.status === 401
          ? null
          : sessionQuery.data ?? null,
      csrfToken,
      isBootstrapping: sessionQuery.isLoading,
      authError:
        sessionQuery.error instanceof ApiError && sessionQuery.error.status !== 401
          ? sessionQuery.error
          : null,
      isLoggingIn: loginMutation.isPending,
      isSigningUp: signupMutation.isPending,
      isLoggingOut: logoutMutation.isPending || logoutAllMutation.isPending,
      login: async (payload) => loginMutation.mutateAsync(payload),
      signup: async (payload) => signupMutation.mutateAsync(payload),
      logout: async () => {
        await logoutMutation.mutateAsync();
      },
      logoutAll: async () => {
        await logoutAllMutation.mutateAsync();
      },
      refreshSession: async () => {
        try {
          const session = await queryClient.fetchQuery({
            queryKey: queryKeys.session,
            queryFn: authApi.getSession,
          });
          return session;
        } catch {
          return null;
        }
      },
    }),
    [csrfToken, loginMutation, logoutAllMutation, logoutMutation, queryClient, sessionQuery.data, sessionQuery.error, sessionQuery.isLoading, signupMutation],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
