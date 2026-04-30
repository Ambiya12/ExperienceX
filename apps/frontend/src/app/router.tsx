import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";

import { AppLayout } from "./layouts/AppLayout";
import { PublicLayout } from "./layouts/PublicLayout";
import { RequireAuth } from "../features/auth/RequireAuth";
import { RequireRole } from "../features/auth/RequireRole";
import { LoginPage } from "../pages/LoginPage";
import { ClientDashboardPage } from "../pages/ClientDashboardPage";
import { BookingPage } from "../pages/BookingPage";
import { BookingConfirmationPage } from "../pages/BookingConfirmationPage";
import { AdminDashboardPage } from "../pages/AdminDashboardPage";
import { AdminSchedulePage } from "../pages/AdminSchedulePage";
import { NotFoundPage } from "../pages/NotFoundPage";

const router = createBrowserRouter([
  {
    element: <PublicLayout />,
    children: [
      {
        path: "/login",
        element: <LoginPage />,
      },
    ],
  },
  {
    element: <RequireAuth />,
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
    element: <Navigate to="/app" replace />,
  },
  {
    path: "*",
    element: <NotFoundPage />,
  },
]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
