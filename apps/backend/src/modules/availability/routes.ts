import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { serializePractitioner } from "../../shared/http.js";
import { listAvailabilityExceptions, listAvailabilityRules, listBookingSlots, listPractitioners } from "./service.js";

const practitionerSlotsQuerySchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
});

export const availabilityRoutes: FastifyPluginAsync = async (app) => {
  app.get("/practitioners", async () => {
    return {
      data: (await listPractitioners()).map(serializePractitioner),
    };
  });

  app.get("/practitioners/:practitionerId/booking-slots", async (request) => {
    const params = request.params as { practitionerId: string };
    const query = practitionerSlotsQuerySchema.parse(request.query);

    return {
      data: await listBookingSlots({
        practitionerId: params.practitionerId,
        from: query.from,
        to: query.to,
      }),
    };
  });

  app.get("/availability-rules", async (request) => {
    const query = request.query as { practitionerId?: string };

    return {
      data: await listAvailabilityRules(query.practitionerId),
    };
  });

  app.get("/availability-exceptions", async (request) => {
    const query = request.query as { practitionerId?: string; from?: string; to?: string };

    return {
      data: await listAvailabilityExceptions(query),
    };
  });
};
