import { NextResponse } from "next/server";
import { couponValidateSchema } from "@/lib/validation";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getVendorBySlug } from "@/lib/vendors-repo";
import { checkCoupon } from "@/lib/coupons";

/** Validate a platform-deal coupon. Rate-limited hard (code enumeration). */
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  if (!(await rateLimitAsync(`coupon:${clientIp(request)}`, 10, 60_000))) return tooMany();
  const parsed = couponValidateSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Enter a coupon code");
  const { vendor } = await getVendorBySlug(parsed.data.vendorSlug);
  if (!vendor) return badRequest("Vendor not found");
  const pkg = vendor.packages.find((p) => p.id === parsed.data.packageId);
  const totalPkr = pkg?.pricePkr ?? vendor.startingPricePkr;
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser().catch(() => null);
  const r = await checkCoupon(parsed.data.code, vendor, totalPkr, user?.id);
  // Never reveal whether a code exists vs is restricted beyond the reason
  // the customer needs; couponId stays server-side.
  const { couponId: _hidden, ...safe } = r;
  return NextResponse.json({ ...safe, totalPkr,
    tokenPkr: Math.round(r.payablePkr * 0.2) });
}
