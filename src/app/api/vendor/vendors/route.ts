import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { requireNicVendorContext, vendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { vendorSchema, vendorUpdateSchema } from "@/lib/validation";
import { slugify } from "@/lib/booking-logic";
import { auditLog } from "@/lib/audit";
import { rateLimitAsync } from "@/lib/rate-limit";

/** Vendor onboarding CRUD. NIC-verified owners only; admin approves listing. */
export async function GET() {
  const ctx = await vendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { data: vendors } = await ctx.admin.from("vendors").select("*")
    .eq("owner_id", ctx.user.id).order("created_at", { ascending: false });
  const ids = (vendors ?? []).map((v) => v.id);
  const [{ data: packages }, { data: blocks }, { data: images }] = ids.length
    ? await Promise.all([
        ctx.admin.from("vendor_packages").select("*").in("vendor_id", ids).order("price_pkr"),
        ctx.admin.from("availability_blocks").select("*").in("vendor_id", ids).order("blocked_date"),
        ctx.admin.from("vendor_images").select("*").in("vendor_id", ids).order("sort_order"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  return NextResponse.json({
    vendors: (vendors ?? []).map((v) => ({
      ...v,
      packages: (packages ?? []).filter((p) => p.vendor_id === v.id),
      blockedDates: (blocks ?? []).filter((b) => b.vendor_id === v.id).map((b) => b.blocked_date),
      images: (images ?? []).filter((i) => i.vendor_id === v.id),
    })),
  });
}

async function uniqueSlug(admin: ReturnType<typeof import("@/lib/supabase/admin").createAdminClient>, base: string) {
  let slug = base;
  for (let i = 2; i < 50; i++) {
    const { data } = await admin.from("vendors").select("id").eq("slug", slug).maybeSingle();
    if (!data) return slug;
    slug = `${base}-${i}`;
  }
  return `${base}-${Date.now()}`;
}

export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  if (!(await rateLimitAsync(`vendor-create:${ctx.user.id}`, 10, 60_000)))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const parsed = vendorSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const d = parsed.data;
  const slug = await uniqueSlug(ctx.admin, slugify(d.businessName));
  const { data, error } = await ctx.admin.from("vendors").insert({
    owner_id: ctx.user.id, business_name: d.businessName, slug,
    category_id: d.categoryId, city_id: d.cityId, area: d.area || null,
    description: d.description || null, capacity: d.capacity ?? null,
    starting_price_pkr: d.startingPricePkr,
    contact_phone: d.contactPhone || null, whatsapp: d.whatsapp || null,
    status: d.submitForReview ? "pending_review" : "draft",
  }).select("*").single();
  if (error) return NextResponse.json({ error: "Could not create vendor profile" }, { status: 500 });
  await ctx.admin.from("user_roles").upsert(
    { user_id: ctx.user.id, role: "vendor" }, { onConflict: "user_id,role" });
  await auditLog(ctx.user.id, "vendor.created", "vendors", data.id, { status: data.status });
  return NextResponse.json({ vendor: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await requireNicVendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const parsed = vendorUpdateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const d = parsed.data;
  const existing = await getOwnedVendor(ctx.admin, ctx.user.id, d.id);
  if (!existing) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (d.businessName !== undefined) update.business_name = d.businessName;
  if (d.categoryId !== undefined) update.category_id = d.categoryId;
  if (d.cityId !== undefined) update.city_id = d.cityId;
  if (d.area !== undefined) update.area = d.area || null;
  if (d.description !== undefined) update.description = d.description || null;
  if (d.capacity !== undefined) update.capacity = d.capacity;
  if (d.startingPricePkr !== undefined) update.starting_price_pkr = d.startingPricePkr;
  if (d.contactPhone !== undefined) update.contact_phone = d.contactPhone || null;
  if (d.whatsapp !== undefined) update.whatsapp = d.whatsapp || null;
  // Vendors can submit for review; only admin can approve/suspend.
  if (d.submitForReview && existing.status !== "approved") update.status = "pending_review";
  const { data, error } = await ctx.admin.from("vendors").update(update)
    .eq("id", d.id).eq("owner_id", ctx.user.id).select("*").single();
  if (error) return NextResponse.json({ error: "Could not update vendor profile" }, { status: 500 });
  await auditLog(ctx.user.id, "vendor.updated", "vendors", d.id, {});
  return NextResponse.json({ vendor: data });
}
