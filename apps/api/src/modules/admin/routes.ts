import { randomUUID } from "node:crypto";

import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";

import { badRequest, notFound } from "../../shared/errors.js";
import { serializeBooking } from "../../shared/http.js";
import type { AvailabilityExceptionRecord, AvailabilityRuleRecord } from "../../shared/models.js";
import { store } from "../../shared/store.js";
import { recordAuditEvent } from "../audit/service.js";
import { getBookingByIdOrThrow } from "../bookings/service.js";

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
    const rules = Array.from(store.availabilityRules.values()).filter((rule) =>
      query.practitionerId ? rule.practitionerId === query.practitionerId : true,
    );

    return {
      data: rules,
    };
  });

  app.post("/availability-rules", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const payload = availabilityRuleSchema.parse(request.body);
    const practitioner = store.practitioners.get(payload.practitionerId);

    if (!practitioner) {
      throw notFound("Practitioner not found");
    }

    const rule: AvailabilityRuleRecord = {
      id: randomUUID(),
      practitionerId: payload.practitionerId,
      timezone: payload.timezone,
      dayOfWeek: payload.dayOfWeek,
      startLocal: payload.startLocal,
      endLocal: payload.endLocal,
      effectiveFrom: payload.effectiveFrom,
      effectiveTo: payload.effectiveTo ?? null,
      slotGranularityMins: payload.slotGranularityMins,
      isActive: payload.isActive ?? true,
      createdAt: new Date(),
    };

    store.availabilityRules.set(rule.id, rule);
    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_rule_created",
      entityType: "availability_rule",
      entityId: rule.id,
    });

    reply.code(201);

    return {
      data: rule,
    };
  });

  app.patch("/availability-rules/:ruleId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request) => {
    const params = request.params as { ruleId: string };
    const payload = availabilityRuleSchema.partial().parse(request.body);
    const rule = store.availabilityRules.get(params.ruleId);

    if (!rule) {
      throw notFound("Availability rule not found");
    }

    Object.assign(rule, payload);

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_rule_updated",
      entityType: "availability_rule",
      entityId: rule.id,
    });

    return {
      data: rule,
    };
  });

  app.delete("/availability-rules/:ruleId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const params = request.params as { ruleId: string };
    const removed = store.availabilityRules.get(params.ruleId);

    if (!removed) {
      throw notFound("Availability rule not found");
    }

    store.availabilityRules.delete(params.ruleId);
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
    const query = request.query as { practitionerId?: string };
    const exceptions = Array.from(store.availabilityExceptions.values()).filter((exception) =>
      query.practitionerId ? exception.practitionerId === query.practitionerId : true,
    );

    return {
      data: exceptions,
    };
  });

  app.post("/availability-exceptions", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const payload = availabilityExceptionSchema.parse(request.body);
    const practitioner = store.practitioners.get(payload.practitionerId);

    if (!practitioner) {
      throw notFound("Practitioner not found");
    }

    if (new Date(payload.startsAt) >= new Date(payload.endsAt)) {
      throw badRequest("Invalid availability exception range");
    }

    const exception: AvailabilityExceptionRecord = {
      id: randomUUID(),
      practitionerId: payload.practitionerId,
      exceptionType: payload.exceptionType,
      startsAt: new Date(payload.startsAt),
      endsAt: new Date(payload.endsAt),
      reason: payload.reason ?? null,
      createdAt: new Date(),
    };

    store.availabilityExceptions.set(exception.id, exception);
    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_exception_created",
      entityType: "availability_exception",
      entityId: exception.id,
    });

    reply.code(201);

    return {
      data: exception,
    };
  });

  app.patch("/availability-exceptions/:exceptionId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request) => {
    const params = request.params as { exceptionId: string };
    const payload = availabilityExceptionSchema.partial().parse(request.body);
    const exception = store.availabilityExceptions.get(params.exceptionId);

    if (!exception) {
      throw notFound("Availability exception not found");
    }

    Object.assign(exception, {
      ...payload,
      startsAt: payload.startsAt ? new Date(payload.startsAt) : exception.startsAt,
      endsAt: payload.endsAt ? new Date(payload.endsAt) : exception.endsAt,
    });

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.availability_exception_updated",
      entityType: "availability_exception",
      entityId: exception.id,
    });

    return {
      data: exception,
    };
  });

  app.delete("/availability-exceptions/:exceptionId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request, reply) => {
    const params = request.params as { exceptionId: string };
    const removed = store.availabilityExceptions.get(params.exceptionId);

    if (!removed) {
      throw notFound("Availability exception not found");
    }

    store.availabilityExceptions.delete(params.exceptionId);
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
      data: Array.from(store.bookings.values())
        .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime())
        .map(serializeBooking),
    };
  });

  app.patch("/bookings/:bookingId", { preHandler: [app.requireRole("admin"), app.verifyCsrf] }, async (request) => {
    const params = request.params as { bookingId: string };
    const payload = adminUpdateBookingSchema.parse(request.body);
    const booking = getBookingByIdOrThrow(params.bookingId);

    if (payload.status !== undefined) {
      booking.status = payload.status;
      booking.cancelledAt = payload.status === "cancelled" ? new Date() : null;
    }

    if (payload.cancellationReason !== undefined) {
      booking.cancellationReason = payload.cancellationReason;
    }

    booking.updatedAt = new Date();

    recordAuditEvent({
      actorUserId: request.currentUser!.id,
      action: "admin.booking_updated",
      entityType: "booking",
      entityId: booking.id,
    });

    return {
      data: serializeBooking(booking),
    };
  });
};
