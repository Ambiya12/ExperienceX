import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <div className="page-state">
      <div className="panel stack-md">
        <p className="meta-label">Not found</p>
        <h1 className="page-title">That page is not available</h1>
        <p className="page-copy">Return to the appropriate workspace and continue from there.</p>
        <div className="cluster">
          <Link className="button button-primary" to="/app">
            Client dashboard
          </Link>
          <Link className="button button-secondary" to="/admin">
            Admin dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
