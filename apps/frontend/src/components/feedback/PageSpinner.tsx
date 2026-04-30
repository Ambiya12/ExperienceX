interface PageSpinnerProps {
  label?: string;
}

export function PageSpinner({ label = "Loading..." }: PageSpinnerProps) {
  return (
    <div className="page-state">
      <div className="spinner" aria-hidden="true" />
      <p className="state-label">{label}</p>
    </div>
  );
}
