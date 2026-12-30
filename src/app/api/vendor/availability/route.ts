import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { requireNicVendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { availabilitySchema } from "@/lib/validation";
import { auditLog } from "@/lib/audit";

/** Block (POST) / unblock (DELETE) a vendor date. One tap in the vendor desk. */
export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = availabilitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const d = parsed.data;
  if (d.date < new Date().toISOString().slice(0, 10))
    return NextResponse.json({ error: "Cannot block a past date" }, { status: 400 });
  if (!(await getOwnedVendor(ctx.admin, ctx.user.id, d.vendorId)))
    return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  const { error } = await ctx.admin.from("availability_blocks").upsert(
    { vendor_id: d.vendorId, blocked_date: d.date, reason: d.reason || null },
    { onConflict: "vendor_id,blocked_date" });
  if (error) return NextResponse.json({ error: "Could not block date" }, { status: 500 });
  await auditLog(ctx.user.id, "vendor.date_blocked", "availability_blocks", d.vendorId, { date: d.date });
  return NextResponse.json({ ok: true, blockedDate: d.date });
}

export async function DELETE(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = availabilitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const d = parsed.data;
  if (!(await getOwnedVendor(ctx.admin, ctx.user.id, d.vendorId)))
    return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  // A date locked by a token-paid/confirmed booking can never be unblocked here.
  const { data: locked } = await ctx.admin.from("bookings").select("id")
    .eq("vendor_id", d.vendorId).eq("event_date", d.date)
    .in("status", ["token_paid", "confirmed"]).maybeSingle();
  if (locked)
    return NextResponse.json({ error: "Date has a paid booking and cannot be unblocked" }, { status: 409 });
  const { error } = await ctx.admin.from("availability_blocks").delete()
    .eq("vendor_id", d.vendorId).eq("blocked_date", d.date);
  if (error) return NextResponse.json({ error: "Could not unblock date" }, { status: 500 });
  await auditLog(ctx.user.id, "vendor.date_unblocked", "availability_blocks", d.vendorId, { date: d.date });
  return NextResponse.json({ ok: true, unblockedDate: d.date });
}
