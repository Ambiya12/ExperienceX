import type { PrismaClient } from "@prisma/client";
import { DateTime } from "luxon";

import { badRequest, notFound } from "../../shared/errors.js";
import type { AvailabilityExceptionRecord, AvailabilityRuleRecord, BookingRecord, PractitionerRecord } from "../../shared/models.js";
import { prisma } from "../../plugins/prisma.js";

export interface BookingSlot {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
}

type DbClient = Pick<
  PrismaClient,
  "practitioner" | "availabilityRule" | "availabilityException" | "booking"
>;

function getDbClient(client?: DbClient): DbClient {
  return client ?? prisma;
}

function toPractitionerRecord(practitioner: {
  id: string;
  displayName: string;
  timezone: string;
  isAcceptingBookings: boolean;
  createdAt: Date;
}): PractitionerRecord {
  return {
    id: practitioner.id,
    displayName: practitioner.displayName,
    timezone: practitioner.timezone,
    isAcceptingBookings: practitioner.isAcceptingBookings,
    createdAt: practitioner.createdAt,
  };
}

function toAvailabilityRuleRecord(rule: {
  id: string;
  practitionerId: string;
  timezone: string;
  dayOfWeek: number;
  startLocal: string;
  endLocal: string;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  slotGranularityMins: number;
  isActive: boolean;
  createdAt: Date;
}): AvailabilityRuleRecord {
  return {
    id: rule.id,
    practitionerId: rule.practitionerId,
    timezone: rule.timezone,
    dayOfWeek: rule.dayOfWeek,
    startLocal: rule.startLocal,
    endLocal: rule.endLocal,
    effectiveFrom: DateTime.fromJSDate(rule.effectiveFrom, { zone: "utc" }).toISODate() ?? "",
    effectiveTo: rule.effectiveTo ? DateTime.fromJSDate(rule.effectiveTo, { zone: "utc" }).toISODate() : null,
    slotGranularityMins: rule.slotGranularityMins,
    isActive: rule.isActive,
    createdAt: rule.createdAt,
  };
}

function toAvailabilityExceptionRecord(exception: {
  id: string;
  practitionerId: string;
  exceptionType: AvailabilityExceptionRecord["exceptionType"];
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
  createdAt: Date;
}): AvailabilityExceptionRecord {
  return {
    id: exception.id,
    practitionerId: exception.practitionerId,
    exceptionType: exception.exceptionType,
    startsAt: exception.startsAt,
    endsAt: exception.endsAt,
    reason: exception.reason,
    createdAt: exception.createdAt,
  };
}

