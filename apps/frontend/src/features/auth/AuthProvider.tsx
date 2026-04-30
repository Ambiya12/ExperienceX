import type { PropsWithChildren } from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { ApiError } from "../../lib/api";
import { queryKeys } from "../../lib/queryKeys";
import { authApi, type LoginPayload } from "./api";
import type { SessionResponse } from "./types";

interface AuthContextValue {
  session: SessionResponse | null;
  csrfToken: string | null;
  isBootstrapping: boolean;
  isLoggingIn: boolean;
  isLoggingOut: boolean;
  login: (payload: LoginPayload) => Promise<SessionResponse>;
  logout: () => Promise<void>;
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
      const csrf = await authApi.getCsrf();
      setCsrfToken(csrf.csrfToken);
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

  const value = useMemo<AuthContextValue>(
    () => ({
      session:
        sessionQuery.error instanceof ApiError && sessionQuery.error.status === 401
          ? null
          : sessionQuery.data ?? null,
      csrfToken,
      isBootstrapping: sessionQuery.isLoading,
      isLoggingIn: loginMutation.isPending,
      isLoggingOut: logoutMutation.isPending,
      login: async (payload) => loginMutation.mutateAsync(payload),
      logout: async () => {
        await logoutMutation.mutateAsync();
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
    [csrfToken, loginMutation, logoutMutation, queryClient, sessionQuery.data, sessionQuery.error, sessionQuery.isLoading],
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
