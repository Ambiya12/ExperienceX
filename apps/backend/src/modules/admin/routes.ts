import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest, notFound } from "../../shared/errors.js";
import { prisma } from "../../plugins/prisma.js";
import { serializeBooking } from "../../shared/http.js";
import { recordAuditEvent } from "../audit/service.js";
import { cancelBooking, getBookingByIdOrThrow, listBookingsForUser } from "../bookings/service.js";
import { getPractitioner, listAvailabilityExceptions, listAvailabilityRules } from "../availability/service.js";
import { provisionVideoSessionForConfirmedBooking } from "../video/service.js";

const availabilityRuleSchema = z.object({
  practitionerId: z.string().uuid(),
  timezone: z.string().trim().min(1).max(100),
  dayOfWeek: z.number().int().min(0).max(6),
  startLocal: z.string().regex(/^\d{2}:\d{2}$/),
  endLocal: z.string().regex(/^\d{2}:\d{2}$/),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  slotGranularityMins: z.number().int().positive().max(120),
  isActive: z.boolean().optional(),
});

const availabilityExceptionSchema = z.object({
  practitionerId: z.string().uuid(),
  exceptionType: z.enum(["unavailable", "extraAvailability"]),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  reason: z.string().trim().max(500).nullable().optional(),
});

const adminUpdateBookingSchema = z.object({
  status: z.enum(["confirmed", "cancelled"]).optional(),
  cancellationReason: z.string().trim().max(500).nullable().optional(),
});

