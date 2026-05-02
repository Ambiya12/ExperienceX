import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";
import type { PrismaClient } from "@prisma/client";

import type { AuthenticatedUser, SessionRecord, UserRole } from "../shared/models.ts";

declare module "fastify" {
  interface FastifyRequest {
    currentUser: AuthenticatedUser | null;
    currentSession: SessionRecord | null;
  }

  interface FastifyInstance {
    prisma: PrismaClient;
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (role: UserRole) => preHandlerAsyncHookHandler;
    verifyCsrf: preHandlerAsyncHookHandler;
  }
}

export {};
