import { Link } from "react-router-dom";

export function ForbiddenPage() {
  return (
    <div className="page-state">
      <div className="panel stack-md">
        <p className="meta-label">Forbidden</p>
        <h1 className="page-title">You do not have access to this area</h1>
        <p className="page-copy">Your account is signed in, but it does not have permission to view this workspace.</p>
        <div className="cluster">
          <Link className="button button-primary" to="/app">
            Client dashboard
          </Link>
          <Link className="button button-secondary" to="/login">
            Return to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
