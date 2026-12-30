import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { vendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { auditLog as audit } from "@/lib/audit";

/**
 * Vendor promotions: plans come from the vendor_plans table (price is
 * always read from DB, never from the client).
 *
 * Paid plans: POST records a vendor_subscriptions row with status
 * 'past_due' (= payment submitted, awaiting admin verification) and
 * provider_ref "method:reference". Featured does NOT start until an
 * admin verifies the payment and activates the plan via
 * Admin → Settings → Vendor plan / featured (existing flow, which sets
 * vendors.plan_code/featured_until + an active subscription).
 * Free plan activates immediately.
 */
const promotionSchema = z.object({
  vendorId: z.string().uuid(),
  planCode: z.enum(["free", "featured_monthly", "featured_season"]),
  method: z.enum(["easypaisa", "jazzcash", "bank"]).optional(),
  providerRef: z.string().trim().max(120).optional().default(""),
}).refine((d) => d.planCode === "free" || (d.method && d.providerRef.length >= 3), {
  message: "Payment method and reference are required for paid plans",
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
  const subs = ids.length
    ? await admin.from("vendor_subscriptions")
        .select("id,vendor_id,plan_code,status,starts_at,ends_at,amount_pkr,provider_ref,created_at")
        .in("vendor_id", ids).order("created_at", { ascending: false }).limit(100)
    : { data: [] };
  return NextResponse.json({
    plans: plans.data ?? [], vendors: mine, subscriptions: subs.data ?? [],
  });
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const ctx = await vendorContext();
  if ("error" in ctx) return unauthorized();
  const { user, admin } = ctx;
  if (!(await rateLimitAsync(`vendor-promo:${user.id}`, 10, 60_000))) return tooMany();
  const parsed = promotionSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check the plan and payment reference");
  const { vendorId, planCode, method, providerRef } = parsed.data;
  try {
    const vendor = await getOwnedVendor(admin, user.id, vendorId);
    if (!vendor) return badRequest("Vendor not found");
    const { data: plan } = await admin.from("vendor_plans")
      .select("code,name,price_pkr,period_days,is_active").eq("code", planCode).maybeSingle();
    if (!plan || !plan.is_active) return badRequest("Plan is not available");

    if (planCode === "free" || plan.price_pkr === 0) {
      const { error } = await admin.from("vendors")
        .update({ plan_code: "free", featured_until: null }).eq("id", vendorId);
      if (error) return serverError();
      await admin.from("vendor_subscriptions").insert({
        vendor_id: vendorId, plan_code: "free", status: "active",
        ends_at: null, amount_pkr: 0, provider_ref: null,
      });
      await audit(user.id, "vendor.promotion_free", "vendor", vendorId, { plan: planCode });
      return NextResponse.json({ ok: true, status: "active", planCode });
    }

    const { data: pending } = await admin.from("vendor_subscriptions")
      .select("id").eq("vendor_id", vendorId).eq("plan_code", planCode)
      .eq("status", "past_due").limit(1);
    if (pending?.length)
      return badRequest("A payment for this plan is already awaiting verification");

    const { data: sub, error } = await admin.from("vendor_subscriptions").insert({
      vendor_id: vendorId, plan_code: planCode, status: "past_due",
      ends_at: null, amount_pkr: plan.price_pkr,
      provider_ref: `${method}:${providerRef}`,
    }).select("id,status,plan_code,amount_pkr").single();
    if (error || !sub) return serverError();
    await audit(user.id, "vendor.promotion_request", "vendor", vendorId,
      { plan: planCode, amountPkr: plan.price_pkr, method });
    return NextResponse.json({
      ok: true, status: "pending_verification", subscription: sub,
      message: "Payment reference submitted. Featured starts after admin verifies your payment.",
    });
  } catch { return serverError(); }
}
