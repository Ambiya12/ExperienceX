import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";

import { useAuth } from "../../features/auth/AuthProvider";

interface AppLayoutProps {
  area: "client" | "admin";
}

export function AppLayout({ area }: AppLayoutProps) {
  const navigate = useNavigate();
  const { session, logout, logoutAll, isLoggingOut } = useAuth();

  const navItems =
    area === "admin"
      ? [
          { to: "/admin", label: "Dashboard" },
          { to: "/admin/schedule", label: "Schedule" },
        ]
      : [
          { to: "/app", label: "Dashboard" },
          { to: "/app/book", label: "Book" },
        ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to={area === "admin" ? "/admin" : "/app"} className="brand-block">
          <span className="brand-mark">AP</span>
          <div>
            <p className="brand-eyebrow">Practice Portal</p>
            <h1 className="brand-title">Appointment</h1>
          </div>
        </Link>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/app" || item.to === "/admin"}
              className={({ isActive }) => `nav-link${isActive ? " is-active" : ""}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer panel panel-tight">
          <p className="meta-label">Signed in as</p>
          <p className="meta-value">{session?.user.email}</p>
          <p className="page-copy page-copy-small">Timezone: {session?.user.timezone}</p>
          <button
            type="button"
            className="button button-secondary button-block"
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? "Signing out..." : "Sign out"}
          </button>
          <button
            type="button"
            className="button button-secondary button-block"
            onClick={async () => {
              await logoutAll();
              navigate("/login", { replace: true });
            }}
            disabled={isLoggingOut}
          >
            {isLoggingOut ? "Ending sessions..." : "Sign out all sessions"}
          </button>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div>
            <p className="meta-label">{area === "admin" ? "Admin operations" : "Client workspace"}</p>
            <h2 className="topbar-title">{session?.user.firstName ? `${session.user.firstName}'s workspace` : "Booking workspace"}</h2>
          </div>

          <div className="user-chip">
            <span className={`badge ${area === "admin" ? "badge-accent" : "badge-muted"}`}>{session?.user.role}</span>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
