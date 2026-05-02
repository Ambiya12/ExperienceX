import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest } from "../../shared/errors.js";
import { serializeUser } from "../../shared/http.js";
import { prisma } from "../../plugins/prisma.js";
import { recordAuditEvent } from "../audit/service.js";

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).nullable().optional(),
  lastName: z.string().trim().min(1).max(100).nullable().optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const usersRoutes: FastifyPluginAsync = async (app) => {
  app.get("/me", { preHandler: [app.authenticate] }, async (request) => {
    const user = await prisma.user.findUnique({
      where: {
        id: request.currentUser!.id,
      },
    });

    if (!user) {
      throw badRequest("User not found");
    }

    return {
      data: {
        user: serializeUser(user),
      },
    };
  });

  app.patch("/me", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request) => {
    const payload = updateProfileSchema.parse(request.body);
    const user = await prisma.user.findUnique({
      where: {
        id: request.currentUser!.id,
      },
    });

    if (!user) {
      throw badRequest("User not found");
    }

    const updatedUser = await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        firstName: payload.firstName !== undefined ? payload.firstName : user.firstName,
        lastName: payload.lastName !== undefined ? payload.lastName : user.lastName,
        timezone: payload.timezone !== undefined ? payload.timezone : user.timezone,
      },
    });

    recordAuditEvent({
      actorUserId: updatedUser.id,
      action: "users.profile_updated",
      entityType: "user",
      entityId: updatedUser.id,
    });

    return {
      data: {
        user: serializeUser(updatedUser),
      },
    };
  });
};
