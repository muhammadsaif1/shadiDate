import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";

/**
 * Admin plan management: edit vendor_plans rows (name, price, period,
 * availability). Prices live in the DB (seeded Free/Rs 3,000/Rs 12,000 in
 * 0005); changing a price affects new premium requests only — existing
 * requests keep their amount snapshot.
 */
const schema = z.object({
  code: z.enum(["free", "featured_monthly", "featured_season"]),
  name: z.string().trim().min(2).max(80).optional(),
  pricePkr: z.number().int().min(0).max(10_000_000).optional(),
  periodDays: z.number().int().min(0).max(730).optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { data, error } = await createAdminClient().from("vendor_plans")
      .select("code,name,price_pkr,period_days,featured,max_photos,max_packages,perks,is_active,sort_order")
      .order("sort_order");
    if (error) return serverError();
    return NextResponse.json({ plans: data ?? [] });
  } catch { return serverError(); }
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-plans:${adminUser.id}`, 30, 60_000)))
    return tooMany();
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check plan details");
  const input = parsed.data;
  const update: Record<string, unknown> = {};
  if (input.name !== undefined) update.name = input.name;
  if (input.pricePkr !== undefined) update.price_pkr = input.pricePkr;
  if (input.periodDays !== undefined) update.period_days = input.periodDays;
  if (input.isActive !== undefined) update.is_active = input.isActive;
  if (!Object.keys(update).length) return badRequest("Nothing to update");
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { data, error } = await createAdminClient().from("vendor_plans")
      .update(update).eq("code", input.code)
      .select("code,name,price_pkr,period_days,is_active").single();
    if (error || !data) return serverError();
    await audit(adminUser.id, "vendor_plan.update", "vendor_plan", input.code,
      { pricePkr: data.price_pkr, periodDays: data.period_days,
        isActive: data.is_active });
    return NextResponse.json({ ok: true, plan: data });
  } catch { return serverError(); }
}