function toBookingRecord(booking: {
  id: string;
  practitionerId: string;
  clientUserId: string;
  status: BookingRecord["status"];
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  reason: string | null;
  bookedByUserId: string;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}): BookingRecord {
  return {
    id: booking.id,
    practitionerId: booking.practitionerId,
    clientUserId: booking.clientUserId,
    status: booking.status,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    timezone: booking.timezone,
    reason: booking.reason,
    bookedByUserId: booking.bookedByUserId,
    cancelledAt: booking.cancelledAt,
    cancellationReason: booking.cancellationReason,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

function parseDateRange(input: { from: string; to: string }) {
  const from = DateTime.fromISO(input.from, { zone: "utc" });
  const to = DateTime.fromISO(input.to, { zone: "utc" });

  if (!from.isValid || !to.isValid || from > to) {
    throw badRequest("Invalid date range");
  }

  return { from, to };
}

function parseTimeToParts(value: string): { hour: number; minute: number } {
  const [hoursText, minutesText] = value.split(":");
  const hour = Number(hoursText);
  const minute = Number(minutesText);

  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw badRequest("Invalid time value");
  }

  return { hour, minute };
}

function intervalOverlaps(startA: DateTime, endA: DateTime, startB: DateTime, endB: DateTime): boolean {
  return startA < endB && endA > startB;
}

async function getPractitionerInternal(practitionerId: string, client?: DbClient): Promise<PractitionerRecord> {
  const practitioner = await getDbClient(client).practitioner.findUnique({
    where: {
      id: practitionerId,
    },
  });

  if (!practitioner) {
    throw notFound("Practitioner not found");
  }

  return toPractitionerRecord(practitioner);
}

export async function listPractitioners(): Promise<PractitionerRecord[]> {
  const practitioners = await prisma.practitioner.findMany({
    orderBy: {
      displayName: "asc",
    },
  });

  return practitioners.map(toPractitionerRecord);
}

export async function getPractitioner(practitionerId: string): Promise<PractitionerRecord> {
  return getPractitionerInternal(practitionerId);
}

export async function listAvailabilityRules(practitionerId?: string): Promise<AvailabilityRuleRecord[]> {
  const where: { practitionerId?: string } = {};

  if (practitionerId !== undefined) {
    where.practitionerId = practitionerId;
  }

  const rules = await prisma.availabilityRule.findMany({
    where,
    orderBy: [{ dayOfWeek: "asc" }, { startLocal: "asc" }, { createdAt: "asc" }],
  });

  return rules.map(toAvailabilityRuleRecord);
}

export async function listAvailabilityExceptions(filters: {
  practitionerId?: string;
  from?: string;
  to?: string;
}): Promise<AvailabilityExceptionRecord[]> {
  const from = filters.from ? DateTime.fromISO(filters.from, { zone: "utc" }) : null;
  const to = filters.to ? DateTime.fromISO(filters.to, { zone: "utc" }) : null;

  if ((from && !from.isValid) || (to && !to.isValid)) {
    throw badRequest("Invalid date range");
  }

  const exceptions = await prisma.availabilityException.findMany({
    where: {
      ...(filters.practitionerId ? { practitionerId: filters.practitionerId } : {}),
      ...(from ? { endsAt: { gte: from.toJSDate() } } : {}),
      ...(to ? { startsAt: { lte: to.toJSDate() } } : {}),
    },
    orderBy: {
      startsAt: "asc",
    },
  });

  return exceptions.map(toAvailabilityExceptionRecord);
}

export async function listBookingSlots(
  input: { practitionerId: string; from: string; to: string },
  options?: { client?: DbClient },
): Promise<BookingSlot[]> {
  const client = getDbClient(options?.client);
  const practitioner = await getPractitionerInternal(input.practitionerId, client);

  if (!practitioner.isAcceptingBookings) {
    return [];
  }

  const { from, to } = parseDateRange(input);
  const slotUpperBound = to.endOf("day");
  const searchWindowStart = from.startOf("day").toJSDate();
  const searchWindowEnd = slotUpperBound.toJSDate();

  const [rules, exceptions, bookings] = await Promise.all([
    client.availabilityRule.findMany({
      where: {
        practitionerId: input.practitionerId,
        isActive: true,
        effectiveFrom: {
          lte: searchWindowEnd,
        },
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: searchWindowStart } }],
      },
      orderBy: [{ dayOfWeek: "asc" }, { startLocal: "asc" }],
    }),
    client.availabilityException.findMany({
      where: {
        practitionerId: input.practitionerId,
        startsAt: {
          lte: searchWindowEnd,
        },
        endsAt: {
          gte: searchWindowStart,
        },
      },
      orderBy: {
        startsAt: "asc",
      },
    }),
    client.booking.findMany({
      where: {
        practitionerId: input.practitionerId,
        status: {
          in: ["pending", "confirmed"],
        },
        startsAt: {
          lt: searchWindowEnd,
        },
        endsAt: {
          gt: searchWindowStart,
        },
      },
      orderBy: {
        startsAt: "asc",
      },
    }),
  ]);

  const activeBookings = bookings.map(toBookingRecord);
  const slotDurationMins = rules.reduce((current, rule) => Math.min(current, rule.slotGranularityMins), Number.POSITIVE_INFINITY);
  const defaultSlotMinutes = Number.isFinite(slotDurationMins) ? slotDurationMins : 30;
  const slots = new Map<string, BookingSlot>();

  for (let day = from.startOf("day"); day <= slotUpperBound.startOf("day"); day = day.plus({ days: 1 })) {
    const dayUtc = day.toUTC();

    for (const rule of rules) {
      const localDay = dayUtc.setZone(rule.timezone);

      if (localDay.weekday % 7 !== rule.dayOfWeek) {
        continue;
      }

      const effectiveFrom = DateTime.fromJSDate(rule.effectiveFrom, { zone: rule.timezone }).startOf("day");
      const effectiveTo = rule.effectiveTo ? DateTime.fromJSDate(rule.effectiveTo, { zone: rule.timezone }).endOf("day") : null;

      if (localDay.startOf("day") < effectiveFrom || (effectiveTo && localDay.startOf("day") > effectiveTo)) {
        continue;
      }

      const startParts = parseTimeToParts(rule.startLocal);
      const endParts = parseTimeToParts(rule.endLocal);
      const windowStart = localDay.set({ hour: startParts.hour, minute: startParts.minute, second: 0, millisecond: 0 });
      const windowEnd = localDay.set({ hour: endParts.hour, minute: endParts.minute, second: 0, millisecond: 0 });

      if (windowEnd <= windowStart) {
        continue;
      }

      for (
        let slotStart = windowStart;
        slotStart.plus({ minutes: rule.slotGranularityMins }) <= windowEnd;
        slotStart = slotStart.plus({ minutes: rule.slotGranularityMins })
      ) {
        const slotEnd = slotStart.plus({ minutes: rule.slotGranularityMins });
        const slotStartUtc = slotStart.toUTC();
        const slotEndUtc = slotEnd.toUTC();

        if (slotStartUtc < from || slotEndUtc > slotUpperBound) {
          continue;
        }

        const blockedByUnavailableException = exceptions.some((exception) => {
          if (exception.exceptionType !== "unavailable") {
            return false;
          }

          return intervalOverlaps(
            slotStartUtc,
            slotEndUtc,
            DateTime.fromJSDate(exception.startsAt, { zone: "utc" }),
            DateTime.fromJSDate(exception.endsAt, { zone: "utc" }),
          );
        });

        if (blockedByUnavailableException) {
          continue;
        }

        const blockedByBooking = activeBookings.some((booking) =>
          intervalOverlaps(
            slotStartUtc,
            slotEndUtc,
            DateTime.fromJSDate(booking.startsAt, { zone: "utc" }),
            DateTime.fromJSDate(booking.endsAt, { zone: "utc" }),
          ),
        );

        if (blockedByBooking) {
          continue;
        }

        const slot: BookingSlot = {
          practitionerId: input.practitionerId,
          startsAt: slotStartUtc.toISO() ?? slotStartUtc.toJSDate().toISOString(),
          endsAt: slotEndUtc.toISO() ?? slotEndUtc.toJSDate().toISOString(),
          timezone: rule.timezone,
        };

        slots.set(`${slot.startsAt}:${slot.endsAt}`, slot);
      }
    }
  }

  for (const exception of exceptions) {
    if (exception.exceptionType !== "extraAvailability") {
      continue;
    }

    const slotTimezone = rules.find((rule) => rule.practitionerId === input.practitionerId)?.timezone ?? practitioner.timezone;
    const exceptionStart = DateTime.fromJSDate(exception.startsAt, { zone: "utc" });
    const exceptionEnd = DateTime.fromJSDate(exception.endsAt, { zone: "utc" });

    if (!exceptionStart.isValid || !exceptionEnd.isValid || exceptionEnd <= exceptionStart) {
      continue;
    }

    for (
      let slotStart = exceptionStart;
      slotStart.plus({ minutes: defaultSlotMinutes }) <= exceptionEnd;
      slotStart = slotStart.plus({ minutes: defaultSlotMinutes })
    ) {
      const slotEnd = slotStart.plus({ minutes: defaultSlotMinutes });

      if (slotStart < from || slotEnd > slotUpperBound) {
        continue;
      }

      const blockedByUnavailableException = exceptions.some((otherException) => {
        if (otherException.id === exception.id || otherException.exceptionType !== "unavailable") {
          return false;
        }

        return intervalOverlaps(
          slotStart,
          slotEnd,
          DateTime.fromJSDate(otherException.startsAt, { zone: "utc" }),
          DateTime.fromJSDate(otherException.endsAt, { zone: "utc" }),
        );
      });

      if (blockedByUnavailableException) {
        continue;
      }

      const blockedByBooking = activeBookings.some((booking) =>
        intervalOverlaps(
          slotStart,
          slotEnd,
          DateTime.fromJSDate(booking.startsAt, { zone: "utc" }),
          DateTime.fromJSDate(booking.endsAt, { zone: "utc" }),
        ),
      );

      if (blockedByBooking) {
        continue;
      }

      const slot: BookingSlot = {
        practitionerId: input.practitionerId,
        startsAt: slotStart.toISO() ?? slotStart.toJSDate().toISOString(),
        endsAt: slotEnd.toISO() ?? slotEnd.toJSDate().toISOString(),
        timezone: slotTimezone,
      };

      slots.set(`${slot.startsAt}:${slot.endsAt}`, slot);
    }
  }

  return Array.from(slots.values()).sort((left, right) => left.startsAt.localeCompare(right.startsAt));
}
