import { api } from "../../lib/api";

export interface PractitionerItem {
  id: string;
  displayName: string;
  timezone: string;
  isAcceptingBookings: boolean;
}

export interface BookingSlot {
  practitionerId: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
}

export const availabilityApi = {
  getPractitioners: () => api.get<PractitionerItem[]>("/practitioners"),
  getBookingSlots: (practitionerId: string, from: string, to: string) =>
    api.get<BookingSlot[]>(`/practitioners/${practitionerId}/booking-slots?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
};
