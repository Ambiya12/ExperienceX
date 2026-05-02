import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";

import { AppLayout } from "./layouts/AppLayout";
import { PublicLayout } from "./layouts/PublicLayout";
import { InlineError } from "../components/feedback/InlineError";
import { RequireAuth } from "../features/auth/RequireAuth";
import { RequireRole } from "../features/auth/RequireRole";
import { useAuth } from "../features/auth/AuthProvider";
import { LoginPage } from "../pages/LoginPage";
import { SignupPage } from "../pages/SignupPage";
import { ResetPasswordConfirmPage } from "../pages/ResetPasswordConfirmPage";
import { ClientDashboardPage } from "../pages/ClientDashboardPage";
import { BookingPage } from "../pages/BookingPage";
import { BookingConfirmationPage } from "../pages/BookingConfirmationPage";
import { AdminDashboardPage } from "../pages/AdminDashboardPage";
import { AdminSchedulePage } from "../pages/AdminSchedulePage";
import { ForbiddenPage } from "../pages/ForbiddenPage";
import { NotFoundPage } from "../pages/NotFoundPage";

function RootRedirect() {
  const { session, isBootstrapping, authError, refreshSession } = useAuth();

  if (isBootstrapping) {
    return null;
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
    return <Navigate to="/login" replace />;
  }

  return <Navigate to={session.user.role === "admin" ? "/admin" : "/app"} replace />;
}

const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      {
        path: "/login",
        element: <LoginPage />,
      },
      {
        path: "/signup",
        element: <SignupPage />,
      },
      {
        path: "/reset-password",
        element: <ResetPasswordConfirmPage />,
      },
      {
        path: "/forbidden",
        element: <ForbiddenPage />,
      },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <RequireRole role="client" />,
        children: [
          {
            element: <AppLayout area="client" />,
            children: [
              {
                path: "/app",
                element: <ClientDashboardPage />,
              },
              {
                path: "/app/book",
                element: <BookingPage />,
              },
              {
                path: "/app/book/confirm/:bookingId",
                element: <BookingConfirmationPage />,
              },
            ],
          },
        ],
      },
      {
        element: <RequireRole role="admin" />,
        children: [
          {
            element: <AppLayout area="admin" />,
            children: [
              {
                path: "/admin",
                element: <AdminDashboardPage />,
              },
              {
                path: "/admin/schedule",
                element: <AdminSchedulePage />,
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: "/",
    element: <RootRedirect />,
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
