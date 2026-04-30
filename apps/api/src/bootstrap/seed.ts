import { randomUUID } from "node:crypto";

import argon2 from "argon2";

import { env } from "../config/env.js";
import type { UserRecord } from "../shared/models.js";
import { store } from "../shared/store.js";

import { recordAuditEvent } from "../modules/audit/service.js";

export async function seedDevelopmentData(): Promise<void> {
  if (!env.DEV_SEED_ADMIN_EMAIL || !env.DEV_SEED_ADMIN_PASSWORD) {
    return;
  }

  const normalizedEmail = env.DEV_SEED_ADMIN_EMAIL.trim().toLowerCase();
  const existingUserId = store.userIdsByEmail.get(normalizedEmail);

  if (existingUserId) {
    return;
  }

  const now = new Date();
  const user: UserRecord = {
    id: randomUUID(),
    email: normalizedEmail,
    passwordHash: await argon2.hash(env.DEV_SEED_ADMIN_PASSWORD),
    role: "admin",
    status: "active",
    firstName: "System",
    lastName: "Admin",
    timezone: "UTC",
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
    action: "auth.seeded_admin",
    entityType: "user",
    entityId: user.id,
    metadata: { email: user.email },
  });
}
