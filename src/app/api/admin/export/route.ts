import { NextResponse } from "next/server";
import { badRequest, unauthorized, serverError } from "@/lib/security";
import { getAdminUser } from "@/lib/auth-guards";
import { toCsv } from "@/lib/phase3-logic.mjs";
import { auditLog as audit } from "@/lib/audit";

/** Admin CSV export (bookings/vendors/payments). No NIC/contact columns, ever. */
const SPECS: Record<string, { table: string; columns: string }> = {
  bookings: { table: "bookings",
    columns: "booking_code,event_date,guest_count,total_pkr,token_pkr,commission_pkr,status,refund_pkr,refund_status,dispute_status,created_at" },
  vendors: { table: "vendors",
    columns: "business_name,slug,area,capacity,starting_price_pkr,commission_rate,status,is_demo,created_at" },
  payments: { table: "payments",
    columns: "provider,provider_ref,amount_pkr,status,created_at,verified_at" },
};
export async function GET(request: Request) {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  const type = new URL(request.url).searchParams.get("type") ?? "bookings";
  const spec = SPECS[type];
  if (!spec) return badRequest("Unknown export type");
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { data, error } = await createAdminClient().from(spec.table)
      .select(spec.columns).order("created_at", { ascending: false }).limit(10000);
    if (error) return serverError();
    const headers = spec.columns.split(",");
    const rows = ((data ?? []) as unknown as Record<string, unknown>[])
      .map((r) => headers.map((h) => (r[h] as string | number | null) ?? ""));
    await audit(adminUser.id, "admin.export", spec.table, undefined, { rows: rows.length });
    return new NextResponse(toCsv(headers, rows), {
      headers: { "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="shadidate-${type}.csv"`,
        "Cache-Control": "no-store" } });
  } catch { return serverError(); }
}
