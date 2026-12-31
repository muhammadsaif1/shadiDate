import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { bookingEvent } from "@/lib/notify";
import { canAdminVerify, canTransitionPayment } from "@/lib/bank-logic.mjs";
import {
  adminClient, dbErrorResponse, deleteScreenshots, notifyPayment,
  type SubmissionRow,
} from "../_server";

/**
 * Admin payment verification dashboard API (Phase 6).
 * GET  ?status=&type=&q= — submissions with booking/premium context.
 *      Screenshot paths are NEVER returned; use the screenshot route for
 *      a short-lived signed URL. Internal notes are admin-only (here).
 * POST { submissionId, decision, reason?, internalNotes? } — verify or
 *      reject a pending submission. No self-verification. Screenshot is
 *      deleted on either decision. Verify activates: booking token_paid
 *      + contract, or premium plan + featured window.
 */
const decideSchema = z.object({
  submissionId: z.string().uuid(),
  decision: z.enum(["verify", "reject"]),
  reason: z.string().trim().max(500).optional().default(""),
  internalNotes: z.string().trim().max(1000).optional().default(""),
}).refine((d) => d.decision === "verify" || d.reason.length >= 3,
  { message: "Rejection reason is required" });

export async function GET(request: Request) {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-payments:${adminUser.id}`, 60, 60_000)))
    return tooMany();
  const url = new URL(request.url);
  const status = url.searchParams.get("status") ?? "pending";
  const type = url.searchParams.get("type") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  try {
    const admin = await adminClient();
    let query = admin.from("payment_submissions")
      .select("id,booking_id,premium_request_id,payer_id,payee_vendor_id,vendor_bank_account_id,platform_payment_account_id,method,txn_reference,amount_pkr,status,screenshot_path,screenshot_expires_at,reviewed_by,reviewed_at,rejection_reason,internal_notes,expires_at,created_at,bookings(booking_code,event_date,total_pkr,token_pkr,status,customer_id,vendors(business_name,owner_id)),premium_requests(plan_code,status,vendor_id,vendors(business_name,owner_id))")
      .order("created_at", { ascending: false }).limit(200);
    if (status !== "all") query = query.eq("status", status);
    if (type === "booking") query = query.not("booking_id", "is", null);
    if (type === "premium") query = query.not("premium_request_id", "is", null);
    if (q) query = query.ilike("txn_reference", `%${q.replace(/[%_]/g, "")}%`);
    const { data, error } = await query;
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (error) return serverError();
    const submissions = (data ?? []).map((row: Record<string, unknown>) => {
      const { screenshot_path, ...rest } = row;
      return { ...rest, has_screenshot: Boolean(screenshot_path) };
    });
    return NextResponse.json({ submissions, adminId: adminUser.id });
  } catch { return serverError(); }
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-payments:${adminUser.id}`, 60, 60_000)))
    return tooMany();
  const parsed = decideSchema.safeParse(await readJson(request));
  if (!parsed.success)
    return badRequest("Check the decision — a reason is required to reject");
  const { submissionId, decision, reason, internalNotes } = parsed.data;
  try {
    const admin = await adminClient();
    const { data, error } = await admin.from("payment_submissions")
      .select("id,booking_id,premium_request_id,payer_id,payee_vendor_id,vendor_bank_account_id,platform_payment_account_id,method,txn_reference,amount_pkr,status,screenshot_path,screenshot_expires_at,reviewed_by,reviewed_at,rejection_reason,internal_notes,expires_at,created_at,bookings(id,booking_code,customer_id,event_date,total_pkr,token_pkr,status,vendor_id),premium_requests(id,vendor_id,owner_id,plan_code,amount_pkr,status)")
      .eq("id", submissionId).maybeSingle();
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (!data) return badRequest("Payment not found");
    const submission = data as unknown as SubmissionRow & {
      bookings: { id: string; booking_code: string; customer_id: string;
        event_date: string; total_pkr: number; token_pkr: number;
        status: string; vendor_id: string } | null;
      premium_requests: { id: string; vendor_id: string; owner_id: string;
        plan_code: string; amount_pkr: number; status: string } | null;
    };
    if (submission.status !== "pending"
      || !canTransitionPayment(submission.status,
        decision === "verify" ? "verified" : "rejected"))
      return badRequest("This payment has already been decided");

    // No self-verification: payer or payee-vendor owner cannot review.
    let payeeOwnerId: string | null = null;
    if (submission.payee_vendor_id) {
      const { data: v } = await admin.from("vendors")
        .select("owner_id").eq("id", submission.payee_vendor_id).maybeSingle();
      payeeOwnerId = v?.owner_id ?? null;
    }
    const guard = canAdminVerify({
      adminId: adminUser.id, payerId: submission.payer_id, payeeOwnerId });
    if (!guard.ok)
      return NextResponse.json({
        error: "You cannot verify a payment you made or that pays your own vendor. Another admin must review it.",
        code: "self_verification" }, { status: 403 });

    const now = new Date().toISOString();

    if (decision === "reject") {
      const { error: updError } = await admin.from("payment_submissions")
        .update({ status: "rejected", reviewed_by: adminUser.id,
          reviewed_at: now, rejection_reason: reason,
          internal_notes: internalNotes || null, updated_at: now })
        .eq("id", submissionId).eq("status", "pending");
      if (updError) return serverError();
      await deleteScreenshots(admin, [submission]);
      if (submission.premium_request_id) {
        await admin.from("premium_requests")
          .update({ status: "rejected", reviewed_by: adminUser.id,
            reviewed_at: now, review_reason: reason, updated_at: now })
          .eq("id", submission.premium_request_id).eq("status", "pending");
      }
      await audit(adminUser.id, "payment_submission.reject",
        "payment_submission", submissionId, { kind: submission.booking_id ? "booking" : "premium" });
      await notifyPayment(submission.payer_id,
        `Your payment could not be verified. Reason: ${reason}. Please check and submit a new transaction reference.`,
        `آپ کی ادائیگی کی تصدیق نہیں ہو سکی۔ وجہ: ${reason}۔ براہ کرم جانچ کر نیا ٹرانزیکشن حوالہ جمع کروائیں۔`,
        submission.booking_id);
      return NextResponse.json({ ok: true, status: "rejected" });
    }

    // ---- verify: activate the underlying booking / premium first, so a
    // failure (e.g. date just locked by another booking) leaves the
    // submission pending for refund/reject handling instead of verified.
    if (submission.booking_id && submission.bookings) {
      const booking = submission.bookings;
      if (submission.amount_pkr < booking.token_pkr)
        return badRequest("Payment is less than the token amount");
      if (!["token_pending", "enquiry"].includes(booking.status))
        return badRequest(`Booking is ${booking.status} and cannot be token-paid now`);
      const { error: bErr } = await admin.from("bookings")
        .update({ status: "token_paid" }).eq("id", booking.id)
        .in("status", ["token_pending", "enquiry"]);
      if (bErr)
        return NextResponse.json({
          error: "Date was just locked by another booking — do not verify; reject with a refund reason instead.",
          code: "date_locked" }, { status: 409 });
      await admin.from("contracts").upsert({
        booking_id: booking.id, contract_code: `CT-${booking.booking_code}`,
        terms_snapshot: { totalPkr: booking.total_pkr, tokenPkr: booking.token_pkr,
          balancePkr: booking.total_pkr - booking.token_pkr,
          eventDate: booking.event_date,
          cancellation: "Token refundable until 30 days before event minus processing; after that vendor policy applies." },
      }, { onConflict: "booking_id" });
      // Keep the legacy payments row consistent for contract/dashboard.
      await admin.from("payments")
        .update({ status: "verified", verified_by: adminUser.id, verified_at: now })
        .eq("booking_id", booking.id).eq("status", "pending");
      await bookingEvent(booking.id, adminUser.id, "token_verified");
      await notifyPayment(booking.customer_id,
        `Token verified for booking ${booking.booking_code}. Your date ${booking.event_date} is locked and your contract is issued.`,
        `بکنگ ${booking.booking_code} کے ٹوکن کی تصدیق ہو گئی۔ آپ کی تاریخ ${booking.event_date} لاک ہو گئی ہے اور معاہدہ جاری کر دیا گیا ہے۔`,
        booking.id);
      if (payeeOwnerId)
        await notifyPayment(payeeOwnerId,
          `Token payment verified for booking ${booking.booking_code} on ${booking.event_date}.`,
          `بکنگ ${booking.booking_code} (${booking.event_date}) کی ٹوکن ادائیگی کی تصدیق ہو گئی۔`,
          booking.id);
    } else if (submission.premium_request_id && submission.premium_requests) {
      const req = submission.premium_requests;
      if (submission.amount_pkr < req.amount_pkr)
        return badRequest("Payment is less than the plan price");
      if (req.status !== "pending")
        return badRequest(`Plan request is ${req.status}`);
      const { data: plan } = await admin.from("vendor_plans")
        .select("code,period_days").eq("code", req.plan_code).maybeSingle();
      const periodDays = plan?.period_days ?? 0;
      const endsAt = periodDays
        ? new Date(Date.now() + periodDays * 86_400_000).toISOString() : null;
      const { error: vErr } = await admin.from("vendors")
        .update({ plan_code: req.plan_code, featured_until: endsAt })
        .eq("id", req.vendor_id);
      if (vErr) return serverError();
      await admin.from("vendor_subscriptions").insert({
        vendor_id: req.vendor_id, plan_code: req.plan_code, status: "active",
        ends_at: endsAt, amount_pkr: submission.amount_pkr,
        provider_ref: submission.txn_reference,
      });
      await admin.from("premium_requests")
        .update({ status: "approved", reviewed_by: adminUser.id,
          reviewed_at: now, review_reason: null, updated_at: now })
        .eq("id", req.id).eq("status", "pending");
      await notifyPayment(req.owner_id,
        `Your premium plan payment is verified — your plan is now active${endsAt ? ` until ${endsAt.slice(0, 10)}` : ""}.`,
        `آپ کے پریمیم پلان کی ادائیگی کی تصدیق ہو گئی — آپ کا پلان اب فعال ہے${endsAt ? ` (${endsAt.slice(0, 10)} تک)` : ""}۔`);
    } else {
      return badRequest("Payment has no booking or plan attached");
    }

    const { error: updError } = await admin.from("payment_submissions")
      .update({ status: "verified", reviewed_by: adminUser.id,
        reviewed_at: now, rejection_reason: null,
        internal_notes: internalNotes || null, updated_at: now })
      .eq("id", submissionId).eq("status", "pending");
    if (updError) return serverError();
    await deleteScreenshots(admin, [submission]);
    await audit(adminUser.id, "payment_submission.verify",
      "payment_submission", submissionId,
      { kind: submission.booking_id ? "booking" : "premium",
        amountPkr: submission.amount_pkr });
    return NextResponse.json({ ok: true, status: "verified" });
  } catch { return serverError(); }
}
