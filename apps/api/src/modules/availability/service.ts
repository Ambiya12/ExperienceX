import { badRequest, notFound } from "../../shared/errors.js";
import type { AvailabilityExceptionRecord, AvailabilityRuleRecord, PractitionerRecord } from "../../shared/models.js";
import { store } from "../../shared/store.js";

export interface BookingSlot {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
}

export function listPractitioners(): PractitionerRecord[] {
  return Array.from(store.practitioners.values()).sort((left, right) => left.displayName.localeCompare(right.displayName));
}

export function getPractitioner(practitionerId: string): PractitionerRecord {
  const practitioner = store.practitioners.get(practitionerId);

  if (!practitioner) {
    throw notFound("Practitioner not found");
  }

  return practitioner;
}

export function listAvailabilityRules(practitionerId?: string): AvailabilityRuleRecord[] {
  return Array.from(store.availabilityRules.values()).filter((rule) => (practitionerId ? rule.practitionerId === practitionerId : true));
}

export function listAvailabilityExceptions(filters: { practitionerId?: string; from?: string; to?: string }): AvailabilityExceptionRecord[] {
  const from = filters.from ? new Date(filters.from) : null;
  const to = filters.to ? new Date(filters.to) : null;

  return Array.from(store.availabilityExceptions.values())
    .filter((exception) => {
      if (filters.practitionerId && exception.practitionerId !== filters.practitionerId) {
        return false;
      }

      if (from && exception.endsAt < from) {
        return false;
      }

      if (to && exception.startsAt > to) {
        return false;
      }

      return true;
    })
    .sort((left, right) => left.startsAt.getTime() - right.startsAt.getTime());
}

function parseTimeToMinutes(value: string): number {
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);

  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    throw badRequest("Invalid time value");
  }

  return hours * 60 + minutes;
}

function formatDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function toUtcDate(dateString: string, minutesOfDay: number): Date {
  const base = new Date(`${dateString}T00:00:00.000Z`);
  return new Date(base.getTime() + minutesOfDay * 60 * 1000);
}

export function listBookingSlots(input: { practitionerId: string; from: string; to: string }): BookingSlot[] {
  const practitioner = getPractitioner(input.practitionerId);

  if (!practitioner.isAcceptingBookings) {
    return [];
  }

  const fromDate = new Date(input.from);
  const toDate = new Date(input.to);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime()) || fromDate > toDate) {
    throw badRequest("Invalid date range");
  }

  const rules = Array.from(store.availabilityRules.values()).filter(
    (rule) => rule.practitionerId === input.practitionerId && rule.isActive,
  );
  const exceptions = Array.from(store.availabilityExceptions.values()).filter(
    (exception) => exception.practitionerId === input.practitionerId,
  );
  const bookings = Array.from(store.bookings.values()).filter(
    (booking) => booking.practitionerId === input.practitionerId && booking.status === "confirmed",
  );
  const slots: BookingSlot[] = [];
  const cursor = new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth(), fromDate.getUTCDate()));
  const end = new Date(Date.UTC(toDate.getUTCFullYear(), toDate.getUTCMonth(), toDate.getUTCDate()));

  while (cursor <= end) {
    const day = cursor.getUTCDay();
    const dayString = formatDateUtc(cursor);

    for (const rule of rules) {
      if (rule.dayOfWeek !== day) {
        continue;
      }

      if (rule.effectiveFrom > dayString || (rule.effectiveTo && rule.effectiveTo < dayString)) {
        continue;
      }

      const startMinutes = parseTimeToMinutes(rule.startLocal);
      const endMinutes = parseTimeToMinutes(rule.endLocal);

      for (let minutes = startMinutes; minutes + rule.slotGranularityMins <= endMinutes; minutes += rule.slotGranularityMins) {
        const startsAt = toUtcDate(dayString, minutes);
        const endsAt = new Date(startsAt.getTime() + rule.slotGranularityMins * 60 * 1000);

        if (startsAt < fromDate || endsAt > new Date(toDate.getTime() + 24 * 60 * 60 * 1000)) {
          continue;
        }

        const blockedByException = exceptions.some((exception) => {
          const overlaps = startsAt < exception.endsAt && endsAt > exception.startsAt;

          if (!overlaps) {
            return false;
          }

          return exception.exceptionType === "unavailable";
        });

        if (blockedByException) {
          continue;
        }

        const blockedByBooking = bookings.some((booking) => startsAt < booking.endsAt && endsAt > booking.startsAt);

        if (blockedByBooking) {
          continue;
        }

        slots.push({
          practitionerId: input.practitionerId,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          timezone: rule.timezone,
        });
      }
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return slots;
}