export const adminRoutes: FastifyPluginAsync = async (app) => {
  app.get("/availability-rules", { preHandler: [app.requireRole("admin")] }, async (request) => {
    const query = request.query as { practitionerId?: string };

    return {
      data: await listAvailabilityRules(query.practitionerId),
    };
  });

  app.post("/availability-rules", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const payload = availabilityRuleSchema.parse(request.body);
    await getPractitioner(payload.practitionerId);

    const rule = await prisma.availabilityRule.create({
      data: {
        practitionerId: payload.practitionerId,
        timezone: payload.timezone,
        dayOfWeek: payload.dayOfWeek,
        startLocal: payload.startLocal,
        endLocal: payload.endLocal,
        effectiveFrom: new Date(`${payload.effectiveFrom}T00:00:00.000Z`),
        effectiveTo: payload.effectiveTo ? new Date(`${payload.effectiveTo}T00:00:00.000Z`) : null,
        slotGranularityMins: payload.slotGranularityMins,
        isActive: payload.isActive ?? true,
      },
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_rule_created",
      entityType: "availability_rule",
      entityId: rule.id,
    });

    reply.code(201);

    return {
      data: {
        id: rule.id,
        practitionerId: rule.practitionerId,
        timezone: rule.timezone,
        dayOfWeek: rule.dayOfWeek,
        startLocal: rule.startLocal,
        endLocal: rule.endLocal,
        effectiveFrom: rule.effectiveFrom.toISOString().slice(0, 10),
        effectiveTo: rule.effectiveTo?.toISOString().slice(0, 10) ?? null,
        slotGranularityMins: rule.slotGranularityMins,
        isActive: rule.isActive,
        createdAt: rule.createdAt.toISOString(),
      },
    };
  });

  app.patch("/availability-rules/:ruleId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request) => {
    const params = request.params as { ruleId: string };
    const payload = availabilityRuleSchema.partial().parse(request.body);
    const existingRule = await prisma.availabilityRule.findUnique({
      where: {
        id: params.ruleId,
      },
    });

    if (!existingRule) {
      throw notFound("Availability rule not found");
    }

    if (payload.practitionerId) {
      await getPractitioner(payload.practitionerId);
    }

    const ruleUpdateData: {
      practitionerId?: string;
      timezone?: string;
      dayOfWeek?: number;
      startLocal?: string;
      endLocal?: string;
      effectiveFrom?: Date;
      effectiveTo?: Date | null;
      slotGranularityMins?: number;
      isActive?: boolean;
    } = {};

    if (payload.practitionerId !== undefined) {
      ruleUpdateData.practitionerId = payload.practitionerId;
    }

    if (payload.timezone !== undefined) {
      ruleUpdateData.timezone = payload.timezone;
    }

    if (payload.dayOfWeek !== undefined) {
      ruleUpdateData.dayOfWeek = payload.dayOfWeek;
    }

    if (payload.startLocal !== undefined) {
      ruleUpdateData.startLocal = payload.startLocal;
    }

    if (payload.endLocal !== undefined) {
      ruleUpdateData.endLocal = payload.endLocal;
    }

    if (payload.effectiveFrom !== undefined) {
      ruleUpdateData.effectiveFrom = new Date(`${payload.effectiveFrom}T00:00:00.000Z`);
    }

    if (payload.effectiveTo !== undefined) {
      ruleUpdateData.effectiveTo = payload.effectiveTo ? new Date(`${payload.effectiveTo}T00:00:00.000Z`) : null;
    }

    if (payload.slotGranularityMins !== undefined) {
      ruleUpdateData.slotGranularityMins = payload.slotGranularityMins;
    }

    if (payload.isActive !== undefined) {
      ruleUpdateData.isActive = payload.isActive;
    }

    const rule = await prisma.availabilityRule.update({
      where: {
        id: params.ruleId,
      },
      data: ruleUpdateData,
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_rule_updated",
      entityType: "availability_rule",
      entityId: rule.id,
    });

    return {
      data: {
        id: rule.id,
        practitionerId: rule.practitionerId,
        timezone: rule.timezone,
        dayOfWeek: rule.dayOfWeek,
        startLocal: rule.startLocal,
        endLocal: rule.endLocal,
        effectiveFrom: rule.effectiveFrom.toISOString().slice(0, 10),
        effectiveTo: rule.effectiveTo?.toISOString().slice(0, 10) ?? null,
        slotGranularityMins: rule.slotGranularityMins,
        isActive: rule.isActive,
        createdAt: rule.createdAt.toISOString(),
      },
    };
  });

  app.delete("/availability-rules/:ruleId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const params = request.params as { ruleId: string };
    const removed = await prisma.availabilityRule.findUnique({
      where: {
        id: params.ruleId,
      },
    });

    if (!removed) {
      throw notFound("Availability rule not found");
    }

    await prisma.availabilityRule.delete({
      where: {
        id: params.ruleId,
      },
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_rule_deleted",
      entityType: "availability_rule",
      entityId: params.ruleId,
    });

    reply.code(204);
    return reply.send();
  });

  app.get("/availability-exceptions", { preHandler: [app.requireRole("admin")] }, async (request) => {
    const query = request.query as { practitionerId?: string; from?: string; to?: string };

    return {
      data: await listAvailabilityExceptions(query),
    };
  });

  app.post("/availability-exceptions", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const payload = availabilityExceptionSchema.parse(request.body);
    await getPractitioner(payload.practitionerId);

    if (new Date(payload.startsAt) >= new Date(payload.endsAt)) {
      throw badRequest("Invalid availability exception range");
    }

    const exception = await prisma.availabilityException.create({
      data: {
        practitionerId: payload.practitionerId,
        exceptionType: payload.exceptionType,
        startsAt: new Date(payload.startsAt),
        endsAt: new Date(payload.endsAt),
        reason: payload.reason ?? null,
      },
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_exception_created",
      entityType: "availability_exception",
      entityId: exception.id,
    });

    reply.code(201);

    return {
      data: {
        id: exception.id,
        practitionerId: exception.practitionerId,
        exceptionType: exception.exceptionType,
        startsAt: exception.startsAt.toISOString(),
        endsAt: exception.endsAt.toISOString(),
        reason: exception.reason,
        createdAt: exception.createdAt.toISOString(),
      },
    };
  });

  app.patch("/availability-exceptions/:exceptionId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request) => {
    const params = request.params as { exceptionId: string };
    const payload = availabilityExceptionSchema.partial().parse(request.body);
    const existingException = await prisma.availabilityException.findUnique({
      where: {
        id: params.exceptionId,
      },
    });

    if (!existingException) {
      throw notFound("Availability exception not found");
    }

    if (payload.practitionerId) {
      await getPractitioner(payload.practitionerId);
    }

    const nextStartsAt = payload.startsAt ? new Date(payload.startsAt) : existingException.startsAt;
    const nextEndsAt = payload.endsAt ? new Date(payload.endsAt) : existingException.endsAt;

    if (nextStartsAt >= nextEndsAt) {
      throw badRequest("Invalid availability exception range");
    }

    const exceptionUpdateData: {
      practitionerId?: string;
      exceptionType?: "unavailable" | "extraAvailability";
      startsAt?: Date;
      endsAt?: Date;
      reason?: string | null;
    } = {};

    if (payload.practitionerId !== undefined) {
      exceptionUpdateData.practitionerId = payload.practitionerId;
    }

    if (payload.exceptionType !== undefined) {
      exceptionUpdateData.exceptionType = payload.exceptionType;
    }

    if (payload.startsAt !== undefined) {
      exceptionUpdateData.startsAt = new Date(payload.startsAt);
    }

    if (payload.endsAt !== undefined) {
      exceptionUpdateData.endsAt = new Date(payload.endsAt);
    }

    if (payload.reason !== undefined) {
      exceptionUpdateData.reason = payload.reason;
    }

    const exception = await prisma.availabilityException.update({
      where: {
        id: params.exceptionId,
      },
      data: exceptionUpdateData,
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_exception_updated",
      entityType: "availability_exception",
      entityId: exception.id,
    });

    return {
      data: {
        id: exception.id,
        practitionerId: exception.practitionerId,
        exceptionType: exception.exceptionType,
        startsAt: exception.startsAt.toISOString(),
        endsAt: exception.endsAt.toISOString(),
        reason: exception.reason,
        createdAt: exception.createdAt.toISOString(),
      },
    };
  });

  app.delete("/availability-exceptions/:exceptionId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const params = request.params as { exceptionId: string };
    const removed = await prisma.availabilityException.findUnique({
      where: {
        id: params.exceptionId,
      },
    });

    if (!removed) {
      throw notFound("Availability exception not found");
    }

    await prisma.availabilityException.delete({
      where: {
        id: params.exceptionId,
      },
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_exception_deleted",
      entityType: "availability_exception",
      entityId: params.exceptionId,
    });

    reply.code(204);
    return reply.send();
  });

  app.get("/bookings", { preHandler: [app.requireRole("admin")] }, async () => {
    return {
      data: (await listBookingsForUser({ userId: "", role: "admin" })).map(serializeBooking),
    };
  });

  app.patch("/bookings/:bookingId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request) => {
    const params = request.params as { bookingId: string };
    const payload = adminUpdateBookingSchema.parse(request.body);
    const booking = await getBookingByIdOrThrow(params.bookingId);

    if (payload.status === "cancelled") {
      const cancelledBooking = await cancelBooking({
        bookingId: booking.id,
        actorUserId: request.currentUser!.id,
        actorRole: request.currentUser!.role,
        reason: payload.cancellationReason ?? undefined,
      });

      return {
        data: serializeBooking(cancelledBooking),
      };
    }

    const bookingUpdateData: {
      status?: "confirmed";
      cancelledAt?: null;
      cancellationReason?: string | null;
    } = {};

    if (payload.status !== undefined) {
      bookingUpdateData.status = payload.status;
    }

    if (payload.status === "confirmed") {
      bookingUpdateData.cancelledAt = null;
    }

    if (payload.cancellationReason !== undefined) {
      bookingUpdateData.cancellationReason = payload.cancellationReason;
    }

    const updatedBooking = await prisma.booking.update({
      where: {
        id: booking.id,
      },
      data: bookingUpdateData,
    });

    if (updatedBooking.status === "confirmed") {
      await provisionVideoSessionForConfirmedBooking(updatedBooking);
    }

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.booking_updated",
      entityType: "booking",
      entityId: updatedBooking.id,
    });

    return {
      data: serializeBooking(updatedBooking),
    };
  });
};
