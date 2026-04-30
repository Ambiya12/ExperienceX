import { api } from "../../lib/api";

export interface BookingItem {
  id: string;
  practitionerId: string;
  clientUserId: string;
  status: "confirmed" | "cancelled";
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

export interface CreateBookingPayload {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  reason?: string;
}

export const bookingsApi = {
  getMine: () => api.get<BookingItem[]>("/bookings/me"),
  getById: (bookingId: string) => api.get<BookingItem>(`/bookings/${bookingId}`),
  create: (payload: CreateBookingPayload, csrfToken: string | null) =>
    api.post<{ booking: BookingItem; videoSessionId: string }>("/bookings/", payload, csrfToken),
  cancel: (bookingId: string, reason: string | undefined, csrfToken: string | null) =>
    api.post<BookingItem>(`/bookings/${bookingId}/cancel`, reason ? { reason } : {}, csrfToken),
  getAdminBookings: () => api.get<BookingItem[]>("/admin/bookings"),
};
