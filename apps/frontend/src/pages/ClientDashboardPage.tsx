import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { EmptyState } from "../components/feedback/EmptyState";
import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { authApi } from "../features/auth/api";
import { bookingsApi } from "../features/bookings/api";
import { useAuth } from "../features/auth/AuthProvider";
import { ApiError } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { queryKeys } from "../lib/queryKeys";

export function ClientDashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session, csrfToken } = useAuth();
  const [activeBookingId, setActiveBookingId] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState({
    firstName: session?.user.firstName ?? "",
    lastName: session?.user.lastName ?? "",
    timezone: session?.user.timezone ?? "UTC",
  });
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: queryKeys.bookingsMe,
    queryFn: bookingsApi.getMine,
  });

  const cancelBookingMutation = useMutation({
    mutationFn: (bookingId: string) => bookingsApi.cancel(bookingId, undefined, csrfToken),
    onSuccess: async (_, bookingId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.bookingsMe }),
        queryClient.invalidateQueries({ queryKey: queryKeys.booking(bookingId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.meetingAccess(bookingId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.adminBookings }),
      ]);
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: () =>
      authApi.updateProfile(
        {
          firstName: profileForm.firstName.trim() || null,
          lastName: profileForm.lastName.trim() || null,
          timezone: profileForm.timezone.trim(),
        },
        csrfToken,
      ),
    onSuccess: async (result) => {
      setProfileFeedback("Profile updated.");
      queryClient.setQueryData(queryKeys.session, { user: result.user });
      await queryClient.invalidateQueries({ queryKey: queryKeys.session });
    },
    onError: (error) => {
      setProfileFeedback(error instanceof ApiError ? error.message : "Unable to update your profile right now.");
    },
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
  const activeBooking = useMemo(
    () => bookings.find((booking) => booking.id === activeBookingId) ?? nextBooking,
    [activeBookingId, bookings, nextBooking],
  );
  const selectedBookingId = activeBooking?.id ?? "";

  const meetingAccessQuery = useQuery({
    queryKey: queryKeys.meetingAccess(selectedBookingId),
    queryFn: () => bookingsApi.getMeetingAccess(selectedBookingId),
    enabled: Boolean(selectedBookingId),
    retry: false,
  });

  useEffect(() => {
    setProfileForm({
      firstName: session?.user.firstName ?? "",
      lastName: session?.user.lastName ?? "",
      timezone: session?.user.timezone ?? "UTC",
    });
  }, [session?.user.firstName, session?.user.lastName, session?.user.timezone]);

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
              <h2 className="card-title">{formatDateTime(nextBooking.startsAt, nextBooking.timezone)}</h2>
              <div className="cluster">
                <StatusBadge tone="success">{nextBooking.status}</StatusBadge>
                <span className="pill">Video consultation</span>
              </div>
              <p className="page-copy page-copy-small">Review meeting access and manage the booking from the details panel below.</p>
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
                      <h3 className="card-title">{formatDateTime(booking.startsAt, booking.timezone)}</h3>
                      <p className="page-copy page-copy-small">Practitioner consultation</p>
                    </div>
                    <StatusBadge tone={booking.status === "confirmed" ? "success" : "muted"}>{booking.status}</StatusBadge>
                  </div>
                  <div className="cluster">
                    <button type="button" className="button button-secondary" onClick={() => setActiveBookingId(booking.id)}>
                      Show in panel
                    </button>
                    <button type="button" className="button button-secondary" onClick={() => navigate(`/app/book/confirm/${booking.id}`)}>
                      View details
                    </button>
                    <button
                      type="button"
                      className="button button-secondary"
                      onClick={() => void cancelBookingMutation.mutateAsync(booking.id)}
                      disabled={cancelBookingMutation.isPending}
                    >
                      {cancelBookingMutation.isPending ? "Cancelling..." : "Cancel"}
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
            <form
              className="stack-sm"
              onSubmit={(event) => {
                event.preventDefault();
                setProfileFeedback(null);
                void updateProfileMutation.mutateAsync();
              }}
            >
              <div className="form-grid">
                <label className="field">
                  <span className="field-label">First name</span>
                  <input
                    className="input"
                    value={profileForm.firstName}
                    onChange={(event) => setProfileForm((current) => ({ ...current, firstName: event.target.value }))}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Last name</span>
                  <input
                    className="input"
                    value={profileForm.lastName}
                    onChange={(event) => setProfileForm((current) => ({ ...current, lastName: event.target.value }))}
                  />
                </label>
              </div>
              <label className="field">
                <span className="field-label">Timezone</span>
                <input
                  className="input"
                  value={profileForm.timezone}
                  onChange={(event) => setProfileForm((current) => ({ ...current, timezone: event.target.value }))}
                />
              </label>
              {profileFeedback ? <div className={`inline-feedback${updateProfileMutation.isError ? " inline-feedback-error" : ""}`}>{profileFeedback}</div> : null}
              <button type="submit" className="button button-secondary" disabled={updateProfileMutation.isPending}>
                {updateProfileMutation.isPending ? "Saving..." : "Save profile"}
              </button>
            </form>
          </section>

          <section className="panel stack-sm">
            <p className="meta-label">Booking details</p>
            <h2 className="section-title">Selected consultation</h2>
            {activeBooking ? (
              <>
                <p className="page-copy page-copy-small">{formatDateTime(activeBooking.startsAt, activeBooking.timezone)}</p>
                <p className="page-copy page-copy-small">Status: {activeBooking.status}</p>
                {meetingAccessQuery.data?.joinUrl ? (
                  <a className="button button-primary" href={meetingAccessQuery.data.joinUrl} target="_blank" rel="noreferrer">
                    Open meeting link
                  </a>
                ) : meetingAccessQuery.isError ? (
                  <p className="page-copy page-copy-small">Meeting access is not available for this booking yet.</p>
                ) : (
                  <p className="page-copy page-copy-small">Meeting access is not ready yet for this booking.</p>
                )}
              </>
            ) : (
              <p className="page-copy page-copy-small">Choose a booking to review meeting access and actions.</p>
            )}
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
