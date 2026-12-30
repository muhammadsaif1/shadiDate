import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { z } from "zod";
import { requireNicVendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { packageSchema } from "@/lib/validation";
import { auditLog } from "@/lib/audit";

export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = packageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const d = parsed.data;
  if (!(await getOwnedVendor(ctx.admin, ctx.user.id, d.vendorId)))
    return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  const { data, error } = await ctx.admin.from("vendor_packages").insert({
    vendor_id: d.vendorId, name: d.name, description: d.description || null,
    price_pkr: d.pricePkr, is_active: d.isActive,
  }).select("*").single();
  if (error) return NextResponse.json({ error: "Could not add package" }, { status: 500 });
  await auditLog(ctx.user.id, "vendor.package_created", "vendor_packages", data.id, {});
  return NextResponse.json({ package: data }, { status: 201 });
}

const deleteSchema = z.object({ id: z.string().uuid() });
export async function DELETE(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { data: pkg } = await ctx.admin.from("vendor_packages").select("id,vendor_id")
    .eq("id", parsed.data.id).maybeSingle();
  if (!pkg || !(await getOwnedVendor(ctx.admin, ctx.user.id, pkg.vendor_id)))
    return NextResponse.json({ error: "Package not found" }, { status: 404 });
  const { error } = await ctx.admin.from("vendor_packages").delete().eq("id", pkg.id);
  if (error) return NextResponse.json({ error: "Could not delete package" }, { status: 500 });
  await auditLog(ctx.user.id, "vendor.package_deleted", "vendor_packages", pkg.id, {});
  return NextResponse.json({ ok: true });
}
