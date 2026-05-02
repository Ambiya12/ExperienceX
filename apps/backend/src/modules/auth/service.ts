import { createHash, randomBytes } from "node:crypto";

import { Prisma } from "@prisma/client";
import argon2 from "argon2";

import { env } from "../../config/env.js";
import { badRequest, conflict, notFound, unauthorized } from "../../shared/errors.js";
import type { AuthenticatedUser, SessionRecord, UserRecord } from "../../shared/models.js";
import { prisma } from "../../plugins/prisma.js";
import { recordAuditEvent } from "../audit/service.js";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function createAuthenticatedUser(user: UserRecord): AuthenticatedUser {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
  };
}

function nowPlusHours(hours: number): Date {
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

function toUserRecord(user: {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRecord["role"];
  status: UserRecord["status"];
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
}): UserRecord {
  return {
    id: user.id,
    email: user.email,
    passwordHash: user.passwordHash,
    role: user.role,
    status: user.status,
    firstName: user.firstName,
    lastName: user.lastName,
    timezone: user.timezone,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
    passwordChangedAt: user.passwordChangedAt,
    lastLoginAt: user.lastLoginAt,
    failedLoginCount: user.failedLoginCount,
    lastFailedLoginAt: user.lastFailedLoginAt,
    lockedUntil: user.lockedUntil,
  };
}

function toSessionRecord(session: {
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
}): SessionRecord {
  return {
    id: session.id,
    userId: session.userId,
    sessionTokenHash: session.sessionTokenHash,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
    revokedAt: session.revokedAt,
    ipHash: session.ipHash,
    userAgentHash: session.userAgentHash,
    rotatedFromSessionId: session.rotatedFromSessionId,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function getUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: {
      email: normalizeEmail(email),
    },
  });
}

export async function getSessionContext(sessionToken: string): Promise<{ user: AuthenticatedUser; session: SessionRecord } | null> {
  const sessionHash = sha256(sessionToken);
  const session = await prisma.session.findUnique({
    where: {
      sessionTokenHash: sessionHash,
    },
    include: {
      user: true,
    },
  });

  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now() || session.user.status !== "active") {
    return null;
  }

  const lastSeenAt = new Date();

  void prisma.session
    .update({
      where: {
        id: session.id,
      },
      data: {
        lastSeenAt,
      },
    })
    .catch(() => undefined);

  return {
    user: createAuthenticatedUser(toUserRecord(session.user)),
    session: toSessionRecord({
      ...session,
      lastSeenAt,
    }),
  };
}

export async function signup(input: {
  email: string;
  password: string;
  firstName?: string | undefined;
  lastName?: string | undefined;
  timezone?: string | undefined;
}): Promise<UserRecord> {
  const normalizedEmail = normalizeEmail(input.email);
  const passwordHash = await argon2.hash(input.password);
  const now = new Date();

  try {
    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          role: "client",
          status: "active",
          firstName: input.firstName?.trim() || null,
          lastName: input.lastName?.trim() || null,
          timezone: input.timezone?.trim() || "UTC",
          passwordChangedAt: now,
        },
      });

      await tx.client.create({
        data: {
          userId: createdUser.id,
        },
      });

      return createdUser;
    });

    recordAuditEvent({
      actorUserId: user.id,
      action: "auth.signup",
      entityType: "user",
      entityId: user.id,
      metadata: { role: user.role },
    });

    return toUserRecord(user);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw conflict("An account with this email already exists");
    }

    throw error;
  }
}

export async function login(input: { email: string; password: string }): Promise<UserRecord> {
  const user = await getUserByEmail(input.email);

  if (!user) {
    await argon2.hash(input.password);
    throw unauthorized("Invalid email or password");
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw unauthorized("Invalid email or password");
  }

  const isValidPassword = await argon2.verify(user.passwordHash, input.password);

  if (!isValidPassword || user.status !== "active") {
    const failedLoginCount = user.failedLoginCount + 1;

    await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        failedLoginCount,
        lastFailedLoginAt: new Date(),
        lockedUntil: failedLoginCount >= 5 ? nowPlusHours(1) : null,
      },
    });

    recordAuditEvent({
      actorUserId: user.id,
      action: "auth.login_failed",
      entityType: "user",
      entityId: user.id,
      metadata: { failedLoginCount },
    });

    throw unauthorized("Invalid email or password");
  }

  const updatedUser = await prisma.user.update({
    where: {
      id: user.id,
    },
    data: {
      failedLoginCount: 0,
      lastFailedLoginAt: null,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });

  recordAuditEvent({
    actorUserId: updatedUser.id,
    action: "auth.login_succeeded",
    entityType: "user",
    entityId: updatedUser.id,
  });

  return toUserRecord(updatedUser);
}

