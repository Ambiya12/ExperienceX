import { Navigate, Outlet, useLocation } from "react-router-dom";

import { PageSpinner } from "../../components/feedback/PageSpinner";
import { useAuth } from "./AuthProvider";

export function RequireAuth() {
  const location = useLocation();
  const { session, isBootstrapping } = useAuth();

  if (isBootstrapping) {
    return <PageSpinner label="Loading workspace..." />;
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
