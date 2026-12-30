/**
 * Pure booking/availability logic (no imports — unit-testable with node:test).
 * The database partial unique index is the final anti-double-booking guard;
 * this logic gives users a clear answer before they pay a token.
 */
export type BookingStatus =
  | "enquiry" | "token_pending" | "token_paid" | "confirmed" | "completed" | "cancelled" | "refunded";

/** Statuses that lock a vendor's date (mirrors bookings_no_double_booking index). */
export const DATE_LOCKING_STATUSES: BookingStatus[] = ["token_paid", "confirmed"];

export interface ExistingBooking { vendorId: string; eventDate: string; status: BookingStatus }

export function isDateLocked(bookings: ExistingBooking[], vendorId: string, eventDate: string): boolean {
  return bookings.some(
    (b) => b.vendorId === vendorId && b.eventDate === eventDate && DATE_LOCKING_STATUSES.includes(b.status),
  );
}

export function canBookDate(input: {
  vendorId: string;
  eventDate: string; // yyyy-mm-dd
  blockedDates: string[];
  bookings: ExistingBooking[];
  today?: string; // yyyy-mm-dd, injectable for tests
}): { ok: boolean; reason?: string } {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate)) return { ok: false, reason: "Invalid date" };
  if (input.eventDate < today) return { ok: false, reason: "Date is in the past" };
  if (input.blockedDates.includes(input.eventDate)) return { ok: false, reason: "Vendor has blocked this date" };
  if (isDateLocked(input.bookings, input.vendorId, input.eventDate))
    return { ok: false, reason: "Date already booked with token paid" };
  return { ok: true };
}

/** Token is 20% of package price, rounded to nearest rupee. */
export function tokenAmountPkr(totalPkr: number, tokenRate = 0.2): number {
  if (totalPkr <= 0) return 0;
  return Math.round(totalPkr * tokenRate);
}

export function commissionPkr(totalPkr: number, commissionRate: number): number {
  if (totalPkr <= 0 || commissionRate <= 0) return 0;
  return Math.round(totalPkr * Math.min(commissionRate, 0.5));
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "vendor";
}
