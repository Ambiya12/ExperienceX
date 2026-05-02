export const queryKeys = {
  session: ["session"] as const,
  practitioners: ["practitioners"] as const,
  bookingSlots: (practitionerId: string | null, from: string, to: string) =>
    ["booking-slots", practitionerId, from, to] as const,
  bookingsMe: ["bookings", "me"] as const,
  booking: (bookingId: string) => ["booking", bookingId] as const,
  meetingAccess: (bookingId: string) => ["booking", bookingId, "meeting-access"] as const,
  adminBookings: ["admin", "bookings"] as const,
  availabilityRules: (practitionerId?: string) => ["admin", "availability-rules", practitionerId ?? "all"] as const,
  availabilityExceptions: (practitionerId?: string) => ["admin", "availability-exceptions", practitionerId ?? "all"] as const,
  audit: ["audit"] as const,
};
