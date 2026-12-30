import { z } from "zod";
export const cnicRegex = /^\d{5}-?\d{7}-?\d{1}$/;
export const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
export const nicConfirmSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  cnicNumber: z.string().regex(cnicRegex, "CNIC must be 13 digits"),
  dateOfBirth: z.string().regex(dateRegex),
  expiryDate: z.string().regex(dateRegex),
  frontPath: z.string().min(1).max(500),
  backPath: z.string().min(1).max(500),
  // Server-issued extraction record id. Confidence is read from that record,
  // never from the client (a client-sent confidence could fake auto-verify).
  extractionId: z.string().uuid().optional(),
});
export const bookingSchema = z.object({
  vendorId: z.string().uuid(), packageId: z.string().uuid().optional(),
  eventDate: z.string().regex(dateRegex),
  guestCount: z.number().int().min(1).max(10000).optional(),
});
export const nicDecisionSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().min(3).max(500).optional(),
}).refine((d) => d.decision === "approve" || Boolean(d.reason), {
  message: "Rejection reason is required",
});
export const vendorSchema = z.object({
  businessName: z.string().trim().min(3).max(120),
  categoryId: z.string().uuid(),
  cityId: z.string().uuid(),
  area: z.string().trim().max(120).optional().default(""),
  description: z.string().trim().max(2000).optional().default(""),
  capacity: z.number().int().min(1).max(100000).nullable().optional(),
  startingPricePkr: z.number().int().min(0).max(100_000_000),
  contactPhone: z.string().trim().max(20).optional().default(""),
  whatsapp: z.string().trim().max(20).optional().default(""),
  submitForReview: z.boolean().optional().default(false),
});
export const vendorUpdateSchema = vendorSchema.partial().extend({
  id: z.string().uuid(),
});
export const packageSchema = z.object({
  vendorId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional().default(""),
  pricePkr: z.number().int().min(0).max(100_000_000),
  isActive: z.boolean().optional().default(true),
});
export const availabilitySchema = z.object({
  vendorId: z.string().uuid(),
  date: z.string().regex(dateRegex),
  reason: z.string().trim().max(200).optional().default(""),
});
export const vendorImageSchema = z.object({
  vendorId: z.string().uuid(),
  cloudinaryPublicId: z.string().trim().min(1).max(300),
  url: z.string().url().max(1000),
});
export const NIC_FILE = { maxBytes: 5 * 1024 * 1024, types: ["image/jpeg", "image/png", "image/webp"] };
export function validateNicFile(file: File): string | null {
  if (!NIC_FILE.types.includes(file.type)) return "Only JPG, PNG or WebP images are allowed";
  if (file.size > NIC_FILE.maxBytes) return "Image must be under 5 MB";
  return null;
}

export const createBookingSchema = z.object({
  vendorSlug: z.string().min(1).max(120),
  packageId: z.string().max(120).optional(),
  eventDate: z.string().regex(dateRegex),
  guestCount: z.number().int().min(1).max(10000).optional(),
  method: z.enum(["easypaisa", "jazzcash", "bank", "gateway"]),
  paymentReference: z.string().trim().max(80).optional().default(""),
  customerName: z.string().trim().min(2).max(120).optional(),
  couponCode: z.string().trim().min(3).max(40).optional(),
});
export const bookingActionSchema = z.object({
  bookingId: z.string().uuid(),
  action: z.enum(["confirm", "decline", "complete", "cancel"]),
});
export const paymentDecisionSchema = z.object({
  paymentId: z.string().uuid(),
  decision: z.enum(["verify", "reject"]),
});
export const reviewSchema = z.object({
  bookingId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().min(3).max(1000),
});
export const aiBudgetSchema = z.object({
  totalPkr: z.number().int().min(10000).max(100_000_000),
  guests: z.number().int().min(10).max(10000),
  city: z.string().trim().min(2).max(60),
  date: z.string().regex(dateRegex).optional(),
  events: z.array(z.string().trim().max(40)).max(6).optional().default([]),
});
export const aiAssistantSchema = z.object({ message: z.string().trim().min(1).max(500) });
export const aiDescriptionSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(60),
  area: z.string().trim().max(80).optional().default(""),
  highlights: z.string().trim().max(500).optional().default(""),
});

export const plannerItemSchema = z.object({
  kind: z.enum(["checklist", "budget", "guest", "plan"]),
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(160).optional(),
  done: z.boolean().optional(),
  dueOn: z.string().regex(dateRegex).nullable().optional(),
  category: z.string().trim().min(1).max(60).optional(),
  plannedPkr: z.number().int().min(0).max(100_000_000).optional(),
  actualPkr: z.number().int().min(0).max(100_000_000).optional(),
  bookingId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(60).optional(),
  invited: z.number().int().min(0).max(100000).optional(),
  confirmed: z.number().int().min(0).max(100000).optional(),
  eventDate: z.string().regex(dateRegex).nullable().optional(),
  city: z.string().trim().max(60).optional(),
  totalBudgetPkr: z.number().int().min(0).max(100_000_000).nullable().optional(),
});
export const lifecycleSchema = z.object({
  bookingId: z.string().uuid().optional(),
  bookingCode: z.string().trim().max(40).optional(),
  action: z.enum(["cancel", "dispute", "resolve_dispute", "refund_paid"]),
  reason: z.string().trim().min(3).max(500).optional(),
}).refine((d) => d.bookingId || d.bookingCode, { message: "booking required" })
  .refine((d) => d.action === "cancel" || Boolean(d.reason), { message: "reason required" });
export const notificationReadSchema = z.object({ id: z.string().uuid().optional(), all: z.boolean().optional() });

export const couponValidateSchema = z.object({
  code: z.string().trim().min(3).max(40),
  vendorSlug: z.string().min(1).max(120),
  packageId: z.string().max(120).optional(),
});
export const couponAdminSchema = z.object({
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/),
  description: z.string().trim().max(300).optional().default(""),
  kind: z.enum(["percent", "fixed"]),
  value: z.number().positive().max(10_000_000),
  minTotalPkr: z.number().int().min(0).max(100_000_000).optional().default(0),
  maxDiscountPkr: z.number().int().positive().max(100_000_000).nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  maxUses: z.number().int().positive().max(1_000_000).nullable().optional(),
  perUserLimit: z.number().int().positive().max(100).nullable().optional(),
  category: z.string().trim().max(60).nullable().optional(),
  city: z.string().trim().max(60).nullable().optional(),
  isActive: z.boolean().optional().default(true),
}).refine((d) => d.kind !== "percent" || d.value <= 90,
  { message: "Percent coupon cannot exceed 90%" });
export const commissionSettingsSchema = z.object({
  tokenRate: z.number().min(0.05).max(0.5),
  commissionDefaults: z.record(z.string().max(60), z.number().min(0).max(0.5)),
});
export const vendorPlanAdminSchema = z.object({
  vendorId: z.string().uuid(),
  planCode: z.enum(["free", "featured_monthly", "featured_season"]),
  featuredDays: z.number().int().min(0).max(365).optional(),
  commissionRate: z.number().min(0).max(0.5).optional(),
  amountPkr: z.number().int().min(0).max(10_000_000).optional().default(0),
  providerRef: z.string().trim().max(120).optional().default(""),
});
