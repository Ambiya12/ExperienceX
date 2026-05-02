import { timingSafeEqual } from "node:crypto";

import fp from "fastify-plugin";

import { env } from "../config/env.js";
import { forbidden, unauthorized } from "../shared/errors.js";
import type { UserRole } from "../shared/models.js";
import { getSessionContext } from "../modules/auth/service.js";

function safeTokenMatch(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export const authPlugin = fp(async (app) => {
  app.decorateRequest("currentUser", null);
  app.decorateRequest("currentSession", null);

  app.decorate("authenticate", async (request, reply) => {
    const sessionToken = request.cookies[env.SESSION_COOKIE_NAME];

    if (!sessionToken) {
      throw unauthorized();
    }

    const context = await getSessionContext(sessionToken);

    if (!context) {
      reply.clearCookie(env.SESSION_COOKIE_NAME, { path: "/" });
      throw unauthorized();
    }

    request.currentUser = context.user;
    request.currentSession = context.session;
  });

  app.decorate("requireRole", (role: UserRole) => {
    return async (request, reply) => {
      await app.authenticate(request, reply);

      if (!request.currentUser || request.currentUser.role !== role) {
        throw forbidden();
      }
    };
  });

  app.decorate("verifyCsrf", async (request) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method.toUpperCase())) {
      return;
    }

    const cookieToken = request.cookies[env.CSRF_COOKIE_NAME];
    const headerToken = request.headers["x-csrf-token"];

    if (!cookieToken || typeof headerToken !== "string" || !safeTokenMatch(cookieToken, headerToken)) {
      throw forbidden("Invalid CSRF token");
    }

    const origin = request.headers.origin;

    if (origin && origin !== env.WEB_ORIGIN) {
      throw forbidden("Invalid request origin");
    }
  });
});
