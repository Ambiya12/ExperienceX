import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest } from "../../shared/errors.js";
import { serializeBooking } from "../../shared/http.js";
import { assertBookingAccess, cancelBooking, createBooking, getBookingByIdOrThrow, getBookingVideoSummary, listBookingsForUser } from "./service.js";

const createBookingSchema = z.object({
  practitionerId: z.string().uuid(),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  timezone: z.string().trim().min(1).max(100),
  reason: z.string().trim().max(500).optional(),
});

const cancelBookingSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const bookingsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/me", { preHandler: [app.authenticate] }, async (request) => {
    return {
      data: (await listBookingsForUser({ userId: request.currentUser!.id, role: request.currentUser!.role })).map(serializeBooking),
    };
  });

  app.post("/", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request, reply) => {
    const payload = createBookingSchema.parse(request.body);
    const idempotencyKey = request.headers["idempotency-key"];

    if (typeof idempotencyKey !== "string" || !idempotencyKey.trim()) {
      throw badRequest("Idempotency-Key header is required");
    }

    const result = await createBooking({
      practitionerId: payload.practitionerId,
      startsAt: payload.startsAt,
      endsAt: payload.endsAt,
      timezone: payload.timezone,
      reason: payload.reason,
      actorUserId: request.currentUser!.id,
      idempotencyKey,
    });

    reply.code(201);

    return {
      data: {
        booking: serializeBooking(result.booking),
        videoSessionId: result.videoSessionId,
        meeting: await getBookingVideoSummary(result.booking.id),
      },
    };
  });

  app.get("/:bookingId", { preHandler: [app.authenticate] }, async (request) => {
    const params = request.params as { bookingId: string };
    const booking = await getBookingByIdOrThrow(params.bookingId);
    assertBookingAccess({ booking, userId: request.currentUser!.id, role: request.currentUser!.role });

    return {
      data: {
        ...serializeBooking(booking),
        meeting: await getBookingVideoSummary(booking.id),
      },
    };
  });

  app.post("/:bookingId/cancel", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request) => {
    const params = request.params as { bookingId: string };
    const payload = cancelBookingSchema.parse(request.body);
    const booking = await cancelBooking({
      bookingId: params.bookingId,
      actorUserId: request.currentUser!.id,
      actorRole: request.currentUser!.role,
      reason: payload.reason,
    });

    return {
      data: {
        ...serializeBooking(booking),
        meeting: await getBookingVideoSummary(booking.id),
      },
    };
  });
};
