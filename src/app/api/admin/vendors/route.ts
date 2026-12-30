import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { z } from "zod";
import { getAdminUser } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditLog } from "@/lib/audit";

/** Admin vendor approvals: list pending_review/draft/approved, approve or suspend. */
const decisionSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approve", "suspend", "pending_review"]),
});

async function guard() {
  const adminUser = await getAdminUser();
  if (!adminUser) return null;
  try { return { adminUser, admin: createAdminClient() }; }
  catch { return null; }
}

export async function GET() {
  const ctx = await guard();
  if (!ctx) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { data, error } = await ctx.admin.from("vendors")
    .select("id,owner_id,business_name,slug,area,starting_price_pkr,status,is_demo,created_at,cities(name),categories(name)")
    .order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ error: "Could not load vendors" }, { status: 500 });
  return NextResponse.json({ vendors: data ?? [] });
}

export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await guard();
  if (!ctx) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const parsed = decisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const status = parsed.data.decision === "approve" ? "approved"
    : parsed.data.decision === "suspend" ? "suspended" : "pending_review";
  const { data, error } = await ctx.admin.from("vendors")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.id).select("id,status").single();
  if (error || !data) return NextResponse.json({ error: "Vendor not found" }, { status: 404 });
  await auditLog(ctx.adminUser.id, `vendor.admin_${parsed.data.decision}`, "vendors", data.id, {});
  return NextResponse.json({ ok: true, status: data.status });
}
