import { NextResponse } from "next/server";
import { reviewSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, forbidden, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";
/** Reviews only from the customer of a COMPLETED booking (also enforced by RLS trigger in 0003). */
export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  if (!isSupabaseConfigured) return badRequest("Reviews open after live bookings are connected");
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return unauthorized();
  if (!(await rateLimitAsync(`review:${user.id}`, 5, 60_000))) return tooMany();
  const parsed = reviewSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data: booking } = await supabase.from("bookings")
    .select("id,customer_id,vendor_id,status").eq("id", parsed.data.bookingId).maybeSingle();
  if (!booking || booking.customer_id !== user.id) return forbidden();
  if (booking.status !== "completed") return badRequest("Reviews open after the event is completed");
  const { error } = await supabase.from("reviews").insert({
    booking_id: booking.id, customer_id: user.id, vendor_id: booking.vendor_id,
    rating: parsed.data.rating, body: parsed.data.body,
  });
  if (error) return serverError();
  return NextResponse.json({ ok: true });
}
