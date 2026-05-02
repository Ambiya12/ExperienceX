import type { FastifyPluginAsync } from "fastify";

import { forbidden, notFound } from "../../shared/errors.js";
import { prisma } from "../../plugins/prisma.js";
import { serializeVideoMeetingAccess, serializeVideoSession } from "../../shared/http.js";
import { getVideoSession, getVideoSessionForBooking } from "./service.js";

export const videoRoutes: FastifyPluginAsync = async (app) => {
  app.get("/:videoSessionId", { preHandler: [app.authenticate] }, async (request) => {
    const params = request.params as { videoSessionId: string };
    const videoSession = await getVideoSession(params.videoSessionId);
    const booking = await prisma.booking.findUnique({
      where: {
        id: videoSession.bookingId,
      },
    });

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

  app.get("/booking/:bookingId/access", { preHandler: [app.authenticate] }, async (request) => {
    const params = request.params as { bookingId: string };
    const booking = await prisma.booking.findUnique({
      where: {
        id: params.bookingId,
      },
    });

    if (!booking) {
      throw notFound("Booking not found");
    }

    const isAdmin = request.currentUser!.role === "admin";
    const isOwner = booking.clientUserId === request.currentUser!.id;

    if (!isAdmin && !isOwner) {
      throw forbidden();
    }

    const videoSession = await getVideoSessionForBooking(params.bookingId);

    if (!videoSession || videoSession.status !== "ready" || videoSession.revocationStatus === "completed") {
      throw notFound("Meeting access is not available for this booking");
    }

    return {
      data: serializeVideoMeetingAccess(videoSession),
    };
  });
};
