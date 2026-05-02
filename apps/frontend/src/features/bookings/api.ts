import { api } from "../../lib/api";

function createIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export interface BookingItem {
  id: string;
  practitionerId: string;
  clientUserId: string;
  status: "pending" | "confirmed" | "cancelled" | "completed" | "no_show" | "rescheduled";
  startsAt: string;
  endsAt: string;
  timezone: string;
  reason: string | null;
  bookedByUserId: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingMeetingSummary {
  provider: "zoom";
  status: "pending" | "ready" | "cancelled" | "expired" | "failed";
  providerMeetingId: string;
  expiresAt: string | null;
  revocationStatus: "not_requested" | "pending" | "completed" | "failed";
}

export interface BookingMeetingAccess {
  provider: "zoom";
  status: "pending" | "ready" | "cancelled" | "expired" | "failed";
  joinUrl: string | null;
  expiresAt: string | null;
  revocationStatus: "not_requested" | "pending" | "completed" | "failed";
}

export interface BookingDetails extends BookingItem {
  meeting: BookingMeetingSummary | null;
}

export interface CreateBookingResponse {
  booking: BookingItem;
  videoSessionId: string | null;
  meeting: BookingMeetingSummary | null;
}

export interface CreateBookingPayload {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  reason?: string;
}

export const bookingsApi = {
  getMine: () => api.get<BookingItem[]>("/bookings/me"),
  getById: (bookingId: string) => api.get<BookingDetails>(`/bookings/${bookingId}`),
  create: (payload: CreateBookingPayload, csrfToken: string | null) =>
    api.post<CreateBookingResponse>("/bookings/", payload, csrfToken, {
      "Idempotency-Key": createIdempotencyKey(),
    }),
  cancel: (bookingId: string, reason: string | undefined, csrfToken: string | null) =>
    api.post<BookingDetails>(`/bookings/${bookingId}/cancel`, reason ? { reason } : {}, csrfToken),
  getMeetingAccess: (bookingId: string) => api.get<BookingMeetingAccess>(`/video-sessions/booking/${bookingId}/access`),
  getAdminBookings: () => api.get<BookingItem[]>("/admin/bookings"),
  updateAdminBooking: (bookingId: string, payload: { status?: "confirmed" | "cancelled"; cancellationReason?: string | null }, csrfToken: string | null) =>
    api.patch<BookingItem>(`/admin/bookings/${bookingId}`, payload, csrfToken),
};
