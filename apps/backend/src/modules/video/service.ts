import { randomUUID } from "node:crypto";

import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";

import { env } from "../../config/env.js";
import { badRequest, notFound } from "../../shared/errors.js";
import type { BookingRecord, VideoProvider, VideoSessionRecord } from "../../shared/models.js";
import { prisma } from "../../plugins/prisma.js";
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

type DbClient = Pick<PrismaClient, "videoSession" | "booking">;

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

function getDbClient(client?: DbClient): DbClient {
  return client ?? prisma;
}

function toVideoSessionRecord(videoSession: {
  id: string;
  bookingId: string;
  provider: VideoSessionRecord["provider"];
  providerMeetingId: string;
  hostJoinUrl: string | null;
  participantJoinUrl: string | null;
  status: VideoSessionRecord["status"];
  expiresAt: Date | null;
  revokedAt: Date | null;
  revocationStatus: VideoSessionRecord["revocationStatus"];
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}): VideoSessionRecord {
  return {
    id: videoSession.id,
    bookingId: videoSession.bookingId,
    provider: videoSession.provider,
    providerMeetingId: videoSession.providerMeetingId,
    hostJoinUrl: videoSession.hostJoinUrl,
    participantJoinUrl: videoSession.participantJoinUrl,
    status: videoSession.status,
    expiresAt: videoSession.expiresAt,
    revokedAt: videoSession.revokedAt,
    revocationStatus: videoSession.revocationStatus,
    lastError: videoSession.lastError,
    createdAt: videoSession.createdAt,
    updatedAt: videoSession.updatedAt,
  };
}

async function getVideoSessionByBookingId(bookingId: string, client?: DbClient): Promise<VideoSessionRecord | null> {
  const videoSession = await getDbClient(client).videoSession.findUnique({
    where: {
      bookingId,
    },
  });

  return videoSession ? toVideoSessionRecord(videoSession) : null;
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function isMissingRecordError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025";
}

export async function provisionVideoSessionForConfirmedBooking(booking: BookingRecord, client?: DbClient): Promise<VideoSessionRecord> {
  if (booking.status !== "confirmed") {
    throw badRequest("Video sessions can only be created for confirmed bookings");
  }

  const db = getDbClient(client);
  const existing = await getVideoSessionByBookingId(booking.id, db);

  if (existing && existing.status !== "cancelled" && existing.status !== "expired" && existing.revocationStatus !== "completed") {
    return existing;
  }

  const now = new Date();
  let videoSession = existing;

  if (!videoSession) {
    try {
      const createdVideoSession = await db.videoSession.create({
        data: {
          bookingId: booking.id,
          provider: providerAdapter.provider,
          providerMeetingId: `pending_${randomUUID()}`,
          status: "pending",
          revocationStatus: "not_requested",
          createdAt: now,
          updatedAt: now,
        },
      });

      videoSession = toVideoSessionRecord(createdVideoSession);
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }

      const concurrentVideoSession = await getVideoSessionByBookingId(booking.id, db);

      if (!concurrentVideoSession) {
        throw error;
      }

      videoSession = concurrentVideoSession;
    }
  }

  if (videoSession.status === "ready") {
    return videoSession;
  }

  try {
    const remoteMeeting = await providerAdapter.createMeeting({
      bookingId: booking.id,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
    });

    const updatedVideoSession = await db.videoSession.update({
      where: {
        id: videoSession.id,
      },
      data: {
        providerMeetingId: remoteMeeting.providerMeetingId,
        hostJoinUrl: remoteMeeting.hostJoinUrl,
        participantJoinUrl: remoteMeeting.participantJoinUrl,
        status: "ready",
        expiresAt: remoteMeeting.expiresAt,
        revokedAt: null,
        revocationStatus: "not_requested",
        lastError: null,
        updatedAt: new Date(),
      },
    });

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_created",
      entityType: "video_session",
      entityId: updatedVideoSession.id,
      metadata: {
        bookingId: booking.id,
        provider: updatedVideoSession.provider,
        providerMeetingId: updatedVideoSession.providerMeetingId,
      },
    });

    return toVideoSessionRecord(updatedVideoSession);
  } catch (error) {
    if (!isMissingRecordError(error)) {
      await db.videoSession.update({
        where: {
          id: videoSession.id,
        },
        data: {
          status: "failed",
          lastError: error instanceof Error ? error.message : "Video provider error",
          updatedAt: new Date(),
        },
      });

      recordAuditEvent({
        actorUserId: booking.bookedByUserId,
        action: "video.session_creation_failed",
        entityType: "video_session",
        entityId: videoSession.id,
        metadata: {
          bookingId: booking.id,
          provider: providerAdapter.provider,
        },
      });
    }

    throw error;
  }
}

export async function expireVideoSessionForCancelledBooking(booking: BookingRecord, client?: DbClient): Promise<VideoSessionRecord | null> {
  const db = getDbClient(client);
  const videoSession = await getVideoSessionByBookingId(booking.id, db);

  if (!videoSession) {
    return null;
  }

  if (videoSession.status === "cancelled" || videoSession.status === "expired") {
    return videoSession;
  }

  await db.videoSession.update({
    where: {
      id: videoSession.id,
    },
    data: {
      revocationStatus: "pending",
      updatedAt: new Date(),
    },
  });

  try {
    if (videoSession.providerMeetingId && !videoSession.providerMeetingId.startsWith("pending_")) {
      await providerAdapter.revokeMeeting({ providerMeetingId: videoSession.providerMeetingId });
    }

    const cancelledVideoSession = await db.videoSession.update({
      where: {
        id: videoSession.id,
      },
      data: {
        status: "cancelled",
        revocationStatus: "completed",
        revokedAt: new Date(),
        expiresAt: new Date(),
        hostJoinUrl: null,
        participantJoinUrl: null,
        lastError: null,
        updatedAt: new Date(),
      },
    });

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_revoked",
      entityType: "video_session",
      entityId: cancelledVideoSession.id,
      metadata: {
        bookingId: booking.id,
        providerMeetingId: videoSession.providerMeetingId,
      },
    });

    return toVideoSessionRecord(cancelledVideoSession);
  } catch (error) {
    const failedVideoSession = await db.videoSession.update({
      where: {
        id: videoSession.id,
      },
      data: {
        revocationStatus: "failed",
        status: "expired",
        revokedAt: new Date(),
        expiresAt: new Date(),
        hostJoinUrl: null,
        participantJoinUrl: null,
        lastError: error instanceof Error ? error.message : "Video revocation failed",
        updatedAt: new Date(),
      },
    });

    recordAuditEvent({
      actorUserId: booking.bookedByUserId,
      action: "video.session_revocation_failed",
      entityType: "video_session",
      entityId: failedVideoSession.id,
      metadata: {
        bookingId: booking.id,
        providerMeetingId: videoSession.providerMeetingId,
      },
    });

    return toVideoSessionRecord(failedVideoSession);
  }
}

export async function getVideoSession(videoSessionId: string): Promise<VideoSessionRecord> {
  const videoSession = await prisma.videoSession.findUnique({
    where: {
      id: videoSessionId,
    },
  });

  if (!videoSession) {
    throw notFound("Video session not found");
  }

  return toVideoSessionRecord(videoSession);
}

export async function getVideoSessionForBooking(bookingId: string): Promise<VideoSessionRecord | null> {
  return getVideoSessionByBookingId(bookingId);
}
