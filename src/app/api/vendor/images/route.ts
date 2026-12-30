import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { z } from "zod";
import { requireNicVendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { vendorImageSchema } from "@/lib/validation";
import { auditLog } from "@/lib/audit";

/**
 * Record a Cloudinary image after signed upload (see /api/cloudinary/sign).
 * Public vendor photos only — NIC images must never come through here.
 * The public_id must live in the uploader's own folder, URL must be Cloudinary.
 */
export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = vendorImageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const d = parsed.data;
  if (!d.cloudinaryPublicId.startsWith(`vendors/${ctx.user.id}/`))
    return NextResponse.json({ error: "Image does not belong to your upload folder" }, { status: 403 });
  let host = "";
  try { host = new URL(d.url).hostname; } catch { /* handled below */ }
  if (host !== "res.cloudinary.com")
    return NextResponse.json({ error: "Only Cloudinary image URLs are accepted" }, { status: 400 });
  if (!(await getOwnedVendor(ctx.admin, ctx.user.id, d.vendorId)))
    return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  const { data, error } = await ctx.admin.from("vendor_images").insert({
    vendor_id: d.vendorId, cloudinary_public_id: d.cloudinaryPublicId, url: d.url,
  }).select("*").single();
  if (error) return NextResponse.json({ error: "Could not save image" }, { status: 500 });
  await auditLog(ctx.user.id, "vendor.image_added", "vendor_images", data.id, {});
  return NextResponse.json({ image: data }, { status: 201 });
}

const deleteSchema = z.object({ id: z.string().uuid() });
export async function DELETE(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { data: img } = await ctx.admin.from("vendor_images").select("id,vendor_id")
    .eq("id", parsed.data.id).maybeSingle();
  if (!img || !(await getOwnedVendor(ctx.admin, ctx.user.id, img.vendor_id)))
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  const { error } = await ctx.admin.from("vendor_images").delete().eq("id", img.id);
  if (error) return NextResponse.json({ error: "Could not delete image" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
