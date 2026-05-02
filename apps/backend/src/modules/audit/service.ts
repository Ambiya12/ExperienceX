import type { Prisma } from "@prisma/client";

import type { AuditLogRecord } from "../../shared/models.js";
import { prisma } from "../../plugins/prisma.js";

interface RecordAuditInput {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata?: Record<string, unknown>;
}

function normalizeAuditLog(log: {
  id: bigint | number;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Prisma.JsonValue;
  occurredAt: Date;
}): AuditLogRecord {
  return {
    id: typeof log.id === "bigint" ? Number(log.id) : log.id,
    actorUserId: log.actorUserId,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    metadata: (log.metadata ?? {}) as Record<string, unknown>,
    occurredAt: log.occurredAt,
  };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function recordAuditEvent(input: RecordAuditInput): void {
  void prisma.auditLog
    .create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
      },
    })
    .catch(() => undefined);
}

export async function listAuditEvents(filters: {
  actorUserId?: string;
  entityType?: string;
  entityId?: string;
}): Promise<AuditLogRecord[]> {
  if ((filters.actorUserId && !isUuid(filters.actorUserId)) || (filters.entityId && !isUuid(filters.entityId))) {
    return [];
  }

  const where: Prisma.AuditLogWhereInput = {};

  if (filters.actorUserId !== undefined) {
    where.actorUserId = filters.actorUserId;
  }

  if (filters.entityType !== undefined) {
    where.entityType = filters.entityType;
  }

  if (filters.entityId !== undefined) {
    where.entityId = filters.entityId;
  }

  const auditLogs = await prisma.auditLog.findMany({
    where,
    orderBy: {
      occurredAt: "desc",
    },
  });

  return auditLogs.map(normalizeAuditLog);
}
