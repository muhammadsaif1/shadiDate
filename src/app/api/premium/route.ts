import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { vendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { auditLog as audit } from "@/lib/audit";
import { paymentExpiresAt } from "@/lib/bank-logic.mjs";
import { dbErrorResponse } from "../payments/_server";

/**
 * Vendor premium plans (Phase 6). Plans + prices come from vendor_plans
 * in the DB (Free / Rs 3,000 / Rs 12,000 seeded in 0005 — admin-editable,
 * never client-supplied or invented here).
 *
 * POST creates a premium_request (pending) for a paid plan; the vendor
 * then pays the platform account shown by GET /api/payments and submits
 * the transaction reference there. Featured starts only after admin
 * verification. Free plan activates immediately (existing behaviour).
 */
const createSchema = z.object({
  vendorId: z.string().uuid(),
  planCode: z.enum(["free", "featured_monthly", "featured_season"]),
});
const cancelSchema = z.object({
  action: z.literal("cancel"),
  premiumRequestId: z.string().uuid(),
});

export async function GET() {
  const ctx = await vendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { user, admin } = ctx;
  const [plans, vendors] = await Promise.all([
    admin.from("vendor_plans")
      .select("code,name,price_pkr,period_days,featured,max_photos,max_packages,perks,sort_order")
      .eq("is_active", true).order("sort_order"),
    admin.from("vendors")
      .select("id,business_name,status,plan_code,featured_until")
      .eq("owner_id", user.id).order("business_name"),
  ]);
  const mine = vendors.data ?? [];
  const ids = mine.map((v: { id: string }) => v.id);
  const [requests, subs] = ids.length ? await Promise.all([
    admin.from("premium_requests")
      .select("id,vendor_id,plan_code,amount_pkr,status,review_reason,expires_at,created_at,reviewed_at")
      .in("vendor_id", ids).order("created_at", { ascending: false }).limit(50),
    admin.from("vendor_subscriptions")
      .select("id,vendor_id,plan_code,status,starts_at,ends_at,amount_pkr,created_at")
      .in("vendor_id", ids).order("created_at", { ascending: false }).limit(50),
  ]) : [{ data: [], error: null }, { data: [], error: null }];
  const migration = dbErrorResponse(requests.error);
  if (migration) {
    // Plans/vendors still render; flag that premium requests need 0007.
    return NextResponse.json({
      plans: plans.data ?? [], vendors: mine, requests: [],
      subscriptions: subs.data ?? [], migrationRequired: true,
    });
  }
  return NextResponse.json({
    plans: plans.data ?? [], vendors: mine,
    requests: requests.data ?? [], subscriptions: subs.data ?? [],
  });
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const ctx = await vendorContext();
  if ("error" in ctx) return unauthorized();
  const { user, admin } = ctx;
  if (!(await rateLimitAsync(`premium:${user.id}`, 10, 60_000))) return tooMany();
  const parsed = createSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check the plan selection");
  const { vendorId, planCode } = parsed.data;
  try {
    const vendor = await getOwnedVendor(admin, user.id, vendorId);
    if (!vendor) return badRequest("Vendor not found");
    const { data: plan } = await admin.from("vendor_plans")
      .select("code,name,price_pkr,period_days,is_active")
      .eq("code", planCode).maybeSingle();
    if (!plan || !plan.is_active) return badRequest("Plan is not available");

    if (planCode === "free" || plan.price_pkr === 0) {
      const { error } = await admin.from("vendors")
        .update({ plan_code: "free", featured_until: null }).eq("id", vendorId);
      if (error) return serverError();
      await admin.from("vendor_subscriptions").insert({
        vendor_id: vendorId, plan_code: "free", status: "active",
        ends_at: null, amount_pkr: 0, provider_ref: null,
      });
      await audit(user.id, "premium.free_activate", "vendor", vendorId, { plan: planCode });
      return NextResponse.json({ ok: true, status: "active", planCode });
    }

    const { data: existing, error: existError } = await admin
      .from("premium_requests").select("id,status")
      .eq("vendor_id", vendorId).eq("plan_code", planCode)
      .eq("status", "pending").limit(1);
    const migration = dbErrorResponse(existError);
    if (migration) return migration;
    if (existing?.length)
      return NextResponse.json({
        ok: true, status: "pending", premiumRequestId: existing[0].id,
        amountPkr: plan.price_pkr,
        message: "A request for this plan is already pending — complete its payment below.",
      });

    const { data, error } = await admin.from("premium_requests").insert({
      vendor_id: vendorId, owner_id: user.id, plan_code: planCode,
      amount_pkr: plan.price_pkr, status: "pending",
      expires_at: paymentExpiresAt(),
    }).select("id,status,amount_pkr,expires_at").single();
    const mig2 = dbErrorResponse(error);
    if (mig2) return mig2;
    if (error || !data) return serverError();
    await audit(user.id, "premium.request", "premium_request", data.id,
      { vendorId, plan: planCode, amountPkr: plan.price_pkr });
    return NextResponse.json({
      ok: true, status: "pending", premiumRequestId: data.id,
      amountPkr: data.amount_pkr, expiresAt: data.expires_at,
    });
  } catch { return serverError(); }
}

export async function PATCH(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const ctx = await vendorContext();
  if ("error" in ctx) return unauthorized();
  const { user, admin } = ctx;
  if (!(await rateLimitAsync(`premium:${user.id}`, 10, 60_000))) return tooMany();
  const parsed = cancelSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Unknown action");
  try {
    const { data, error } = await admin.from("premium_requests")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", parsed.data.premiumRequestId).eq("owner_id", user.id)
      .eq("status", "pending").select("id");
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (error) return serverError();
    if (!data?.length) return badRequest("Request not found or already decided");
    // Cancel any pending submission for it + delete its screenshot.
    const { data: subs } = await admin.from("payment_submissions")
      .select("id,screenshot_path")
      .eq("premium_request_id", parsed.data.premiumRequestId)
      .eq("status", "pending");
    if (subs?.length) {
      await admin.from("payment_submissions")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .in("id", subs.map((s: { id: string }) => s.id));
      const { deleteScreenshots } = await import("../payments/_server");
      await deleteScreenshots(admin, subs);
    }
    await audit(user.id, "premium.cancel", "premium_request",
      parsed.data.premiumRequestId, {});
    return NextResponse.json({ ok: true, status: "cancelled" });
  } catch { return serverError(); }
}
