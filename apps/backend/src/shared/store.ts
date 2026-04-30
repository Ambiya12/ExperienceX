import { randomUUID } from "node:crypto";

import type {
  AuditLogRecord,
  AvailabilityExceptionRecord,
  AvailabilityRuleRecord,
  BookingRecord,
  PasswordResetTokenRecord,
  PractitionerRecord,
  SessionRecord,
  UserRecord,
  VideoSessionRecord,
} from "./models.js";

class InMemoryStore {
  public readonly users = new Map<string, UserRecord>();
  public readonly userIdsByEmail = new Map<string, string>();
  public readonly sessions = new Map<string, SessionRecord>();
  public readonly sessionIdsByHash = new Map<string, string>();
  public readonly passwordResetTokens = new Map<string, PasswordResetTokenRecord>();
  public readonly passwordResetIdsByHash = new Map<string, string>();
  public readonly practitioners = new Map<string, PractitionerRecord>();
  public readonly availabilityRules = new Map<string, AvailabilityRuleRecord>();
  public readonly availabilityExceptions = new Map<string, AvailabilityExceptionRecord>();
  public readonly bookings = new Map<string, BookingRecord>();
  public readonly videoSessions = new Map<string, VideoSessionRecord>();
  public readonly videoSessionIdsByBookingId = new Map<string, string>();
  public readonly auditLogs = new Map<number, AuditLogRecord>();

  private nextAuditIdValue = 1;

  public constructor() {
    const practitionerId = randomUUID();
    const createdAt = new Date();

    this.practitioners.set(practitionerId, {
      id: practitionerId,
      displayName: "Primary Practitioner",
      timezone: "UTC",
      isAcceptingBookings: true,
      createdAt,
    });

    for (const dayOfWeek of [1, 2, 3, 4, 5]) {
      const ruleId = randomUUID();

      this.availabilityRules.set(ruleId, {
        id: ruleId,
        practitionerId,
        timezone: "UTC",
        dayOfWeek,
        startLocal: "09:00",
        endLocal: "17:00",
        effectiveFrom: createdAt.toISOString().slice(0, 10),
        effectiveTo: null,
        slotGranularityMins: 30,
        isActive: true,
        createdAt,
      });
    }
  }

  public nextAuditId(): number {
    const id = this.nextAuditIdValue;
    this.nextAuditIdValue += 1;
    return id;
  }
}

export const store = new InMemoryStore();
