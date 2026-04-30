import { createHash, randomBytes, randomUUID } from "node:crypto";

import argon2 from "argon2";

import { env } from "../../config/env.js";
import { badRequest, conflict, notFound, unauthorized } from "../../shared/errors.js";
import type { AuthenticatedUser, PasswordResetTokenRecord, SessionRecord, UserRecord } from "../../shared/models.js";
import { store } from "../../shared/store.js";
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

function getUserByEmail(email: string): UserRecord | null {
  const normalizedEmail = normalizeEmail(email);
  const userId = store.userIdsByEmail.get(normalizedEmail);

  if (!userId) {
    return null;
  }

  return store.users.get(userId) ?? null;
}

export function getSessionContext(sessionToken: string): { user: AuthenticatedUser; session: SessionRecord } | null {
  const sessionHash = sha256(sessionToken);
  const sessionId = store.sessionIdsByHash.get(sessionHash);

  if (!sessionId) {
    return null;
  }

  const session = store.sessions.get(sessionId);

  if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
    return null;
  }

  const user = store.users.get(session.userId);

  if (!user || user.status !== "active") {
    return null;
  }

  session.lastSeenAt = new Date();

  return {
    user: createAuthenticatedUser(user),
    session,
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

  if (store.userIdsByEmail.has(normalizedEmail)) {
    throw conflict("An account with this email already exists");
  }

  const now = new Date();
  const user: UserRecord = {
    id: randomUUID(),
    email: normalizedEmail,
    passwordHash: await argon2.hash(input.password),
    role: "client",
    status: "active",
    firstName: input.firstName?.trim() || null,
    lastName: input.lastName?.trim() || null,
    timezone: input.timezone?.trim() || "UTC",
    createdAt: now,
    updatedAt: now,
    passwordChangedAt: now,
    lastLoginAt: null,
    failedLoginCount: 0,
    lastFailedLoginAt: null,
    lockedUntil: null,
  };

  store.users.set(user.id, user);
  store.userIdsByEmail.set(user.email, user.id);

  recordAuditEvent({
    actorUserId: user.id,
    action: "auth.signup",
    entityType: "user",
    entityId: user.id,
    metadata: { role: user.role },
  });

  return user;
}

export async function login(input: { email: string; password: string }): Promise<UserRecord> {
  const user = getUserByEmail(input.email);

  if (!user) {
    await argon2.hash(input.password);
    throw unauthorized("Invalid email or password");
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw unauthorized("Invalid email or password");
  }

  const isValidPassword = await argon2.verify(user.passwordHash, input.password);

  if (!isValidPassword || user.status !== "active") {
    user.failedLoginCount += 1;
    user.lastFailedLoginAt = new Date();

    if (user.failedLoginCount >= 5) {
      user.lockedUntil = nowPlusHours(1);
    }

    recordAuditEvent({
      actorUserId: user.id,
      action: "auth.login_failed",
      entityType: "user",
      entityId: user.id,
      metadata: { failedLoginCount: user.failedLoginCount },
    });

    throw unauthorized("Invalid email or password");
  }

  user.failedLoginCount = 0;
  user.lastFailedLoginAt = null;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  user.updatedAt = new Date();

  recordAuditEvent({
    actorUserId: user.id,
    action: "auth.login_succeeded",
    entityType: "user",
    entityId: user.id,
  });

  return user;
}

export function createSession(input: {
  userId: string;
  ip?: string | undefined;
  userAgent?: string | undefined;
  rotatedFromSessionId?: string | undefined;
}): { session: SessionRecord; token: string } {
  const sessionToken = randomBytes(32).toString("hex");
  const sessionHash = sha256(sessionToken);
  const now = new Date();
  const session: SessionRecord = {
    id: randomUUID(),
    userId: input.userId,
    sessionTokenHash: sessionHash,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: nowPlusHours(env.SESSION_TTL_HOURS),
    revokedAt: null,
    ipHash: input.ip ? sha256(input.ip) : null,
    userAgentHash: input.userAgent ? sha256(input.userAgent) : null,
    rotatedFromSessionId: input.rotatedFromSessionId ?? null,
  };

  store.sessions.set(session.id, session);
  store.sessionIdsByHash.set(sessionHash, session.id);

  recordAuditEvent({
    actorUserId: input.userId,
    action: "auth.session_created",
    entityType: "session",
    entityId: session.id,
  });

  return { session, token: sessionToken };
}

export function revokeSession(sessionId: string, actorUserId: string | null): void {
  const session = store.sessions.get(sessionId);

  if (!session || session.revokedAt) {
    return;
  }

  session.revokedAt = new Date();

  recordAuditEvent({
    actorUserId,
    action: "auth.session_revoked",
    entityType: "session",
    entityId: session.id,
  });
}

export function revokeAllSessionsForUser(userId: string, actorUserId: string | null): void {
  for (const session of store.sessions.values()) {
    if (session.userId === userId && !session.revokedAt) {
      session.revokedAt = new Date();
    }
  }

  recordAuditEvent({
    actorUserId,
    action: "auth.sessions_revoked_all",
    entityType: "user",
    entityId: userId,
  });
}

export function createPasswordResetToken(input: {
  email: string;
  ip?: string | undefined;
  userAgent?: string | undefined;
}): { issued: boolean; token?: string } {
  const user = getUserByEmail(input.email);

  if (!user) {
    return { issued: false };
  }

  for (const token of store.passwordResetTokens.values()) {
    if (token.userId === user.id && !token.usedAt && token.expiresAt.getTime() > Date.now()) {
      token.usedAt = new Date();
    }
  }

  const rawToken = randomBytes(32).toString("hex");
  const resetToken: PasswordResetTokenRecord = {
    id: randomUUID(),
    userId: user.id,
    tokenHash: sha256(rawToken),
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    usedAt: null,
    requestedIpHash: input.ip ? sha256(input.ip) : null,
    requestedUserAgentHash: input.userAgent ? sha256(input.userAgent) : null,
  };

  store.passwordResetTokens.set(resetToken.id, resetToken);
  store.passwordResetIdsByHash.set(resetToken.tokenHash, resetToken.id);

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
  const resetId = store.passwordResetIdsByHash.get(tokenHash);

  if (!resetId) {
    throw badRequest("Invalid or expired token");
  }

  const resetToken = store.passwordResetTokens.get(resetId);

  if (!resetToken || resetToken.usedAt || resetToken.expiresAt.getTime() <= Date.now()) {
    throw badRequest("Invalid or expired token");
  }

  const user = store.users.get(resetToken.userId);

  if (!user) {
    throw notFound("User not found");
  }

  user.passwordHash = await argon2.hash(input.newPassword);
  user.passwordChangedAt = new Date();
  user.updatedAt = new Date();
  user.failedLoginCount = 0;
  user.lastFailedLoginAt = null;
  user.lockedUntil = null;
  resetToken.usedAt = new Date();

  revokeAllSessionsForUser(user.id, user.id);

  recordAuditEvent({
    actorUserId: user.id,
    action: "auth.password_reset_completed",
    entityType: "user",
    entityId: user.id,
  });
}

export function getUserForSession(userId: string): UserRecord {
  const user = store.users.get(userId);

  if (!user) {
    throw notFound("User not found");
  }

  return user;
}
