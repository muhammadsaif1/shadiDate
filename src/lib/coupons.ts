/** Coupon lookup: DB coupons only (service role). No demo/hardcoded deals.
 *  Coupon rows are never client-readable (migration 0005) — validation and
 *  redemption happen only in server routes. */
import { validateCoupon, normaliseCouponCode } from "./phase4-logic.mjs";
import type { CouponRow } from "./db-types";
import type { Vendor } from "./types";

export interface CouponCheck {
  ok: boolean; reason?: string; discountPkr: number; payablePkr: number;
  code: string; couponId?: string;
}

export async function checkCoupon(rawCode: string, vendor: Vendor,
  totalPkr: number, userId?: string | null): Promise<CouponCheck> {
  const code = normaliseCouponCode(rawCode);
  const { isSupabaseConfigured } = await import("./env");
  if (!isSupabaseConfigured) return { ok: false, reason: "Coupons unavailable", discountPkr: 0, payablePkr: totalPkr, code };
  try {
    const { createAdminClient } = await import("./supabase/admin");
    const admin = createAdminClient();
    const { data } = await admin.from("coupons").select("*").eq("code", code).maybeSingle();
    const coupon = data as CouponRow | null;
    let userUses = 0;
    if (coupon && userId) {
      const { count } = await admin.from("coupon_redemptions")
        .select("id", { count: "exact", head: true })
        .eq("coupon_id", coupon.id).eq("user_id", userId);
      userUses = count ?? 0;
    }
    const r = validateCoupon(coupon ?? undefined, { totalPkr, vendorId: vendor.id,
      category: vendor.category, city: vendor.city, userUses });
    return { ...r, code, couponId: coupon?.id };
  } catch {
    return { ok: false, reason: "Coupon check unavailable", discountPkr: 0,
      payablePkr: totalPkr, code };
  }
}
