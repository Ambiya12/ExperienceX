import { api } from "../../lib/api";
import type { SessionResponse, SignupPayload } from "./types";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface PasswordResetRequestPayload {
  email: string;
}

export interface PasswordResetConfirmPayload {
  token: string;
  newPassword: string;
}

export const authApi = {
  getCsrf: () => api.get<{ csrfToken: string }>("/auth/csrf"),
  getSession: () => api.get<SessionResponse>("/auth/session"),
  signup: (payload: SignupPayload) => api.post<{ user: SessionResponse["user"] }>("/auth/signup", payload),
  login: (payload: LoginPayload) => api.post<{ user: SessionResponse["user"] }>("/auth/login", payload),
  logout: (csrfToken: string | null) => api.post<void>("/auth/logout", undefined, csrfToken),
  logoutAll: (csrfToken: string | null) => api.post<void>("/auth/logout-all", undefined, csrfToken),
  requestPasswordReset: (payload: PasswordResetRequestPayload) =>
    api.post<{ message: string; resetTokenPreview: string | null }>("/auth/password-reset/request", payload),
  confirmPasswordReset: (payload: PasswordResetConfirmPayload, csrfToken: string | null) =>
    api.post<{ message: string }>("/auth/password-reset/confirm", payload, csrfToken),
  updateProfile: (payload: { firstName?: string | null; lastName?: string | null; timezone?: string }, csrfToken: string | null) =>
    api.patch<{ user: SessionResponse["user"] }>("/users/me", payload, csrfToken),
};
