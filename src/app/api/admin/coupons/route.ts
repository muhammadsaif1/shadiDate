import { NextResponse } from "next/server";
import { couponAdminSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { normaliseCouponCode } from "@/lib/phase4-logic.mjs";

/** Admin coupon management. Codes are admin-only readable (no enumeration). */
export async function GET() {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { data } = await createAdminClient().from("coupons")
      .select("*").order("created_at", { ascending: false }).limit(200);
    return NextResponse.json({ coupons: data ?? [] });
  } catch { return serverError(); }
}
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-coupon:${adminUser.id}`, 30, 60_000))) return tooMany();
  const body = await readJson(request) as { kind?: string; id?: string; isActive?: boolean } | null;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    if (body?.kind === "toggle" && body.id) {
      const { error } = await admin.from("coupons")
        .update({ is_active: Boolean(body.isActive), updated_at: new Date().toISOString() })
        .eq("id", body.id);
      if (error) return serverError();
      await audit(adminUser.id, "coupon.toggle", "coupon", body.id, { isActive: body.isActive });
      return NextResponse.json({ ok: true });
    }
    const parsed = couponAdminSchema.safeParse(body);
    if (!parsed.success) return badRequest("Check coupon details");
    const d = parsed.data;
    const { data, error } = await admin.from("coupons").insert({
      code: normaliseCouponCode(d.code), description: d.description || null,
      kind: d.kind, value: d.value, min_total_pkr: d.minTotalPkr,
      max_discount_pkr: d.maxDiscountPkr ?? null, ends_at: d.endsAt ?? null,
      max_uses: d.maxUses ?? null, per_user_limit: d.perUserLimit ?? null,
      category: d.category ?? null, city: d.city ?? null, is_active: d.isActive,
    }).select("id,code").single();
    if (error) return badRequest("Coupon code may already exist");
    await audit(adminUser.id, "coupon.create", "coupon", data.id, { code: data.code });
    return NextResponse.json({ ok: true, coupon: data });
  } catch { return serverError(); }
}
