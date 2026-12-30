import { NextResponse } from "next/server";
import { unauthorized, serverError } from "@/lib/security";
import { getAdminUser } from "@/lib/auth-guards";
import { aggregateAnalytics } from "@/lib/phase3-logic.mjs";
import type { VendorStatus } from "@/lib/db-types";
interface VendorAggRow { status: VendorStatus; cities: { name: string } | null; categories: { name: string } | null }

/** Admin analytics. Aggregates only — no customer PII in response. */
export async function GET() {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const [bookings, vendors, nic] = await Promise.all([
      admin.from("bookings").select("status,token_pkr,commission_pkr,total_pkr,dispute_status").limit(5000),
      admin.from("vendors").select("status,cities(name),categories(name)").limit(5000),
      admin.from("nic_verifications").select("status").limit(5000),
    ]);
    const vendorRows = ((vendors.data ?? []) as unknown as VendorAggRow[]).map((v) => ({
      status: v.status, city: v.cities?.name ?? "Unknown", category: v.categories?.name ?? "Unknown" }));
    return NextResponse.json({ live: true, analytics: aggregateAnalytics({
      bookings: bookings.data ?? [], vendors: vendorRows, nic: nic.data ?? [] }) });
  } catch { return serverError(); }
}
