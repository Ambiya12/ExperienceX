import { randomUUID } from "node:crypto";

import { notFound } from "../../shared/errors.js";
import type { BookingRecord, VideoSessionRecord } from "../../shared/models.js";
import { store } from "../../shared/store.js";
import { recordAuditEvent } from "../audit/service.js";

function buildJoinUrl(roomId: string, role: "host" | "participant"): string {
  return `https://zoom.example.local/${roomId}?role=${role}`;
}

export function ensureVideoSessionForBooking(booking: BookingRecord): VideoSessionRecord {
  const existingId = store.videoSessionIdsByBookingId.get(booking.id);

  if (existingId) {
    const existing = store.videoSessions.get(existingId);

    if (existing) {
      return existing;
    }
  }

  const roomId = `zoom_${randomUUID()}`;
  const videoSession: VideoSessionRecord = {
    id: randomUUID(),
    bookingId: booking.id,
    provider: "zoom",
    providerRoomId: roomId,
    hostJoinUrl: buildJoinUrl(roomId, "host"),
    participantJoinUrl: buildJoinUrl(roomId, "participant"),
    status: "ready",
    createdAt: new Date(),
  };

  store.videoSessions.set(videoSession.id, videoSession);
  store.videoSessionIdsByBookingId.set(booking.id, videoSession.id);

  recordAuditEvent({
    actorUserId: booking.bookedByUserId,
    action: "video.session_created",
    entityType: "video_session",
    entityId: videoSession.id,
    metadata: { bookingId: booking.id },
  });

  return videoSession;
}

export function getVideoSession(videoSessionId: string): VideoSessionRecord {
  const videoSession = store.videoSessions.get(videoSessionId);

  if (!videoSession) {
    throw notFound("Video session not found");
  }

  return videoSession;
}