export async function createSession(input: {
  userId: string;
  ip?: string | undefined;
  userAgent?: string | undefined;
  rotatedFromSessionId?: string | undefined;
}): Promise<{ session: SessionRecord; token: string }> {
  const sessionToken = randomBytes(32).toString("hex");
  const sessionHash = sha256(sessionToken);
  const now = new Date();
  const session = await prisma.session.create({
    data: {
      userId: input.userId,
      sessionTokenHash: sessionHash,
      createdAt: now,
      lastSeenAt: now,
      expiresAt: nowPlusHours(env.SESSION_TTL_HOURS),
      ipHash: input.ip ? sha256(input.ip) : null,
      userAgentHash: input.userAgent ? sha256(input.userAgent) : null,
      rotatedFromSessionId: input.rotatedFromSessionId ?? null,
    },
  });

  recordAuditEvent({
    actorUserId: input.userId,
    action: "auth.session_created",
    entityType: "session",
    entityId: session.id,
  });

  return { session: toSessionRecord(session), token: sessionToken };
}

export async function revokeSession(sessionId: string, actorUserId: string | null): Promise<void> {
  const result = await prisma.session.updateMany({
    where: {
      id: sessionId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  if (result.count === 0) {
    return;
  }

  recordAuditEvent({
    actorUserId,
    action: "auth.session_revoked",
    entityType: "session",
    entityId: sessionId,
  });
}

export async function revokeAllSessionsForUser(userId: string, actorUserId: string | null): Promise<void> {
  await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  recordAuditEvent({
    actorUserId,
    action: "auth.sessions_revoked_all",
    entityType: "user",
    entityId: userId,
  });
}

export async function createPasswordResetToken(input: {
  email: string;
  ip?: string | undefined;
  userAgent?: string | undefined;
}): Promise<{ issued: boolean; token?: string }> {
  const user = await getUserByEmail(input.email);

  if (!user) {
    return { issued: false };
  }

  const rawToken = randomBytes(32).toString("hex");
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        usedAt: now,
      },
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawToken),
        createdAt: now,
        expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
        requestedIpHash: input.ip ? sha256(input.ip) : null,
        requestedUserAgentHash: input.userAgent ? sha256(input.userAgent) : null,
      },
    });
  });

  recordAuditEvent({
    actorUserId: user.id,
    action: "auth.password_reset_requested",
    entityType: "user",
    entityId: user.id,
  });

  return { issued: true, token: rawToken };
}

export async function resetPassword(input: { token: string; newPassword: string }): Promise<void> {
  const tokenHash = sha256(input.token);
  const passwordHash = await argon2.hash(input.newPassword);
  const now = new Date();

  const userId = await prisma.$transaction(async (tx) => {
    const resetToken = await tx.passwordResetToken.findUnique({
      where: {
        tokenHash,
      },
    });

    if (!resetToken || resetToken.usedAt || resetToken.expiresAt.getTime() <= now.getTime()) {
      throw badRequest("Invalid or expired token");
    }

    const user = await tx.user.findUnique({
      where: {
        id: resetToken.userId,
      },
    });

    if (!user) {
      throw notFound("User not found");
    }

    const consumedToken = await tx.passwordResetToken.updateMany({
      where: {
        id: resetToken.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    if (consumedToken.count !== 1) {
      throw badRequest("Invalid or expired token");
    }

    await tx.user.update({
      where: {
        id: user.id,
      },
      data: {
        passwordHash,
        passwordChangedAt: now,
        failedLoginCount: 0,
        lastFailedLoginAt: null,
        lockedUntil: null,
      },
    });

    await tx.session.updateMany({
      where: {
        userId: user.id,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    return user.id;
  });

  recordAuditEvent({
    actorUserId: userId,
    action: "auth.sessions_revoked_all",
    entityType: "user",
    entityId: userId,
  });

  recordAuditEvent({
    actorUserId: userId,
    action: "auth.password_reset_completed",
    entityType: "user",
    entityId: userId,
  });
}

export async function getUserForSession(userId: string): Promise<UserRecord> {
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
  });

  if (!user) {
    throw notFound("User not found");
  }

  return toUserRecord(user);
}
