import Fastify from "fastify";

import { env } from "./config/env.js";
import { seedDevelopmentData } from "./bootstrap/seed.js";
import { AppError } from "./shared/errors.js";
import { prismaPlugin } from "./plugins/prisma.js";
import { securityPlugin } from "./plugins/security.js";
import { authPlugin } from "./plugins/auth.js";
import { authRoutes } from "./modules/auth/routes.js";
import { usersRoutes } from "./modules/users/routes.js";
import { availabilityRoutes } from "./modules/availability/routes.js";
import { bookingsRoutes } from "./modules/bookings/routes.js";
import { videoRoutes } from "./modules/video/routes.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { auditRoutes } from "./modules/audit/routes.js";

export async function buildApp() {
  const loggerConfig =
    env.NODE_ENV === "development"
      ? {
          level: env.LOG_LEVEL,
          redact: [
            "req.headers.authorization",
            "req.headers.cookie",
            "res.headers['set-cookie']",
            "password",
            "token",
          ],
          transport: {
            target: "pino-pretty",
            options: {
              colorize: true,
            },
          },
        }
      : {
          level: env.LOG_LEVEL,
          redact: [
            "req.headers.authorization",
            "req.headers.cookie",
            "res.headers['set-cookie']",
            "password",
            "token",
          ],
        };

  const app = Fastify({
    trustProxy: env.TRUST_PROXY,
    logger: loggerConfig,
  });

  await app.register(prismaPlugin);
  await app.register(securityPlugin);
  await app.register(authPlugin);
  await seedDevelopmentData();

  app.get("/health", async () => ({
    data: {
      status: "ok",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  }));

  await app.register(authRoutes, { prefix: "/api/v1/auth" });
  await app.register(usersRoutes, { prefix: "/api/v1/users" });
  await app.register(availabilityRoutes, { prefix: "/api/v1" });
  await app.register(bookingsRoutes, { prefix: "/api/v1/bookings" });
  await app.register(videoRoutes, { prefix: "/api/v1/video-sessions" });
  await app.register(adminRoutes, { prefix: "/api/v1/admin" });
  await app.register(auditRoutes, { prefix: "/api/v1/audit" });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
        requestId: request.id,
      },
    });
  });

  app.setErrorHandler((error, request, reply) => {
    const isAppError = error instanceof AppError;
    const isValidationError = Boolean((error as { validation?: unknown }).validation);
    const statusCode = isValidationError ? 400 : isAppError ? error.statusCode : 500;
    const code = isValidationError ? "VALIDATION_ERROR" : isAppError ? error.code : "INTERNAL_ERROR";
    const message =
      statusCode >= 500 && env.NODE_ENV === "production"
        ? "Something went wrong"
        : error.message || "Something went wrong";
    const details = isValidationError ? (error as { validation?: unknown }).validation : isAppError ? error.details : undefined;

    if (statusCode >= 500) {
      request.log.error({ err: error }, "Request failed");
    } else {
      request.log.warn({ err: error }, "Request failed");
    }

    reply.code(statusCode).send({
      error: {
        code,
        message,
        details,
        requestId: request.id,
      },
    });
  });

  return app;
}
