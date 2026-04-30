import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { EmptyState } from "../components/feedback/EmptyState";
import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { bookingsApi } from "../features/bookings/api";
import { useAuth } from "../features/auth/AuthProvider";
import { formatDateTime } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

export function ClientDashboardPage() {
  const navigate = useNavigate();
  const { session } = useAuth();

  const bookingsQuery = useQuery({
    queryKey: queryKeys.bookingsMe,
    queryFn: bookingsApi.getMine,
  });

  if (bookingsQuery.isLoading) {
    return <PageSpinner label="Loading dashboard..." />;
  }

  if (bookingsQuery.isError) {
    return <InlineError message="Unable to load your bookings." actionLabel="Retry" onAction={() => void bookingsQuery.refetch()} />;
  }

  const bookings = bookingsQuery.data ?? [];
  const upcoming = bookings.filter((booking) => booking.status === "confirmed");
  const nextBooking = upcoming[0] ?? null;

  return (
    <div className="stack-xl">
      <section className="hero-panel panel split-panel">
        <div className="stack-md">
          <p className="meta-label">Client dashboard</p>
          <h1 className="page-title">Welcome back{session?.user.firstName ? `, ${session.user.firstName}` : ""}</h1>
          <p className="page-copy">Review your upcoming consultations, keep track of meeting details, and book additional availability when needed.</p>
          <div className="cluster">
            <button type="button" className="button button-primary" onClick={() => navigate("/app/book")}>Book consultation</button>
            <button type="button" className="button button-secondary" onClick={() => navigate("/app/book")}>View availability</button>
          </div>
        </div>

        <div className="panel panel-muted stack-sm">
          <p className="meta-label">Next consultation</p>
          {nextBooking ? (
            <>
              <h2 className="card-title">{formatDateTime(nextBooking.startsAt)}</h2>
              <div className="cluster">
                <StatusBadge tone="success">{nextBooking.status}</StatusBadge>
                <span className="pill">Video consultation</span>
              </div>
              <p className="page-copy page-copy-small">A secure join link will be ready on your confirmation page after booking.</p>
            </>
          ) : (
            <>
              <h2 className="card-title">No upcoming consultation</h2>
              <p className="page-copy page-copy-small">Choose a time that fits your schedule and confirm a new video appointment.</p>
            </>
          )}
        </div>
      </section>

      <section className="content-grid">
        <div className="panel stack-md">
          <div className="section-header">
            <div>
              <p className="meta-label">Appointments</p>
              <h2 className="section-title">Upcoming bookings</h2>
            </div>
          </div>

          {upcoming.length === 0 ? (
            <EmptyState
              title="No bookings yet"
              description="When you confirm a consultation, it will appear here with its scheduled time and status."
              actionLabel="Book now"
              onAction={() => navigate("/app/book")}
            />
          ) : (
            <div className="list-grid">
              {upcoming.map((booking) => (
                <article key={booking.id} className="list-card">
                  <div className="list-card__header">
                    <div>
                      <h3 className="card-title">{formatDateTime(booking.startsAt)}</h3>
                      <p className="page-copy page-copy-small">Practitioner consultation</p>
                    </div>
                    <StatusBadge tone={booking.status === "confirmed" ? "success" : "muted"}>{booking.status}</StatusBadge>
                  </div>
                  <div className="cluster">
                    <button type="button" className="button button-secondary" onClick={() => navigate(`/app/book/confirm/${booking.id}`)}>
                      View details
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="stack-lg">
          <section className="panel stack-sm">
            <p className="meta-label">Profile</p>
            <h2 className="section-title">Your account</h2>
            <p className="page-copy page-copy-small">{session?.user.email}</p>
            <p className="page-copy page-copy-small">Timezone: {session?.user.timezone}</p>
          </section>

          <section className="panel stack-sm">
            <p className="meta-label">Practice guidance</p>
            <h2 className="section-title">Booking support</h2>
            <p className="page-copy page-copy-small">Need to change a consultation time? Use the booking flow to find a new slot, then contact the practice if the change window has passed.</p>
          </section>
        </div>
      </section>
    </div>
  );
}
