import { Navigate, Outlet, useLocation } from "react-router-dom";

import { InlineError } from "../../components/feedback/InlineError";
import { PageSpinner } from "../../components/feedback/PageSpinner";
import { useAuth } from "./AuthProvider";

export function RequireAuth() {
  const location = useLocation();
  const { session, isBootstrapping, authError, refreshSession } = useAuth();

  if (isBootstrapping) {
    return <PageSpinner label="Loading workspace..." />;
  }

  if (authError) {
    return (
      <InlineError
        message="Unable to verify your session right now. Please retry."
        actionLabel="Retry"
        onAction={() => {
          void refreshSession();
        }}
      />
    );
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
