import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";

import type { AuthenticatedUser, SessionRecord, UserRole } from "../shared/models.js";

declare module "fastify" {
  interface FastifyRequest {
    currentUser: AuthenticatedUser | null;
    currentSession: SessionRecord | null;
  }

  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    requireRole: (role: UserRole) => preHandlerAsyncHookHandler;
    verifyCsrf: preHandlerAsyncHookHandler;
  }
}

export {};
