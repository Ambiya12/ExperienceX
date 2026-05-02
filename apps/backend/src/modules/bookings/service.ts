import { createHash } from "node:crypto";

import { Prisma } from "@prisma/client";

import { badRequest, conflict, forbidden, notFound } from "../../shared/errors.js";
import type { BookingRecord, UserRole } from "../../shared/models.js";
import { prisma } from "../../plugins/prisma.js";
import { recordAuditEvent } from "../audit/service.js";
import { getPractitioner, listBookingSlots } from "../availability/service.js";
import { expireVideoSessionForCancelledBooking, getVideoSessionForBooking, provisionVideoSessionForConfirmedBooking } from "../video/service.js";

function toBookingRecord(booking: {
  id: string;
  practitionerId: string;
  clientUserId: string;
  status: BookingRecord["status"];
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  reason: string | null;
  bookedByUserId: string;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}): BookingRecord {
  return {
    id: booking.id,
    practitionerId: booking.practitionerId,
    clientUserId: booking.clientUserId,
    status: booking.status,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    timezone: booking.timezone,
    reason: booking.reason,
    bookedByUserId: booking.bookedByUserId,
    cancelledAt: booking.cancelledAt,
    cancellationReason: booking.cancellationReason,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

function hashRequest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeBookingPayload(input: {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  reason?: string | undefined;
}) {
  return JSON.stringify({
    practitionerId: input.practitionerId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    timezone: input.timezone,
    reason: input.reason?.trim() || null,
  });
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isOverlapConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2004";
}

export async function listBookingsForUser(input: { userId: string; role: UserRole }): Promise<BookingRecord[]> {
  const where: { clientUserId?: string } = {};

  if (input.role !== "admin") {
    where.clientUserId = input.userId;
  }

  const bookings = await prisma.booking.findMany({
    where,
    orderBy: {
      startsAt: "asc",
    },
  });

  return bookings.map(toBookingRecord);
}

export async function getBookingByIdOrThrow(bookingId: string): Promise<BookingRecord> {
  const booking = await prisma.booking.findUnique({
    where: {
      id: bookingId,
    },
  });

  if (!booking) {
    throw notFound("Booking not found");
  }

  return toBookingRecord(booking);
}

export async function getBookingVideoSummary(bookingId: string) {
  const videoSession = await getVideoSessionForBooking(bookingId);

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

export async function createBooking(input: {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  reason?: string | undefined;
  actorUserId: string;
  idempotencyKey: string;
}): Promise<{ booking: BookingRecord; videoSessionId: string | null }> {
  const practitioner = await getPractitioner(input.practitionerId);

  if (!practitioner.isAcceptingBookings) {
    throw badRequest("Practitioner is not accepting bookings");
  }

  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);

  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
    throw badRequest("Invalid booking time range");
  }

  const requestHash = hashRequest(normalizeBookingPayload(input));

  const transactionResult = await prisma.$transaction(async (tx) => {
    const existingIdempotencyKey = await tx.idempotencyKey.findUnique({
      where: {
        actorUserId_scope_key: {
          actorUserId: input.actorUserId,
          scope: "bookings.create",
          key: input.idempotencyKey,
        },
      },
    });

    if (existingIdempotencyKey) {
      if (existingIdempotencyKey.requestHash !== requestHash) {
        throw conflict("This idempotency key was already used for a different booking request");
      }

      const responseData = existingIdempotencyKey.responseData as { bookingId?: string; videoSessionId?: string | null } | null;

      if (!responseData?.bookingId) {
        throw conflict("This booking request is already being processed");
      }

      const existingBooking = await tx.booking.findUnique({
        where: {
          id: responseData.bookingId,
        },
      });

      if (!existingBooking) {
        throw conflict("The existing booking for this request could not be found");
      }

      return {
        booking: toBookingRecord(existingBooking),
        videoSessionId: responseData.videoSessionId ?? null,
        created: false,
      };
    }

    await tx.idempotencyKey.create({
      data: {
        actorUserId: input.actorUserId,
        scope: "bookings.create",
        key: input.idempotencyKey,
        requestHash,
        responseData: Prisma.JsonNull,
      },
    });

    const availableSlots = await listBookingSlots(
      {
        practitionerId: input.practitionerId,
        from: input.startsAt,
        to: input.endsAt,
      },
      { client: tx as never },
    );
    const isAvailable = availableSlots.some((slot) => slot.startsAt === startsAt.toISOString() && slot.endsAt === endsAt.toISOString());

    if (!isAvailable) {
      throw conflict("The selected slot is no longer available");
    }

    try {
      const booking = await tx.booking.create({
        data: {
          practitionerId: input.practitionerId,
          clientUserId: input.actorUserId,
          status: "confirmed",
          startsAt,
          endsAt,
          timezone: input.timezone,
          reason: input.reason?.trim() || null,
          bookedByUserId: input.actorUserId,
        },
      });

      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          eventType: "confirmed",
          actorUserId: input.actorUserId,
          payload: {
            practitionerId: booking.practitionerId,
            startsAt: booking.startsAt.toISOString(),
            endsAt: booking.endsAt.toISOString(),
          },
        },
      });

      await tx.idempotencyKey.update({
        where: {
          actorUserId_scope_key: {
            actorUserId: input.actorUserId,
            scope: "bookings.create",
            key: input.idempotencyKey,
          },
        },
        data: {
          responseData: {
            bookingId: booking.id,
            videoSessionId: null,
          },
        },
      });

      return {
        booking: toBookingRecord(booking),
        videoSessionId: null,
        created: true,
      };
    } catch (error) {
      if (isOverlapConstraintError(error) || isUniqueConstraintError(error)) {
        throw conflict("The selected slot is no longer available");
      }

      throw error;
    }
  });

  if (transactionResult.created) {
    recordAuditEvent({
      actorUserId: input.actorUserId,
      action: "bookings.created",
      entityType: "booking",
      entityId: transactionResult.booking.id,
      metadata: { practitionerId: transactionResult.booking.practitionerId },
    });
  }

  try {
    const videoSession = await provisionVideoSessionForConfirmedBooking(transactionResult.booking);

    if (videoSession.id !== transactionResult.videoSessionId) {
      await prisma.idempotencyKey.update({
        where: {
          actorUserId_scope_key: {
            actorUserId: input.actorUserId,
            scope: "bookings.create",
            key: input.idempotencyKey,
          },
        },
        data: {
          responseData: {
            bookingId: transactionResult.booking.id,
            videoSessionId: videoSession.id,
          },
        },
      });
    }

    return {
      booking: transactionResult.booking,
      videoSessionId: videoSession.id,
    };
  } catch {
    return {
      booking: transactionResult.booking,
      videoSessionId: transactionResult.videoSessionId,
    };
  }
}

export async function cancelBooking(input: {
  bookingId: string;
  actorUserId: string;
  actorRole: UserRole;
  reason?: string | undefined;
}): Promise<BookingRecord> {
  const booking = await getBookingByIdOrThrow(input.bookingId);
  assertBookingAccess({ booking, userId: input.actorUserId, role: input.actorRole });

  if (booking.status === "cancelled") {
    return booking;
  }

  const cancelledBooking = await prisma.$transaction(async (tx) => {
    const updatedBooking = await tx.booking.update({
      where: {
        id: input.bookingId,
      },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancellationReason: input.reason?.trim() || null,
      },
    });

    await tx.bookingEvent.create({
      data: {
        bookingId: updatedBooking.id,
        eventType: "cancelled",
        actorUserId: input.actorUserId,
        payload: {
          reason: input.reason?.trim() || null,
        },
      },
    });

    await expireVideoSessionForCancelledBooking(toBookingRecord(updatedBooking), tx as never);

    return toBookingRecord(updatedBooking);
  });

  recordAuditEvent({
    actorUserId: input.actorUserId,
    action: "bookings.cancelled",
    entityType: "booking",
    entityId: cancelledBooking.id,
  });

  return cancelledBooking;
}
