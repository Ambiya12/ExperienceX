import argon2 from "argon2";

import { env } from "../config/env.js";
import { prisma } from "../plugins/prisma.js";

import { recordAuditEvent } from "../modules/audit/service.js";

async function ensureDefaultPractitionerData(): Promise<void> {
  const [practitionerCount, ruleCount] = await Promise.all([prisma.practitioner.count(), prisma.availabilityRule.count()]);

  if (practitionerCount > 0 || ruleCount > 0) {
    return;
  }

  const today = new Date();
  const effectiveFrom = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const practitioner = await prisma.practitioner.create({
    data: {
      displayName: "Primary Practitioner",
      timezone: "UTC",
      isAcceptingBookings: true,
    },
  });

  await prisma.availabilityRule.createMany({
    data: [1, 2, 3, 4, 5].map((dayOfWeek) => ({
      practitionerId: practitioner.id,
      timezone: "UTC",
      dayOfWeek,
      startLocal: "09:00",
      endLocal: "17:00",
      effectiveFrom,
      effectiveTo: null,
      slotGranularityMins: 30,
      isActive: true,
    })),
  });

  recordAuditEvent({
    actorUserId: null,
    action: "system.default_practitioner_seeded",
    entityType: "practitioner",
    entityId: practitioner.id,
  });
}

export async function seedDevelopmentData(): Promise<void> {
  if (env.NODE_ENV !== "development") {
    return;
  }

  await ensureDefaultPractitionerData();

  if (!env.DEV_SEED_ADMIN_EMAIL || !env.DEV_SEED_ADMIN_PASSWORD) {
    return;
  }

  const normalizedEmail = env.DEV_SEED_ADMIN_EMAIL.trim().toLowerCase();
  const existingUser = await prisma.user.findUnique({
    where: {
      email: normalizedEmail,
    },
  });

  if (existingUser) {
    return;
  }

  const now = new Date();
  const user = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash: await argon2.hash(env.DEV_SEED_ADMIN_PASSWORD),
      role: "admin",
      status: "active",
      firstName: "System",
      lastName: "Admin",
      timezone: "UTC",
      passwordChangedAt: now,
    },
  });

  recordAuditEvent({
    actorUserId: user.id,
    action: "auth.seeded_admin",
    entityType: "user",
    entityId: user.id,
    metadata: { email: user.email },
  });
}
