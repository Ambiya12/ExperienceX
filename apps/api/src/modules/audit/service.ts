import type { AuditLogRecord } from "../../shared/models.js";
import { store } from "../../shared/store.js";

interface RecordAuditInput {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata?: Record<string, unknown>;
}

export function recordAuditEvent(input: RecordAuditInput): AuditLogRecord {
  const auditLog: AuditLogRecord = {
    id: store.nextAuditId(),
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    metadata: input.metadata ?? {},
    occurredAt: new Date(),
  };

  store.auditLogs.set(auditLog.id, auditLog);
  return auditLog;
}

export function listAuditEvents(filters: { actorUserId?: string; entityType?: string; entityId?: string }): AuditLogRecord[] {
  return Array.from(store.auditLogs.values())
    .filter((event) => {
      if (filters.actorUserId && event.actorUserId !== filters.actorUserId) {
        return false;
      }

      if (filters.entityType && event.entityType !== filters.entityType) {
        return false;
      }

      if (filters.entityId && event.entityId !== filters.entityId) {
        return false;
      }

      return true;
    })
    .sort((left, right) => right.occurredAt.getTime() - left.occurredAt.getTime());
}
