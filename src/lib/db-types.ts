/**
 * Supabase row types (hand-maintained mirror of supabase/migrations/*).
 * At connection time replace/verify with `supabase gen types typescript`
 * output — shapes here intentionally match the migrations so that swap is
 * mechanical. Client payload types are the API response shapes built from
 * these rows (contact/NIC secret columns are deliberately absent).
 */
import type { NicStatus, Role } from "./types";

export type BookingStatus =
  | "enquiry" | "token_pending" | "token_paid" | "confirmed"
  | "completed" | "cancelled" | "refunded";
export type VendorStatus = "draft" | "pending_review" | "approved" | "suspended";
export type PaymentStatus = "pending" | "verified" | "rejected" | "refunded";
export type PlanCode = "free" | "featured_monthly" | "featured_season";

export interface ProfileRow {
  id: string; full_name: string | null; phone: string | null; avatar_url: string | null;
  created_at: string; updated_at: string;
}
export interface UserRoleRow { user_id: string; role: Role }
export interface CityRow { id: string; name: string; slug: string; is_active: boolean }
export interface CategoryRow { id: string; name: string; slug: string; sort_order: number }

export interface NicVerificationRow {
  id: string; user_id: string; status: NicStatus;
  full_name: string | null;
  cnic_masked: string | null; date_of_birth: string | null; expiry_date: string | null;
  ocr_confidence: number | null; ocr_provider: string | null;
  reviewed_by: string | null; reviewed_at: string | null; rejection_reason: string | null;
  image_delete_after: string | null; images_deleted_at: string | null;
  created_at: string; updated_at: string;
  // cnic_encrypted / cnic_hash / front_path / back_path: server-only columns,
  // revoked from anon/authenticated in migration 0003 — never typed for clients.
}

export interface VendorRow {
  id: string; owner_id: string; slug: string; business_name: string;
  category_id: string; city_id: string; area: string | null;
  description: string | null; capacity: number | null;
  starting_price_pkr: number; commission_rate: number;
  status: VendorStatus; is_demo: boolean;
  featured_until: string | null; plan_code: PlanCode;
  created_at: string; updated_at: string;
  // contact_phone / whatsapp: server-only (column-revoked), absent here.
}
export interface VendorPackageRow {
  id: string; vendor_id: string; name: string; description: string | null;
  price_pkr: number; is_active: boolean; created_at: string;
}
export interface VendorImageRow {
  id: string; vendor_id: string; url: string;
  cloudinary_public_id: string; sort_order: number; created_at: string;
}
export interface AvailabilityBlockRow {
  id: string; vendor_id: string; blocked_date: string;
  reason: string | null; created_at: string;
}
export interface ReviewRow {
  id: string; vendor_id: string; customer_id: string; booking_id: string;
  rating: number; body: string | null; created_at: string;
}
/** Public vendor join shape selected in vendors-repo (no contact columns). */
export interface PublicVendorJoinRow {
  id: string; slug: string; business_name: string; area: string | null;
  description: string | null; capacity: number | null;
  starting_price_pkr: number; commission_rate: number; is_demo: boolean;
  featured_until: string | null; plan_code: PlanCode | null;
  cities: { name: string } | null;
  categories: { name: string } | null;
  vendor_packages: Pick<VendorPackageRow, "id" | "name" | "description" | "price_pkr" | "is_active">[];
  vendor_images: Pick<VendorImageRow, "url" | "sort_order">[];
  availability_blocks: Pick<AvailabilityBlockRow, "blocked_date">[];
  reviews: Pick<ReviewRow, "id" | "rating" | "body" | "created_at">[];
}
export interface BookingDateLockRow { vendor_id: string; event_date: string }

export interface BookingRow {
  id: string; booking_code: string; customer_id: string; vendor_id: string;
  package_id: string | null; event_date: string; guest_count: number | null;
  total_pkr: number; token_pkr: number; commission_pkr: number;
  coupon_code: string | null; discount_pkr: number;
  status: BookingStatus; hold_expires_at: string | null;
  cancelled_at: string | null; cancelled_by: string | null; cancel_reason: string | null;
  refund_pkr: number; refund_status: string;
  dispute_status: string; dispute_reason: string | null;
  created_at: string; updated_at: string;
}
/** Customer dashboard booking payload (GET /api/bookings). */
export interface MyBooking extends Pick<BookingRow,
  "id" | "booking_code" | "event_date" | "guest_count" | "total_pkr" | "token_pkr"
  | "status" | "dispute_status" | "refund_pkr" | "refund_status" | "hold_expires_at" | "created_at"> {
  vendors: { business_name: string; slug: string; city_id: string } | null;
}
/** Vendor-desk booking payload (GET /api/vendor/bookings). */
export type VendorBookingRow = Pick<BookingRow,
  "id" | "booking_code" | "event_date" | "guest_count" | "total_pkr"
  | "token_pkr" | "commission_pkr" | "status" | "created_at">;

