import { randomUUID } from "node:crypto";

import { badRequest, conflict, forbidden, notFound } from "../../shared/errors.js";
import type { BookingRecord, UserRole } from "../../shared/models.js";
import { store } from "../../shared/store.js";
import { recordAuditEvent } from "../audit/service.js";
import { getPractitioner, listBookingSlots } from "../availability/service.js";
import { expireVideoSessionForCancelledBooking, getVideoSessionForBooking, provisionVideoSessionForConfirmedBooking } from "../video/service.js";

export function listBookingsForUser(input: { userId: string; role: UserRole }): BookingRecord[] {
  const bookings = Array.from(store.bookings.values())
    .filter((booking) => (input.role === "admin" ? true : booking.clientUserId === input.userId))
    .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime());

  return bookings;
}

export function getBookingByIdOrThrow(bookingId: string): BookingRecord {
  const booking = store.bookings.get(bookingId);

  if (!booking) {
    throw notFound("Booking not found");
  }

  return booking;
}

export function getBookingVideoSummary(bookingId: string) {
  const videoSession = getVideoSessionForBooking(bookingId);

  if (!videoSession) {
    return null;
  }

  return {
    provider: videoSession.provider,
    status: videoSession.status,
    providerMeetingId: videoSession.providerMeetingId,
    expiresAt: videoSession.expiresAt,
    revocationStatus: videoSession.revocationStatus,
  };
}

export function assertBookingAccess(input: { booking: BookingRecord; userId: string; role: UserRole }): void {
  if (input.role === "admin") {
    return;
  }

  if (input.booking.clientUserId !== input.userId) {
    throw forbidden();
  }
}

export function createBooking(input: {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  reason?: string | undefined;
  actorUserId: string;
}): Promise<{ booking: BookingRecord; videoSessionId: string | null }> {
  const practitioner = getPractitioner(input.practitionerId);

  if (!practitioner.isAcceptingBookings) {
    throw badRequest("Practitioner is not accepting bookings");
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);

  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
    throw badRequest("Invalid booking time range");
  }

  const availableSlots = listBookingSlots({
    practitionerId: input.practitionerId,
    from: input.startsAt,
    to: input.endsAt,
  });
  const isAvailable = availableSlots.some((slot) => slot.startsAt === startsAt.toISOString() && slot.endsAt === endsAt.toISOString());

  if (!isAvailable) {
    throw conflict("The selected slot is no longer available");
  }

  const overlaps = Array.from(store.bookings.values()).some(
    (booking) =>
      booking.practitionerId === input.practitionerId &&
      booking.status === "confirmed" &&
      startsAt < booking.endsAt &&
      endsAt > booking.startsAt,
  );

  if (overlaps) {
    throw conflict("The selected slot is no longer available");
  }

  const now = new Date();
  const booking: BookingRecord = {
    id: randomUUID(),
    practitionerId: input.practitionerId,
    clientUserId: input.actorUserId,
    status: "confirmed",
    startsAt,
    endsAt,
    timezone: input.timezone,
    reason: input.reason?.trim() || null,
    bookedByUserId: input.actorUserId,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: now,
    updatedAt: now,
  };

  store.bookings.set(booking.id, booking);

  recordAuditEvent({
    actorUserId: input.actorUserId,
    action: "bookings.created",
    entityType: "booking",
    entityId: booking.id,
    metadata: { practitionerId: booking.practitionerId },
  });

  return provisionVideoSessionForConfirmedBooking(booking)
    .then((videoSession) => ({
      booking,
      videoSessionId: videoSession.id,
    }))
    .catch(() => ({
      booking,
      videoSessionId: null,
    }));
}

export async function cancelBooking(input: {
  bookingId: string;
  actorUserId: string;
  actorRole: UserRole;
  reason?: string | undefined;
}): Promise<BookingRecord> {
  const booking = getBookingByIdOrThrow(input.bookingId);
  assertBookingAccess({ booking, userId: input.actorUserId, role: input.actorRole });

  if (booking.status === "cancelled") {
    return booking;
  }

  booking.status = "cancelled";
  booking.cancelledAt = new Date();
  booking.cancellationReason = input.reason?.trim() || null;
  booking.updatedAt = new Date();

  recordAuditEvent({
    actorUserId: input.actorUserId,
    action: "bookings.cancelled",
    entityType: "booking",
    entityId: booking.id,
  });

  await expireVideoSessionForCancelledBooking(booking);

  return booking;
}
