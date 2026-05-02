import { randomUUID } from "node:crypto";

import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";

import { env } from "../../config/env.js";
import { serializeUser } from "../../shared/http.js";
import {
  createPasswordResetToken,
  createSession,
  getUserForSession,
  login,
  resetPassword,
  revokeAllSessionsForUser,
  revokeSession,
  signup,
} from "./service.js";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(12),
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  timezone: z.string().trim().min(1).max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const passwordResetRequestSchema = z.object({
  email: z.string().email(),
});

const passwordResetConfirmSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(12),
});

function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(env.SESSION_COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: env.SESSION_TTL_HOURS * 60 * 60,
  });
}

function setCsrfCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(env.CSRF_COOKIE_NAME, token, {
    path: "/",
    httpOnly: false,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: env.SESSION_TTL_HOURS * 60 * 60,
  });
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.get("/csrf", async (_request, reply) => {
    const token = randomUUID();
    setCsrfCookie(reply, token);

    reply.header("Cache-Control", "no-store");

    return {
      data: {
        csrfToken: token,
      },
    };
  });

  app.post(
    "/signup",
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "15 minutes",
        },
      },
    },
    async (request, reply) => {
      const payload = signupSchema.parse(request.body);
      const user = await signup(payload);
      const { token } = await createSession({
        userId: user.id,
        ip: request.ip,
        userAgent: request.headers["user-agent"],
      });
      const csrfToken = randomUUID();

      setSessionCookie(reply, token);
      setCsrfCookie(reply, csrfToken);
      reply.header("Cache-Control", "no-store");
      reply.code(201);

      return {
        data: {
          user: serializeUser(user),
        },
      };
    },
  );

  app.post(
    "/login",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "15 minutes",
        },
      },
    },
    async (request, reply) => {
      const payload = loginSchema.parse(request.body);
      const user = await login(payload);
      const { token } = await createSession({
        userId: user.id,
        ip: request.ip,
        userAgent: request.headers["user-agent"],
      });
      const csrfToken = randomUUID();

      setSessionCookie(reply, token);
      setCsrfCookie(reply, csrfToken);
      reply.header("Cache-Control", "no-store");

      return {
        data: {
          user: serializeUser(user),
        },
      };
    },
  );

  app.get("/session", { preHandler: [app.authenticate] }, async (request, reply) => {
    const user = await getUserForSession(request.currentUser!.id);

    reply.header("Cache-Control", "no-store");

    return {
      data: {
        user: serializeUser(user),
      },
    };
  });

  app.post("/logout", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request, reply) => {
    await revokeSession(request.currentSession!.id, request.currentUser!.id);
    reply.clearCookie(env.SESSION_COOKIE_NAME, { path: "/" });
    reply.clearCookie(env.CSRF_COOKIE_NAME, { path: "/" });
    reply.code(204);
    return reply.send();
  });

  app.post("/logout-all", { preHandler: [app.authenticate, app.verifyCsrf] }, async (request, reply) => {
    await revokeAllSessionsForUser(request.currentUser!.id, request.currentUser!.id);
    reply.clearCookie(env.SESSION_COOKIE_NAME, { path: "/" });
    reply.clearCookie(env.CSRF_COOKIE_NAME, { path: "/" });
    reply.code(204);
    return reply.send();
  });

  app.post(
    "/password-reset/request",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 hour",
        },
      },
    },
    async (request) => {
      const payload = passwordResetRequestSchema.parse(request.body);
      const result = await createPasswordResetToken({
        email: payload.email,
        ip: request.ip,
        userAgent: request.headers["user-agent"],
      });

      return {
        data: {
          message: "If that account exists, password reset instructions have been generated.",
          resetTokenPreview: env.NODE_ENV === "development" ? result.token ?? null : null,
        },
      };
    },
  );

  app.post(
    "/password-reset/confirm",
    {
      preHandler: [app.verifyCsrf],
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 hour",
        },
      },
    },
    async (request) => {
      const payload = passwordResetConfirmSchema.parse(request.body);
      await resetPassword(payload);

      return {
        data: {
          message: "Password updated successfully. Please log in again.",
        },
      };
    },
  );
};
