import type { FastifyPluginAsync } from "fastify";

import { forbidden, notFound } from "../../shared/errors.js";
import { serializeVideoSession } from "../../shared/http.js";
import { store } from "../../shared/store.js";
import { getVideoSession } from "./service.js";

export const videoRoutes: FastifyPluginAsync = async (app) => {
  app.get("/:videoSessionId", { preHandler: [app.authenticate] }, async (request) => {
    const params = request.params as { videoSessionId: string };
    const videoSession = getVideoSession(params.videoSessionId);
    const booking = store.bookings.get(videoSession.bookingId);

    if (!booking) {
      throw notFound("Booking not found for video session");
    }

    const isAdmin = request.currentUser!.role === "admin";
    const isOwner = booking.clientUserId === request.currentUser!.id;

    if (!isAdmin && !isOwner) {
      throw forbidden();
    }

    return {
      data: serializeVideoSession(videoSession),
    };
  });
};
