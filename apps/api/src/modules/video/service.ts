import { randomUUID } from "node:crypto";

import { env } from "../../config/env.js";
import { badRequest, notFound } from "../../shared/errors.js";
import type { BookingRecord, VideoProvider, VideoSessionRecord } from "../../shared/models.js";
import { store } from "../../shared/store.js";
import { recordAuditEvent } from "../audit/service.js";

interface CreateMeetingInput {
  bookingId: string;
  startsAt: Date;
  endsAt: Date;
}

interface ProviderMeeting {
  providerMeetingId: string;
  participantJoinUrl: string;
  hostJoinUrl: string | null;
  expiresAt: Date | null;
}

interface VideoProviderAdapter {
  provider: VideoProvider;
  createMeeting(input: CreateMeetingInput): Promise<ProviderMeeting>;
  revokeMeeting(input: { providerMeetingId: string }): Promise<void>;
}

class ZoomVideoProvider implements VideoProviderAdapter {
  public readonly provider: VideoProvider = "zoom";

  public async createMeeting(input: CreateMeetingInput): Promise<ProviderMeeting> {
    const providerMeetingId = `zoom_${randomUUID()}`;
    const baseUrl = env.ZOOM_BASE_URL.replace(/\/$/, "");

    return {
      providerMeetingId,
      participantJoinUrl: `${baseUrl}/${providerMeetingId}?role=participant&bookingId=${input.bookingId}`,
      hostJoinUrl: `${baseUrl}/${providerMeetingId}?role=host&bookingId=${input.bookingId}`,
      expiresAt: new Date(input.endsAt.getTime() + env.VIDEO_MEETING_TTL_MINUTES * 60 * 1000),
    };
  }

  public async revokeMeeting(_input: { providerMeetingId: string }): Promise<void> {
    return Promise.resolve();
  }
}

const providerAdapter: VideoProviderAdapter = new ZoomVideoProvider();

function getVideoSessionByBookingId(bookingId: string): VideoSessionRecord | null {
  const existingId = store.videoSessionIdsByBookingId.get(bookingId);

  if (!existingId) {
    return null;
  }

  return store.videoSessions.get(existingId) ?? null;
}

export async function provisionVideoSessionForConfirmedBooking(booking: BookingRecord): Promise<VideoSessionRecord> {
  if (booking.status !== "confirmed") {
    throw badRequest("Video sessions can only be created for confirmed bookings");
  }

  const existing = getVideoSessionByBookingId(booking.id);

  if (existing && existing.status !== "cancelled" && existing.status !== "expired") {
    return existing;
  }

  const now = new Date();
  const videoSession: VideoSessionRecord = {
    id: existing?.id ?? randomUUID(),
    bookingId: booking.id,
    provider: providerAdapter.provider,
    providerMeetingId: existing?.providerMeetingId ?? "pending",
    hostJoinUrl: null,
    participantJoinUrl: null,
    status: "pending",
    expiresAt: null,
    revokedAt: null,
    revocationStatus: "not_requested",
    lastError: null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  store.videoSessions.set(videoSession.id, videoSession);
  store.videoSessionIdsByBookingId.set(booking.id, videoSession.id);

  try {
    const remoteMeeting = await providerAdapter.createMeeting({
      bookingId: booking.id,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
    });

    videoSession.providerMeetingId = remoteMeeting.providerMeetingId;
    videoSession.hostJoinUrl = remoteMeeting.hostJoinUrl;
    videoSession.participantJoinUrl = remoteMeeting.participantJoinUrl;
    videoSession.status = "ready";
    videoSession.expiresAt = remoteMeeting.expiresAt;
    videoSession.lastError = null;
    videoSession.updatedAt = new Date();

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_created",
      entityType: "video_session",
      entityId: videoSession.id,
      metadata: {
        bookingId: booking.id,
        provider: videoSession.provider,
        providerMeetingId: videoSession.providerMeetingId,
      },
    });

    return videoSession;
  } catch (error) {
    videoSession.status = "failed";
    videoSession.lastError = error instanceof Error ? error.message : "Video provider error";
    videoSession.updatedAt = new Date();

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_creation_failed",
      entityType: "video_session",
      entityId: videoSession.id,
      metadata: {
        bookingId: booking.id,
        provider: videoSession.provider,
      },
    });

    throw error;
  }
}

export async function expireVideoSessionForCancelledBooking(booking: BookingRecord): Promise<VideoSessionRecord | null> {
  const videoSession = getVideoSessionByBookingId(booking.id);

  if (!videoSession) {
    return null;
  }

  if (videoSession.status === "cancelled" || videoSession.status === "expired") {
    return videoSession;
  }

  videoSession.revocationStatus = "pending";
  videoSession.updatedAt = new Date();

  try {
    if (videoSession.providerMeetingId !== "pending") {
      await providerAdapter.revokeMeeting({ providerMeetingId: videoSession.providerMeetingId });
    }

    videoSession.status = "cancelled";
    videoSession.revocationStatus = "completed";
    videoSession.revokedAt = new Date();
    videoSession.expiresAt = new Date();
    videoSession.hostJoinUrl = null;
    videoSession.participantJoinUrl = null;
    videoSession.lastError = null;
    videoSession.updatedAt = new Date();

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_revoked",
      entityType: "video_session",
      entityId: videoSession.id,
      metadata: {
        bookingId: booking.id,
        providerMeetingId: videoSession.providerMeetingId,
      },
    });

    return videoSession;
  } catch (error) {
    videoSession.revocationStatus = "failed";
    videoSession.status = "expired";
    videoSession.revokedAt = new Date();
    videoSession.expiresAt = new Date();
    videoSession.hostJoinUrl = null;
    videoSession.participantJoinUrl = null;
    videoSession.lastError = error instanceof Error ? error.message : "Video revocation failed";
    videoSession.updatedAt = new Date();

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_revocation_failed",
      entityType: "video_session",
      entityId: videoSession.id,
      metadata: {
        bookingId: booking.id,
        providerMeetingId: videoSession.providerMeetingId,
      },
    });

    return videoSession;
  }
}

export function getVideoSession(videoSessionId: string): VideoSessionRecord {
  const videoSession = store.videoSessions.get(videoSessionId);

  if (!videoSession) {
    throw notFound("Video session not found");
  }

  return videoSession;
}

export function getVideoSessionForBooking(bookingId: string): VideoSessionRecord | null {
  return getVideoSessionByBookingId(bookingId);
}
