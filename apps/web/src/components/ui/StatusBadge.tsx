interface StatusBadgeProps {
  tone: "muted" | "accent" | "success" | "warning" | "danger";
  children: string;
}

export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
