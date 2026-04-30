import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest } from "../../shared/errors.js";
import { serializeUser } from "../../shared/http.js";
import { store } from "../../shared/store.js";
import { recordAuditEvent } from "../audit/service.js";

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(100).nullable().optional(),
  lastName: z.string().trim().min(1).max(100).nullable().optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

export const usersRoutes: FastifyPluginAsync = async (app) => {
  app.get("/me", { preHandler: [app.authenticate] }, async (request) => {
    const user = store.users.get(request.currentUser!.id);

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
    const user = store.users.get(request.currentUser!.id);

    if (!user) {
      throw badRequest("User not found");
    }

    if (payload.firstName !== undefined) {
      user.firstName = payload.firstName;
    }

    if (payload.lastName !== undefined) {
      user.lastName = payload.lastName;
    }

    if (payload.timezone !== undefined) {
      user.timezone = payload.timezone;
    }

    user.updatedAt = new Date();

    recordAuditEvent({
      actorUserId: user.id,
      action: "users.profile_updated",
      entityType: "user",
      entityId: user.id,
    });

    return {
      data: {
        user: serializeUser(user),
      },
    };
  });
};
