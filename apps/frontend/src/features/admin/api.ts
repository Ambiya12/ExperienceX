import { api } from "../../lib/api";

export interface AvailabilityRule {
  id: string;
  practitionerId: string;
  timezone: string;
  dayOfWeek: number;
  startLocal: string;
  endLocal: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  slotGranularityMins: number;
  isActive: boolean;
  createdAt: string;
}

export interface AvailabilityException {
  id: string;
  practitionerId: string;
  exceptionType: "unavailable" | "extraAvailability";
  startsAt: string;
  endsAt: string;
  reason: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  occurredAt: string;
}

export interface CreateAvailabilityRulePayload {
  practitionerId: string;
  timezone: string;
  dayOfWeek: number;
  startLocal: string;
  endLocal: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  slotGranularityMins: number;
  isActive?: boolean;
}

export interface CreateAvailabilityExceptionPayload {
  practitionerId: string;
  exceptionType: "unavailable" | "extraAvailability";
  startsAt: string;
  endsAt: string;
  reason?: string | null;
}

export const adminApi = {
  getAvailabilityRules: (practitionerId?: string) =>
    api.get<AvailabilityRule[]>(`/admin/availability-rules${practitionerId ? `?practitionerId=${encodeURIComponent(practitionerId)}` : ""}`),
  createAvailabilityRule: (payload: CreateAvailabilityRulePayload, csrfToken: string | null) =>
    api.post<AvailabilityRule>("/admin/availability-rules", payload, csrfToken),
  updateAvailabilityRule: (ruleId: string, payload: Partial<CreateAvailabilityRulePayload>, csrfToken: string | null) =>
    api.patch<AvailabilityRule>(`/admin/availability-rules/${ruleId}`, payload, csrfToken),
  deleteAvailabilityRule: (ruleId: string, csrfToken: string | null) =>
    api.delete<void>(`/admin/availability-rules/${ruleId}`, csrfToken),
  getAvailabilityExceptions: (practitionerId?: string) =>
    api.get<AvailabilityException[]>(`/admin/availability-exceptions${practitionerId ? `?practitionerId=${encodeURIComponent(practitionerId)}` : ""}`),
  createAvailabilityException: (payload: CreateAvailabilityExceptionPayload, csrfToken: string | null) =>
    api.post<AvailabilityException>("/admin/availability-exceptions", payload, csrfToken),
  updateAvailabilityException: (exceptionId: string, payload: Partial<CreateAvailabilityExceptionPayload>, csrfToken: string | null) =>
    api.patch<AvailabilityException>(`/admin/availability-exceptions/${exceptionId}`, payload, csrfToken),
  deleteAvailabilityException: (exceptionId: string, csrfToken: string | null) =>
    api.delete<void>(`/admin/availability-exceptions/${exceptionId}`, csrfToken),
  getAuditLogs: () => api.get<AuditLog[]>("/audit"),
};
