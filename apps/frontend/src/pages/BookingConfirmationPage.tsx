import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { bookingsApi } from "../features/bookings/api";
import { formatDateTime } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

export function BookingConfirmationPage() {
  const params = useParams<{ bookingId: string }>();
  const bookingId = params.bookingId ?? "";

  const bookingQuery = useQuery({
    queryKey: queryKeys.booking(bookingId),
    queryFn: () => bookingsApi.getById(bookingId),
    enabled: Boolean(bookingId),
  });

  if (bookingQuery.isLoading) {
    return <PageSpinner label="Loading booking confirmation..." />;
  }

  if (bookingQuery.isError || !bookingQuery.data) {
    return <InlineError message="Unable to load booking details." actionLabel="Retry" onAction={() => void bookingQuery.refetch()} />;
  }

  const booking = bookingQuery.data;

  return (
    <div className="confirmation-shell">
      <section className="panel confirmation-panel stack-lg">
        <div className="confirmation-mark">Confirmed</div>

        <div className="stack-sm">
          <p className="meta-label">Booking confirmation</p>
          <h1 className="page-title">Booking confirmed</h1>
          <p className="page-copy">Your consultation has been scheduled. You can review it any time from your dashboard.</p>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <p className="meta-label">Date and time</p>
            <h2 className="card-title">{formatDateTime(booking.startsAt)}</h2>
          </div>
          <div className="summary-card">
            <p className="meta-label">Status</p>
            <StatusBadge tone={booking.status === "confirmed" ? "success" : "warning"}>{booking.status}</StatusBadge>
          </div>
          <div className="summary-card">
            <p className="meta-label">Booking reference</p>
            <h2 className="card-title confirmation-reference">{booking.id.slice(0, 8).toUpperCase()}</h2>
          </div>
        </div>

        {booking.reason ? (
          <div className="panel panel-muted panel-tight">
            <p className="meta-label">Consultation note</p>
            <p className="page-copy page-copy-small">{booking.reason}</p>
          </div>
        ) : null}

        <div className="panel panel-muted stack-sm confirmation-next-steps">
          <p className="meta-label">What happens next</p>
          <div className="trust-list-item">
            <span className="trust-list-dot" aria-hidden="true" />
            <p className="page-copy page-copy-small">Your booking is saved to your account and visible in the dashboard.</p>
          </div>
          <div className="trust-list-item">
            <span className="trust-list-dot" aria-hidden="true" />
            <p className="page-copy page-copy-small">Video consultation details will appear here as the appointment workflow completes.</p>
          </div>
          <div className="trust-list-item">
            <span className="trust-list-dot" aria-hidden="true" />
            <p className="page-copy page-copy-small">Use your dashboard if you need to review upcoming consultations later.</p>
          </div>
        </div>

        <div className="cluster">
          <Link className="button button-primary" to="/app">
            Go to dashboard
          </Link>
          <Link className="button button-secondary" to="/app/book">
            Book another slot
          </Link>
        </div>
      </section>
    </div>
  );
}
