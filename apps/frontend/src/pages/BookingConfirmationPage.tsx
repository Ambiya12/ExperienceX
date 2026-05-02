import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";

import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { bookingsApi } from "../features/bookings/api";
import { useAuth } from "../features/auth/AuthProvider";
import { ApiError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

export function BookingConfirmationPage() {
  const params = useParams<{ bookingId: string }>();
  const bookingId = params.bookingId ?? "";
  const queryClient = useQueryClient();
  const { csrfToken } = useAuth();

  const bookingQuery = useQuery({
    queryKey: queryKeys.booking(bookingId),
    queryFn: () => bookingsApi.getById(bookingId),
    enabled: Boolean(bookingId),
  });

  const meetingAccessQuery = useQuery({
    queryKey: queryKeys.meetingAccess(bookingId),
    queryFn: () => bookingsApi.getMeetingAccess(bookingId),
    enabled: Boolean(bookingId),
    retry: false,
  });

  const cancelBookingMutation = useMutation({
    mutationFn: () => bookingsApi.cancel(bookingId, undefined, csrfToken),
    onSuccess: async (updatedBooking) => {
      queryClient.setQueryData(queryKeys.booking(bookingId), updatedBooking);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.bookingsMe }),
        queryClient.invalidateQueries({ queryKey: queryKeys.adminBookings }),
        queryClient.invalidateQueries({ queryKey: queryKeys.meetingAccess(bookingId) }),
      ]);
    },
  });

  if (bookingQuery.isLoading) {
    return <PageSpinner label="Loading booking confirmation..." />;
  }

  if (bookingQuery.isError || !bookingQuery.data) {
    return <InlineError message="Unable to load booking details." actionLabel="Retry" onAction={() => void bookingQuery.refetch()} />;
  }

  const booking = bookingQuery.data;
  const meetingAccess = meetingAccessQuery.data ?? null;
  const canCancel = booking.status === "confirmed";
  const meetingAccessError = meetingAccessQuery.error instanceof ApiError ? meetingAccessQuery.error : null;
  const statusTone = booking.status === "confirmed" ? "success" : booking.status === "cancelled" ? "warning" : "muted";
  const confirmationTitle = booking.status === "cancelled" ? "Booking cancelled" : "Booking confirmed";
  const confirmationCopy =
    booking.status === "cancelled"
      ? "This consultation has been cancelled. You can book another time whenever you are ready."
      : "Your consultation has been scheduled. You can review it any time from your dashboard.";
  const meetingAccessMessage =
    booking.status === "cancelled"
      ? "Meeting access has been revoked because this booking is cancelled."
      : meetingAccessError?.status === 404
        ? "Meeting access is not ready yet. Refresh this page closer to the consultation time."
        : meetingAccessQuery.isError
          ? "Unable to load meeting access right now. Please try again shortly."
          : "Meeting access is not ready yet. Refresh this page closer to the consultation time.";

  return (
    <div className="confirmation-shell">
      <section className="panel confirmation-panel stack-lg">
        <div className={`confirmation-mark${booking.status === "cancelled" ? " is-warning" : ""}`}>{booking.status === "cancelled" ? "Cancelled" : "Confirmed"}</div>

        <div className="stack-sm">
          <p className="meta-label">Booking confirmation</p>
          <h1 className="page-title">{confirmationTitle}</h1>
          <p className="page-copy">{confirmationCopy}</p>
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <p className="meta-label">Date and time</p>
            <h2 className="card-title">{formatDateTime(booking.startsAt, booking.timezone)}</h2>
          </div>
          <div className="summary-card">
            <p className="meta-label">Status</p>
            <StatusBadge tone={statusTone}>{booking.status}</StatusBadge>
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

        <div className="panel panel-muted stack-sm">
          <p className="meta-label">Meeting access</p>
          {meetingAccess ? (
            <>
              <div className="cluster">
                <StatusBadge tone={meetingAccess.status === "ready" ? "success" : "warning"}>{meetingAccess.status}</StatusBadge>
                <span className="pill">{meetingAccess.provider}</span>
              </div>
              {meetingAccess.joinUrl ? (
                <a className="button button-primary" href={meetingAccess.joinUrl} target="_blank" rel="noreferrer">
                  Open meeting link
                </a>
              ) : null}
              {meetingAccess.expiresAt ? <p className="page-copy page-copy-small">Meeting access expires {formatDateTime(meetingAccess.expiresAt, booking.timezone)}.</p> : null}
            </>
          ) : (
            <p className="page-copy page-copy-small">{meetingAccessMessage}</p>
          )}
        </div>

        <div className="panel panel-muted stack-sm confirmation-next-steps">
          <p className="meta-label">What happens next</p>
          <div className="trust-list-item">
            <span className="trust-list-dot" aria-hidden="true" />
            <p className="page-copy page-copy-small">Your booking is saved to your account and visible in the dashboard.</p>
          </div>
          <div className="trust-list-item">
            <span className="trust-list-dot" aria-hidden="true" />
            <p className="page-copy page-copy-small">Use the meeting access section above once the session is ready.</p>
          </div>
          <div className="trust-list-item">
            <span className="trust-list-dot" aria-hidden="true" />
            <p className="page-copy page-copy-small">Use your dashboard if you need to review upcoming consultations later.</p>
          </div>
        </div>

        <div className="cluster">
          {canCancel ? (
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void cancelBookingMutation.mutateAsync()}
              disabled={cancelBookingMutation.isPending}
            >
              {cancelBookingMutation.isPending ? "Cancelling..." : "Cancel booking"}
            </button>
          ) : null}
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
