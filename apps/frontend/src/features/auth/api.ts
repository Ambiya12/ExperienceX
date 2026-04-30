import { api } from "../../lib/api";
import type { SessionResponse } from "./types";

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
  login: (payload: LoginPayload) => api.post<{ user: SessionResponse["user"] }>("/auth/login", payload),
  logout: (csrfToken: string | null) => api.post<void>("/auth/logout", undefined, csrfToken),
  requestPasswordReset: (payload: PasswordResetRequestPayload) =>
    api.post<{ message: string; resetTokenPreview: string | null }>("/auth/password-reset/request", payload),
  confirmPasswordReset: (payload: PasswordResetConfirmPayload, csrfToken: string | null) =>
    api.post<{ message: string }>("/auth/password-reset/confirm", payload, csrfToken),
};
