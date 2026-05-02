import { Navigate, Outlet } from "react-router-dom";

import { useAuth } from "./AuthProvider";
import type { UserRole } from "./types";

interface RequireRoleProps {
  role: UserRole;
}

export function RequireRole({ role }: RequireRoleProps) {
  const { session } = useAuth();

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (session.user.role !== role) {
    return <Navigate to="/forbidden" replace />;
  }

  return <Outlet />;
}