export interface PaymentRow {
  id: string; booking_id: string; provider: string; provider_ref: string | null;
  amount_pkr: number; status: PaymentStatus;
  verified_by: string | null; verified_at: string | null; created_at: string;
}
export interface AdminPaymentRow extends PaymentRow {
  bookings: {
    booking_code: string; event_date: string; total_pkr: number; token_pkr: number;
    commission_pkr: number; customer_id: string; vendor_id: string;
    vendors: { business_name: string; owner_id: string } | null;
  } | null;
}

export interface NotificationRow {
  id: string; user_id: string; kind: string; title: string;
  body: string | null; body_ur: string | null; booking_id: string | null;
  read_at: string | null; created_at: string;
}
export interface MessageOutboxRow {
  id: string; user_id: string | null; booking_id: string | null;
  channel: "whatsapp" | "email"; template: string; body: string; body_ur: string | null;
  status: "queued" | "sending" | "sent" | "failed" | "cancelled";
  attempts: number; next_attempt_at: string | null;
  provider_message_id: string | null; last_error: string | null;
  created_at: string; sent_at: string | null;
}
export interface ReminderRow {
  id: string; booking_id: string; kind: string; remind_on: string;
  channel: string; status: string; queued_at: string | null;
  sent_at: string | null; created_at: string;
}

export interface ChecklistItemRow {
  id: string; user_id: string; title: string; done: boolean;
  due_on: string | null; sort_order: number; created_at: string;
}
export interface BudgetItemRow {
  id: string; user_id: string; category: string;
  planned_pkr: number; actual_pkr: number; booking_id: string | null;
  created_at: string; updated_at: string;
}
export interface GuestGroupRow {
  id: string; user_id: string; name: string;
  invited: number; confirmed: number; created_at: string;
}

/* ---------- Phase 4: plans, subscriptions, settings, coupons ---------- */
export interface VendorPlanRow {
  code: PlanCode; name: string; price_pkr: number; period_days: number;
  featured: boolean; max_photos: number; max_packages: number;
  perks: string[]; is_active: boolean; sort_order: number;
}
export interface VendorSubscriptionRow {
  id: string; vendor_id: string; plan_code: PlanCode;
  status: "active" | "expired" | "cancelled" | "past_due";
  starts_at: string; ends_at: string | null;
  amount_pkr: number; provider_ref: string | null;
  created_at: string; updated_at: string;
}
export interface PlatformSettingRow {
  key: string; value: unknown; updated_by: string | null; updated_at: string;
}
export interface CouponRow {
  id: string; code: string; description: string | null;
  kind: "percent" | "fixed"; value: number;
  min_total_pkr: number; max_discount_pkr: number | null;
  starts_at: string | null; ends_at: string | null;
  max_uses: number | null; uses_count: number; per_user_limit: number | null;
  vendor_id: string | null; category: string | null; city: string | null;
  is_active: boolean; created_at: string; updated_at: string;
}
export interface CouponRedemptionRow {
  id: string; coupon_id: string; user_id: string; booking_id: string | null;
  discount_pkr: number; created_at: string;
}
export interface WebhookEventRow {
  id: string; provider: string; event_id: string; event_type: string;
  payload: unknown; status: "received" | "processed" | "ignored" | "failed";
  created_at: string; processed_at: string | null;
}


/** aggregateAnalytics() output (phase3-logic.mjs). */
export interface Analytics {
  totalBookings: number; paidBookings: number; tokenCollectedPkr: number;
  commissionPkr: number; grossPkr: number; disputesOpen: number;
  vendorsByCity: Record<string, number>; vendorsByCategory: Record<string, number>;
  bookingsByStatus: Record<string, number>; nicByStatus: Record<string, number>;
}
/** payoutStatement() output (phase3-logic.mjs). */
export interface PayoutRow {
  code: string; eventDate: string; status: string; totalPkr: number;
  tokenPkr: number; commissionPkr: number; payoutDuePkr: number;
}
export interface PayoutStatement {
  rows: PayoutRow[];
  totals: { grossPkr: number; tokenCollectedPkr: number; commissionPkr: number;
    vendorNetPkr: number; balanceDuePkr: number; payoutDuePkr: number };
}
