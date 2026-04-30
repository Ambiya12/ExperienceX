import { Outlet } from "react-router-dom";

export function PublicLayout() {
  return (
    <div className="auth-shell">
      <div className="auth-panel-wrap">
        <Outlet />
      </div>
    </div>
  );
}
