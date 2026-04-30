export function serializeUser(user: { id: string; email: string; role: string; firstName: string | null; lastName: string | null; timezone: string }) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    timezone: user.timezone,
  };
}

export function serializePractitioner(practitioner: { id: string; displayName: string; timezone: string; isAcceptingBookings: boolean }) {
  return {
    id: practitioner.id,
    displayName: practitioner.displayName,
    timezone: practitioner.timezone,
    isAcceptingBookings: practitioner.isAcceptingBookings,
  };
}

export function serializeBooking(booking: {
  id: string;
  practitionerId: string;
  clientUserId: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  reason: string | null;
  bookedByUserId: string;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: booking.id,
    practitionerId: booking.practitionerId,
    clientUserId: booking.clientUserId,
    status: booking.status,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    timezone: booking.timezone,
    reason: booking.reason,
    bookedByUserId: booking.bookedByUserId,
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    cancellationReason: booking.cancellationReason,
    createdAt: booking.createdAt.toISOString(),
    updatedAt: booking.updatedAt.toISOString(),
  };
}

export function serializeVideoSession(videoSession: {
  id: string;
  bookingId: string;
  provider: string;
  providerMeetingId: string;
  status: string;
  expiresAt: Date | null;
  revokedAt: Date | null;
  revocationStatus: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: videoSession.id,
    bookingId: videoSession.bookingId,
    provider: videoSession.provider,
    providerMeetingId: videoSession.providerMeetingId,
    status: videoSession.status,
    expiresAt: videoSession.expiresAt?.toISOString() ?? null,
    revokedAt: videoSession.revokedAt?.toISOString() ?? null,
    revocationStatus: videoSession.revocationStatus,
    createdAt: videoSession.createdAt.toISOString(),
    updatedAt: videoSession.updatedAt.toISOString(),
  };
}

export function serializeVideoMeetingAccess(videoSession: {
  provider: string;
  status: string;
  hostJoinUrl: string | null;
  participantJoinUrl: string | null;
  expiresAt: Date | null;
  revocationStatus: string;
}) {
  return {
    provider: videoSession.provider,
    status: videoSession.status,
    hostJoinUrl: videoSession.hostJoinUrl,
    joinUrl: videoSession.participantJoinUrl,
    expiresAt: videoSession.expiresAt?.toISOString() ?? null,
    revocationStatus: videoSession.revocationStatus,
  };
}

export function serializeAuditLog(log: {
  id: number;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  occurredAt: Date;
}) {
  return {
    id: log.id,
    actorUserId: log.actorUserId,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    metadata: log.metadata,
    occurredAt: log.occurredAt.toISOString(),
  };
}
