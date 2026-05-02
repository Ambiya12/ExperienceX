export type UserRole = "client" | "admin";

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  firstName: string | null;
  lastName: string | null;
  timezone: string;
}

export interface SessionResponse {
  user: SessionUser;
}

export interface SignupPayload {
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  timezone?: string;
}
