import type { FastifyPluginAsync } from "fastify";

import { serializeAuditLog } from "../../shared/http.js";
import { listAuditEvents } from "./service.js";

export const auditRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      preHandler: [app.requireRole("admin")],
    },
    async (request) => {
      const query = request.query as {
        actorUserId?: string;
        entityType?: string;
        entityId?: string;
      };

      return {
        data: (await listAuditEvents(query)).map(serializeAuditLog),
      };
    },
  );
};
