import { NextResponse } from "next/server";
import { commissionSettingsSchema, vendorPlanAdminSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { VENDOR_PLANS, clampCommissionRate, subscriptionEndsAt } from "@/lib/phase4-logic.mjs";

/** Admin: commission/token settings + vendor plan/featured assignment.
 *  All writes service-role after admin check; every change audit-logged. */
export async function GET() {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const [settings, vendors] = await Promise.all([
      admin.from("platform_settings").select("key,value,updated_at"),
      admin.from("vendors")
        .select("id,business_name,slug,status,commission_rate,plan_code,featured_until")
        .order("business_name").limit(200),
    ]);
    return NextResponse.json({ settings: settings.data ?? [],
      vendors: vendors.data ?? [], plans: VENDOR_PLANS });
  } catch { return serverError(); }
}

export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-settings:${adminUser.id}`, 30, 60_000))) return tooMany();
  const body = await readJson(request) as { kind?: string } | null;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    if (body?.kind === "settings") {
      const parsed = commissionSettingsSchema.safeParse(body);
      if (!parsed.success) return badRequest("Check commission settings (0–50%, token 5–50%)");
      const defaults = Object.fromEntries(Object.entries(parsed.data.commissionDefaults)
        .map(([k, v]) => [k, clampCommissionRate(v)]));
      const rows = [
        { key: "commission_defaults", value: defaults, updated_by: adminUser.id },
        { key: "token_rate", value: parsed.data.tokenRate, updated_by: adminUser.id },
      ];
      const { error } = await admin.from("platform_settings")
        .upsert(rows, { onConflict: "key" });
      if (error) return serverError();
      await audit(adminUser.id, "settings.update", "platform_settings", undefined,
        { tokenRate: parsed.data.tokenRate });
      return NextResponse.json({ ok: true });
    }
    if (body?.kind === "vendor_plan") {
      const parsed = vendorPlanAdminSchema.safeParse(body);
      if (!parsed.success) return badRequest("Check vendor plan details");
      const d = parsed.data;
      const endsAt = subscriptionEndsAt(d.planCode);
      const featuredUntil = d.featuredDays
        ? new Date(Date.now() + d.featuredDays * 86_400_000).toISOString()
        : endsAt;
      const update: Record<string, unknown> = {
        plan_code: d.planCode, featured_until: d.planCode === "free" ? null : featuredUntil,
      };
      if (d.commissionRate !== undefined)
        update.commission_rate = clampCommissionRate(d.commissionRate);
      const { error } = await admin.from("vendors").update(update).eq("id", d.vendorId);
      if (error) return serverError();
      if (d.planCode !== "free") {
        await admin.from("vendor_subscriptions").insert({
          vendor_id: d.vendorId, plan_code: d.planCode, status: "active",
          ends_at: endsAt, amount_pkr: d.amountPkr,
          provider_ref: d.providerRef || null,
        });
      }
      await audit(adminUser.id, "vendor.plan", "vendor", d.vendorId,
        { plan: d.planCode, featuredUntil: update.featured_until });
      return NextResponse.json({ ok: true, featuredUntil: update.featured_until });
    }
    return badRequest("Unknown settings action");
  } catch { return serverError(); }
}
