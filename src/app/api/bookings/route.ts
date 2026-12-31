import { NextResponse } from "next/server";
import { createBookingSchema } from "@/lib/validation";
import { assertSameOrigin, clientIp, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getVendorBySlug } from "@/lib/vendors-repo";
import { canBookDate, commissionPkr, tokenAmountPkr } from "@/lib/booking-logic";
import { bookingCode, createPaymentIntent, reminderDates } from "@/lib/payments";
import { isSupabaseConfigured } from "@/lib/env";
import { auditLog as audit } from "@/lib/audit";
import { notifyUser, bookingEvent } from "@/lib/notify";
import { holdExpiresAt } from "@/lib/phase3-logic.mjs";

/** Create a token booking: auth + NIC-verified + DB anti-double-booking.
 *  Real database only — when Supabase is unconfigured or unreachable the
 *  request fails honestly (503) instead of inventing a booking. */
export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  if (!(await rateLimitAsync(`booking:${clientIp(request)}`, 10, 60_000))) return tooMany();
  const parsed = createBookingSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check booking details and try again");
  const input = parsed.data;
  if (!isSupabaseConfigured)
    return NextResponse.json({ error: "Bookings are not open yet — please check back soon" }, { status: 503 });
  const { vendor, live } = await getVendorBySlug(input.vendorSlug);
  if (!live)
    return NextResponse.json({ error: "Booking is temporarily unavailable — please try again shortly" }, { status: 503 });
  if (!vendor) return badRequest("Vendor not found");
  const pkg = vendor.packages.find((p) => p.id === input.packageId);
  const grossPkr = pkg?.pricePkr ?? vendor.startingPricePkr;
  // Platform-deal coupon (anti-bypass exclusive): validated server-side;
  // discount reduces payable total, token and commission follow payable.
  let discountPkr = 0; let couponCode: string | null = null; let couponId: string | undefined;
  if (input.couponCode) {
    const { checkCoupon } = await import("@/lib/coupons");
    const { getSessionUser } = await import("@/lib/auth-guards");
    const sessionUser = await getSessionUser().catch(() => null);
    const check = await checkCoupon(input.couponCode, vendor, grossPkr, sessionUser?.id);
    if (!check.ok) return badRequest(check.reason ?? "Coupon not valid");
    discountPkr = check.discountPkr; couponCode = check.code; couponId = check.couponId;
  }
  const totalPkr = grossPkr - discountPkr;
  const tokenPkr = tokenAmountPkr(totalPkr);
  const commission = commissionPkr(totalPkr, vendor.commissionRate);
  const check = canBookDate({ vendorId: vendor.id, eventDate: input.eventDate,
    blockedDates: vendor.blockedDates,
    bookings: vendor.bookedDates.map((d) => ({ vendorId: vendor.id, eventDate: d, status: "token_paid" as const })) });
  if (!check.ok) return badRequest(check.reason ?? "Date unavailable");
  const intent = createPaymentIntent(input.method, tokenPkr);
  const code = bookingCode();
  const reminders = reminderDates(input.eventDate);

  try {
    const { getSessionUser, isNicVerified } = await import("@/lib/auth-guards");
    const user = await getSessionUser();
    if (!user) return unauthorized();
    // Self-booking ban (Phase 6): a vendor owner can never book their own
    // vendor. Frontend hides the action; DB trigger in 0007 is backstop.
    {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { data: ownerRow } = await createAdminClient().from("vendors")
        .select("owner_id").eq("id", vendor.id).maybeSingle();
      const { selfBookingGuard } = await import("@/lib/bank-logic.mjs");
      if (!selfBookingGuard(user.id, ownerRow?.owner_id).ok)
        return NextResponse.json({
          error: "This is your own vendor listing, so you cannot book it yourself.",
          errorUr: "یہ آپ کی اپنی وینڈر لسٹنگ ہے، اس لیے آپ خود اسے بک نہیں کر سکتے۔",
          code: "self_booking" }, { status: 403 });
    }
    if (!(await isNicVerified(user.id)))
      return NextResponse.json({ error: "NIC verification required before booking" }, { status: 403 });
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data: booking, error } = await supabase.from("bookings").insert({
      booking_code: code, customer_id: user.id, vendor_id: vendor.id,
      package_id: pkg && /^[0-9a-f-]{36}$/i.test(pkg.id) ? pkg.id : null,
      event_date: input.eventDate, guest_count: input.guestCount ?? null,
      total_pkr: totalPkr, token_pkr: tokenPkr, commission_pkr: commission,
      coupon_code: couponCode, discount_pkr: discountPkr,
      status: "token_pending", hold_expires_at: holdExpiresAt(new Date().toISOString()),
    }).select("id,booking_code,status").single();
    if (error || !booking) return serverError();
    if (couponId) {
      const { createAdminClient } = await import("@/lib/supabase/admin");
      const { data: redeemed } = await createAdminClient().rpc("redeem_coupon", {
        p_coupon_id: couponId, p_user_id: user.id,
        p_booking_id: booking.id, p_discount_pkr: discountPkr });
      if (redeemed !== true) {
        // Coupon exhausted in a race: remove the unpaid booking, ask retry.
        await createAdminClient().from("bookings").delete().eq("id", booking.id);
        return badRequest("Coupon just reached its limit — please book again without it");
      }
    }
    await supabase.from("payments").insert({
      booking_id: booking.id, provider: input.method,
      provider_ref: input.paymentReference || null, amount_pkr: tokenPkr, status: "pending",
    });
    await supabase.from("reminders").insert(reminders.map((r) => ({
      booking_id: booking.id, kind: r.kind, remind_on: r.remindOn, channel: "whatsapp", status: "scheduled",
    })));
    await audit(user.id, "booking.create", "booking", booking.id, { code });
    await bookingEvent(booking.id, user.id, "created");
    await notifyUser(user.id, "booking_created", { code, date: input.eventDate }, booking.id);
    return NextResponse.json({ live: true, booking: {
      id: booking.id, code, status: booking.status, vendorName: vendor.businessName,
      eventDate: input.eventDate, grossPkr, discountPkr, couponCode,
      totalPkr, tokenPkr, balancePkr: totalPkr - tokenPkr,
      instructions: intent.instructions, reminders,
      note: "Date locks and vendor contact unlocks after admin verifies your token payment.",
    }});
  } catch { return serverError(); }
}

