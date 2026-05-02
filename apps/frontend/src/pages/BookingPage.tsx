import { useEffect, useMemo, useState } from "react";
import { addDays, startOfDay } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import { EmptyState } from "../components/feedback/EmptyState";
import { InlineError } from "../components/feedback/InlineError";
import { PageSpinner } from "../components/feedback/PageSpinner";
import { availabilityApi } from "../features/availability/api";
import { bookingsApi } from "../features/bookings/api";
import { StatusBadge } from "../components/ui/StatusBadge";
import { useAuth } from "../features/auth/AuthProvider";
import { formatDateTime, formatTime, getDateKey, getRelativeDayLabel } from "../lib/format";
import { ApiError } from "../lib/api";
import { queryKeys } from "../lib/queryKeys";

function getBookingErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === "CONFLICT") {
      return "That time was just booked. Please choose another available slot.";
    }

    if (error.code === "VALIDATION_ERROR" || error.code === "BAD_REQUEST") {
      return "We could not confirm this booking. Please review your details and try again.";
    }
  }

  if (error instanceof Error && error.message === "Choose a time to continue.") {
    return "Choose a time to continue.";
  }

  return error instanceof Error ? error.message : "We could not confirm your booking right now.";
}

export function BookingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { csrfToken, session } = useAuth();
  const [selectedPractitionerId, setSelectedPractitionerId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{ startsAt: string; endsAt: string; timezone: string } | null>(null);
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const rangeStart = useMemo(() => startOfDay(new Date()), []);
  const rangeEnd = useMemo(() => addDays(rangeStart, 6), [rangeStart]);

  const practitionersQuery = useQuery({
    queryKey: queryKeys.practitioners,
    queryFn: availabilityApi.getPractitioners,
  });

  const practitionerId = selectedPractitionerId ?? practitionersQuery.data?.[0]?.id ?? null;

  const slotsQuery = useQuery({
    queryKey: queryKeys.bookingSlots(practitionerId, rangeStart.toISOString(), rangeEnd.toISOString()),
    queryFn: () => availabilityApi.getBookingSlots(practitionerId!, rangeStart.toISOString(), rangeEnd.toISOString()),
    enabled: Boolean(practitionerId),
    refetchInterval: 15_000,
  });

  const createBookingMutation = useMutation({
    mutationFn: () => {
      if (!selectedSlot || !practitionerId) {
        throw new Error("Choose a time to continue.");
      }

      return bookingsApi.create(
        {
          practitionerId,
          startsAt: selectedSlot.startsAt,
          endsAt: selectedSlot.endsAt,
          timezone: selectedSlot.timezone,
          ...(reason.trim() ? { reason: reason.trim() } : {}),
        },
        csrfToken,
      );
    },
    onSuccess: async (result) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.bookingsMe }),
        queryClient.invalidateQueries({ queryKey: queryKeys.bookingSlots(practitionerId, rangeStart.toISOString(), rangeEnd.toISOString()) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.adminBookings }),
      ]);

      navigate(`/app/book/confirm/${result.booking.id}`);
    },
    onError: (error) => {
      setErrorMessage(getBookingErrorMessage(error));
    },
  });

  const practitioners = practitionersQuery.data ?? [];
  const firstAvailablePractitioner = practitioners.find((practitioner) => practitioner.isAcceptingBookings) ?? practitioners[0];

  useEffect(() => {
    const firstPractitioner = firstAvailablePractitioner;

    if (!selectedPractitionerId && firstPractitioner) {
      setSelectedPractitionerId(firstPractitioner.id);
    }
  }, [firstAvailablePractitioner, selectedPractitionerId]);

  if (practitionersQuery.isLoading) {
    return <PageSpinner label="Loading availability..." />;
  }

  if (practitionersQuery.isError) {
    return <InlineError message="Unable to load practitioners." actionLabel="Retry" onAction={() => void practitionersQuery.refetch()} />;
  }

  const slots = slotsQuery.data ?? [];
  const selectedPractitioner = practitioners.find((item) => item.id === practitionerId) ?? null;
  const displayTimeZone = selectedPractitioner?.timezone ?? session?.user.timezone;
  const selectedSlotLabel = selectedSlot ? formatDateTime(selectedSlot.startsAt, displayTimeZone) : null;
  const mobileCtaLabel = selectedSlot ? `Reserve ${formatTime(selectedSlot.startsAt, displayTimeZone)}` : "Select a time to continue";
  const groupedSlots = slots.reduce<Record<string, typeof slots>>((groups, slot) => {
    const key = getDateKey(slot.startsAt, selectedPractitioner?.timezone);
    const current = groups[key] ?? [];
    current.push(slot);
    groups[key] = current;
    return groups;
  }, {});

  return (
    <div className="stack-xl">
      <section className="split-panel panel">
        <div className="stack-md">
          <p className="meta-label">Availability and booking</p>
          <h1 className="page-title">Choose a consultation time</h1>
          <p className="page-copy">Choose a time that works for you. We&apos;ll check availability again before your booking is finalized.</p>
          <div className="cluster booking-trust-row">
            <span className="trust-pill">Secure booking</span>
            <span className="trust-pill">Timezone clearly shown</span>
            <span className="trust-pill">Saved to your account</span>
          </div>
        </div>

        <div className="panel panel-muted stack-sm booking-account-panel">
          <p className="meta-label">Booking as</p>
          <h2 className="card-title">{session?.user.email}</h2>
          <p className="page-copy page-copy-small">Times shown in {displayTimeZone ?? session?.user.timezone}.</p>
          <p className="page-copy page-copy-small">Your confirmed booking will appear in your dashboard immediately.</p>
        </div>
      </section>

      <section className="content-grid booking-grid">
        <div className="panel stack-lg">
          <div className="section-header">
            <div>
              <p className="meta-label">Step 1</p>
              <h2 className="section-title">Choose a practitioner</h2>
              <p className="page-copy page-copy-small">Pick the practitioner whose schedule you want to review.</p>
            </div>
          </div>

          <div className="cluster practitioner-scroll-row" role="radiogroup" aria-label="Choose a practitioner">
            {practitioners.map((practitioner) => (
              <button
                key={practitioner.id}
                type="button"
                className={`selection-chip${practitionerId === practitioner.id ? " is-active" : ""}`}
                aria-pressed={practitionerId === practitioner.id}
                disabled={!practitioner.isAcceptingBookings}
                onClick={() => {
                  setSelectedPractitionerId(practitioner.id);
                  setSelectedSlot(null);
                  setErrorMessage(null);
                }}
                >
                  <span className="selection-chip__title">{practitioner.displayName}</span>
                  <small>Consultation schedule</small>
                  <small>{practitioner.timezone}</small>
                  {!practitioner.isAcceptingBookings ? <small>Bookings paused</small> : null}
                </button>
              ))}
          </div>

          <div className="section-header">
            <div>
              <p className="meta-label">Step 2</p>
              <h2 className="section-title">Choose a time</h2>
              <p className="page-copy page-copy-small">Only times that are currently open are shown here.</p>
            </div>
            {slotsQuery.isFetching && !slotsQuery.isLoading ? <StatusBadge tone="muted">Refreshing</StatusBadge> : null}
          </div>

          {slotsQuery.isLoading ? (
            <PageSpinner label="Refreshing slots..." />
          ) : slotsQuery.isError ? (
            <InlineError message="Unable to load bookable slots." actionLabel="Retry" onAction={() => void slotsQuery.refetch()} />
          ) : Object.keys(groupedSlots).length === 0 ? (
            <EmptyState
              title={selectedPractitioner && !selectedPractitioner.isAcceptingBookings ? "Bookings are paused" : "No times available"}
              description={
                selectedPractitioner && !selectedPractitioner.isAcceptingBookings
                  ? "This practitioner is not accepting new bookings right now. Choose another practitioner or check back later."
                  : "There are no open consultation times in this range right now. Try another practitioner or check back shortly."
              }
            />
          ) : (
            <div className="stack-lg">
              {Object.entries(groupedSlots).map(([day, slots]) => (
                <section key={day} className="stack-sm">
                  <div className="slot-day-header">
                    <h3 className="subsection-title">{slots[0] ? getRelativeDayLabel(slots[0].startsAt, selectedPractitioner?.timezone) : day}</h3>
                    <p className="page-copy page-copy-small">{slots.length} available</p>
                  </div>
                  <div className="slot-grid">
                    {slots.map((slot) => {
                      const isSelected = selectedSlot?.startsAt === slot.startsAt;

                      return (
                        <button
                          key={slot.startsAt}
                          type="button"
                          className={`slot-button${isSelected ? " is-active" : ""}`}
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedSlot(slot);
                            setErrorMessage(null);
                          }}
                        >
                          <span className="slot-button__time">{formatTime(slot.startsAt, selectedPractitioner?.timezone)}</span>
                          <small>{slot.timezone}</small>
                          {isSelected ? <span className="slot-button__check">Selected</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        <aside className="panel stack-md sticky-summary">
          <div>
            <p className="meta-label">Step 3</p>
            <h2 className="section-title">Review and confirm</h2>
            <p className="page-copy page-copy-small">Review the selected time and add any optional context for the practice.</p>
          </div>

          <div className="summary-card booking-summary-card">
            <div className="booking-summary-lead">
              <p className="meta-label">Selected time</p>
              <h3 className="booking-summary-time">{selectedSlotLabel ?? "Choose a time"}</h3>
              <p className="page-copy page-copy-small">{selectedSlot ? "Availability is checked again before your booking is confirmed." : "Select an available time to unlock the confirmation step."}</p>
            </div>
            <div>
              <p className="meta-label">Practitioner</p>
              <p className="meta-value">{selectedPractitioner?.displayName ?? "Not selected"}</p>
            </div>
            <div>
              <p className="meta-label">Timezone</p>
              <p className="meta-value">{selectedSlot?.timezone ?? session?.user.timezone ?? "Not selected"}</p>
            </div>
          </div>

          <label className="field">
            <span className="field-label">Additional notes (optional)</span>
            <textarea
              className="textarea"
              rows={5}
              placeholder="Add brief context only if it would help the practitioner prepare"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              aria-describedby="booking-note-help"
            />
            <span id="booking-note-help" className="field-help">This is optional. If you leave it blank, your booking can still be confirmed.</span>
          </label>

          {errorMessage ? <div className="inline-feedback inline-feedback-error" role="alert" aria-live="polite">{errorMessage}</div> : null}

          <div className="booking-trust-list panel panel-muted panel-tight">
            <div className="trust-list-item">
              <span className="trust-list-dot" aria-hidden="true" />
              <p className="page-copy page-copy-small">Your booking is saved to your account once confirmed.</p>
            </div>
            <div className="trust-list-item">
              <span className="trust-list-dot" aria-hidden="true" />
              <p className="page-copy page-copy-small">You will review the confirmed time again on the next screen.</p>
            </div>
          </div>

          <button
            type="button"
            className="button button-primary button-block"
            onClick={() => void createBookingMutation.mutateAsync()}
            disabled={!selectedSlot || createBookingMutation.isPending}
          >
            {createBookingMutation.isPending ? "Reserving your time..." : selectedSlot ? "Reserve this time" : "Select a time to continue"}
          </button>
        </aside>
      </section>

      <div className={`mobile-booking-bar${selectedSlot ? " is-visible" : ""}`}>
        <div>
          <p className="meta-label">Selected time</p>
          <p className="mobile-booking-bar__time">{selectedSlotLabel ?? "Choose a slot"}</p>
        </div>
        <button
          type="button"
          className="button button-primary"
          onClick={() => void createBookingMutation.mutateAsync()}
          disabled={!selectedSlot || createBookingMutation.isPending}
        >
          {createBookingMutation.isPending ? "Reserving..." : mobileCtaLabel}
        </button>
      </div>
    </div>
  );
}
