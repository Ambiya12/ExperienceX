import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { adminApi } from "../features/admin/api";
import { useAuth } from "../features/auth/AuthProvider";
import { bookingsApi } from "../features/bookings/api";
import { formatDateTime } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

export function AdminDashboardPage() {
  const queryClient = useQueryClient();
  const { csrfToken } = useAuth();
  const bookingsQuery = useQuery({
    queryKey: queryKeys.adminBookings,
    queryFn: bookingsApi.getAdminBookings,
  });

  const auditQuery = useQuery({
    queryKey: queryKeys.audit,
    queryFn: adminApi.getAuditLogs,
  });

  const updateBookingMutation = useMutation({
    mutationFn: ({ bookingId, status }: { bookingId: string; status: "confirmed" | "cancelled" }) =>
      bookingsApi.updateAdminBooking(
        bookingId,
        {
          status,
          cancellationReason: status === "cancelled" ? "Cancelled by admin" : null,
        },
        csrfToken,
      ),
    onSuccess: async (_, { bookingId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.adminBookings }),
        queryClient.invalidateQueries({ queryKey: queryKeys.booking(bookingId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.bookingsMe }),
        queryClient.invalidateQueries({ queryKey: queryKeys.audit }),
      ]);
    },
  });

  if (bookingsQuery.isLoading || auditQuery.isLoading) {
    return <PageSpinner label="Loading admin dashboard..." />;
  }

  if (bookingsQuery.isError || auditQuery.isError) {
    return <InlineError message="Unable to load admin data." actionLabel="Retry" onAction={() => {
      void bookingsQuery.refetch();
      void auditQuery.refetch();
    }} />;
  }

  const bookings = bookingsQuery.data ?? [];
  const auditEvents = auditQuery.data ?? [];
  const confirmedCount = bookings.filter((booking) => booking.status === "confirmed").length;
  const cancelledCount = bookings.filter((booking) => booking.status === "cancelled").length;

  return (
    <div className="stack-xl">
      <section className="cluster stat-strip">
        <article className="stat-card panel">
          <p className="meta-label">Confirmed consultations</p>
          <h2 className="stat-value">{confirmedCount}</h2>
        </article>
        <article className="stat-card panel">
          <p className="meta-label">Cancelled consultations</p>
          <h2 className="stat-value">{cancelledCount}</h2>
        </article>
        <article className="stat-card panel">
          <p className="meta-label">Audit events</p>
          <h2 className="stat-value">{auditEvents.length}</h2>
        </article>
      </section>

      <section className="content-grid">
        <div className="panel stack-md">
          <div className="section-header">
            <div>
              <p className="meta-label">Operations</p>
              <h1 className="section-title">Recent bookings</h1>
            </div>
            <Link className="button button-secondary" to="/admin/schedule">
              Open schedule editor
            </Link>
          </div>

          <div className="table-list">
            {bookings.length === 0 ? (
              <p className="page-copy page-copy-small">No bookings yet.</p>
            ) : (
              bookings.map((booking) => (
                <article key={booking.id} className="table-row">
                  <div>
                    <h3 className="card-title">{formatDateTime(booking.startsAt)}</h3>
                    <p className="page-copy page-copy-small">Client ID: {booking.clientUserId}</p>
                    {booking.cancellationReason ? <p className="page-copy page-copy-small">Reason: {booking.cancellationReason}</p> : null}
                  </div>
                  <div className="cluster">
                    <StatusBadge tone={booking.status === "confirmed" ? "success" : booking.status === "cancelled" ? "warning" : "muted"}>{booking.status}</StatusBadge>
                    {booking.status !== "cancelled" ? (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void updateBookingMutation.mutateAsync({ bookingId: booking.id, status: "cancelled" })}
                        disabled={updateBookingMutation.isPending}
                      >
                        {updateBookingMutation.isPending && updateBookingMutation.variables?.bookingId === booking.id ? "Updating..." : "Cancel"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button button-secondary"
                        onClick={() => void updateBookingMutation.mutateAsync({ bookingId: booking.id, status: "confirmed" })}
                        disabled={updateBookingMutation.isPending}
                      >
                        {updateBookingMutation.isPending && updateBookingMutation.variables?.bookingId === booking.id ? "Updating..." : "Restore"}
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>

        <div className="panel stack-md">
          <div className="section-header">
            <div>
              <p className="meta-label">Audit trail</p>
              <h2 className="section-title">Latest actions</h2>
            </div>
          </div>

          <div className="list-grid">
            {auditEvents.slice(0, 8).map((event) => (
              <article key={event.id} className="list-card compact">
                <div className="list-card__header">
                  <h3 className="card-title">{event.action}</h3>
                  <StatusBadge tone="muted">{event.entityType}</StatusBadge>
                </div>
                <p className="page-copy page-copy-small">{formatDateTime(event.occurredAt)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