/** My bookings, or one booking's contract with ?code=SD-XXXX (own rows only).
 *  Vendor contact is included only after the token is paid/confirmed
 *  (anti-bypass: contact columns are revoked from client roles, so the
 *  unlock read goes through the service-role client after the status check). */
export async function GET(request: Request) {
  if (!isSupabaseConfigured)
    return NextResponse.json({ error: "Bookings are not open yet", live: false, bookings: [] }, { status: 503 });
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const code = new URL(request.url).searchParams.get("code")?.trim().slice(0, 40);
  if (code) {
    const { data: b, error } = await supabase.from("bookings")
      .select("id,booking_code,event_date,guest_count,total_pkr,token_pkr,discount_pkr,coupon_code,status,created_at,vendor_id,vendors(business_name,slug,area,cities(name),categories(name)),vendor_packages(name),payments(provider,provider_ref,amount_pkr,status,created_at),reminders(kind,remind_on,status)")
      .eq("booking_code", code).eq("customer_id", user.id).maybeSingle();
    if (error) return serverError();
    if (!b) return NextResponse.json({ error: "Booking not found" }, { status: 404 });
    const row = b as unknown as {
      booking_code: string; event_date: string; guest_count: number | null;
      total_pkr: number; token_pkr: number; discount_pkr: number | null;
      coupon_code: string | null; status: string; created_at: string; vendor_id: string;
      vendors: { business_name: string; slug: string; area: string | null;
        cities: { name: string } | null; categories: { name: string } | null } | null;
      vendor_packages: { name: string } | null;
      payments: { provider: string; provider_ref: string | null; amount_pkr: number; status: string }[] | null;
      reminders: { kind: string; remind_on: string; status: string }[] | null;
    };
    let contactPhone: string | null = null; let whatsapp: string | null = null;
    if (["token_paid", "confirmed", "completed"].includes(row.status)) {
      try {
        const { createAdminClient } = await import("@/lib/supabase/admin");
        const { data: v } = await createAdminClient().from("vendors")
          .select("contact_phone,whatsapp").eq("id", row.vendor_id).maybeSingle();
        contactPhone = v?.contact_phone ?? null;
        whatsapp = v?.whatsapp ?? null;
      } catch { /* contact stays locked; contract still renders */ }
    }
    const payment = row.payments?.[0] ?? null;
    return NextResponse.json({ live: true, booking: {
      code: row.booking_code,
      vendorName: row.vendors?.business_name ?? "Vendor",
      vendorSlug: row.vendors?.slug ?? "",
      city: row.vendors?.cities?.name ?? "", category: row.vendors?.categories?.name ?? "",
      area: row.vendors?.area ?? "",
      packageName: row.vendor_packages?.name ?? "Package",
      eventDate: row.event_date, guestCount: row.guest_count,
      totalPkr: row.total_pkr, tokenPkr: row.token_pkr,
      balancePkr: row.total_pkr - row.token_pkr,
      discountPkr: row.discount_pkr ?? 0, couponCode: row.coupon_code,
      status: row.status,
      method: payment?.provider ?? "", paymentReference: payment?.provider_ref ?? null,
      paymentStatus: payment?.status ?? null,
      contactPhone, whatsapp,
      reminders: (row.reminders ?? []).map((r) => ({ kind: r.kind, remindOn: r.remind_on, status: r.status })),
      issuedAt: row.created_at,
    }});
  }
  const { data } = await supabase.from("bookings")
    .select("id,booking_code,event_date,guest_count,total_pkr,token_pkr,status,dispute_status,refund_pkr,refund_status,hold_expires_at,created_at,vendors(business_name,slug,city_id)")
    .eq("customer_id", user.id).order("created_at", { ascending: false }).limit(50);
  return NextResponse.json({ bookings: data ?? [], live: true });
}
