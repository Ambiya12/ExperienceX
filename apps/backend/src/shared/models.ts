export type UserRole = "client" | "admin";
export type UserStatus = "active" | "suspended";
export type AvailabilityExceptionType = "unavailable" | "extraAvailability";
export type BookingStatus = "pending" | "confirmed" | "cancelled" | "completed" | "no_show" | "rescheduled";
export type VideoProvider = "zoom";
export type VideoSessionStatus = "pending" | "ready" | "cancelled" | "expired" | "failed";
export type VideoRevocationStatus = "not_requested" | "pending" | "completed" | "failed";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  firstName: string | null;
  lastName: string | null;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
  passwordChangedAt: Date | null;
  lastLoginAt: Date | null;
  failedLoginCount: number;
  lastFailedLoginAt: Date | null;
  lockedUntil: Date | null;
}

export interface PractitionerRecord {
  id: string;
  displayName: string;
  timezone: string;
  isAcceptingBookings: boolean;
  createdAt: Date;
}

export interface SessionRecord {
  id: string;
  userId: string;
  sessionTokenHash: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  ipHash: string | null;
  userAgentHash: string | null;
  rotatedFromSessionId: string | null;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  requestedIpHash: string | null;
  requestedUserAgentHash: string | null;
}

export interface AvailabilityRuleRecord {
  id: string;
  practitionerId: string;
  timezone: string;
  dayOfWeek: number;
  startLocal: string;
  endLocal: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  slotGranularityMins: number;
  isActive: boolean;
  createdAt: Date;
}

export interface AvailabilityExceptionRecord {
  id: string;
  practitionerId: string;
  exceptionType: AvailabilityExceptionType;
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
  createdAt: Date;
}

export interface BookingRecord {
  id: string;
  practitionerId: string;
  clientUserId: string;
  status: BookingStatus;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  reason: string | null;
  bookedByUserId: string;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface VideoSessionRecord {
  id: string;
  bookingId: string;
  provider: VideoProvider;
  providerMeetingId: string;
  hostJoinUrl: string | null;
  participantJoinUrl: string | null;
  status: VideoSessionStatus;
  expiresAt: Date | null;
  revokedAt: Date | null;
  revocationStatus: VideoRevocationStatus;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditLogRecord {
  id: number;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  occurredAt: Date;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}
