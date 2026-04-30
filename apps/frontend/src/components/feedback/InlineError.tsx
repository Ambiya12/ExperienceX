interface InlineErrorProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function InlineError({ message, actionLabel, onAction }: InlineErrorProps) {
  return (
    <div className="panel inline-feedback inline-feedback-error" role="alert" aria-live="polite">
      <p>{message}</p>
      {actionLabel && onAction ? (
        <button type="button" className="button button-secondary" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
