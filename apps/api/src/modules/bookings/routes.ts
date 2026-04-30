import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { serializeBooking } from "../../shared/http.js";
import { cancelBooking, createBooking, getBookingByIdOrThrow, listBookingsForUser, assertBookingAccess } from "./service.js";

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
      data: listBookingsForUser({ userId: request.currentUser!.id, role: request.currentUser!.role }).map(serializeBooking),
    };
  });

  app.post("/", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request, reply) => {
    const payload = createBookingSchema.parse(request.body);
    const result = createBooking({
      practitionerId: payload.practitionerId,
      startsAt: payload.startsAt,
      endsAt: payload.endsAt,
      timezone: payload.timezone,
      reason: payload.reason,
      actorUserId: request.currentUser!.id,
    });

    reply.code(201);

    return {
      data: {
        booking: serializeBooking(result.booking),
        videoSessionId: result.videoSessionId,
      },
    };
  });

  app.get("/:bookingId", { preHandler: [app.authenticate] }, async (request) => {
    const params = request.params as { bookingId: string };
    const booking = getBookingByIdOrThrow(params.bookingId);
    assertBookingAccess({ booking, userId: request.currentUser!.id, role: request.currentUser!.role });

    return {
      data: serializeBooking(booking),
    };
  });

  app.post("/:bookingId/cancel", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request) => {
    const params = request.params as { bookingId: string };
    const payload = cancelBookingSchema.parse(request.body);
    const booking = cancelBooking({
      bookingId: params.bookingId,
      actorUserId: request.currentUser!.id,
      actorRole: request.currentUser!.role,
      reason: payload.reason,
    });

    return {
      data: serializeBooking(booking),
    };
  });
};
