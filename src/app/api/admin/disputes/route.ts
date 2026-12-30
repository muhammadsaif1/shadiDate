import { NextResponse } from "next/server";
import { unauthorized, serverError } from "@/lib/security";
import { getAdminUser } from "@/lib/auth-guards";

/** Admin dispute queue over the Phase 5 disputes table (migration 0006).
 *  Detail/resolve: /disputes/[id] + PATCH /api/disputes/[id]. */
const PAGE_SIZE = 20;
interface Row {
  id: string; subject: string; category: string; status: string;
  resolution: string | null; created_at: string; resolved_at: string | null;
  bookings: { booking_code: string; event_date: string; total_pkr: number; status: string } | null;
  vendors: { business_name: string } | null;
}
export async function GET(request: Request) {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
    const status = url.searchParams.get("status") ?? "open";
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page"))) || 1);
    let query = admin.from("disputes")
      .select("id,subject,category,status,resolution,created_at,resolved_at,bookings(booking_code,event_date,total_pkr,status),vendors(business_name)", { count: "exact" })
      .order("created_at", { ascending: false });
    if (status === "open") query = query.in("status", ["open", "under_review"]);
    else if (["under_review", "resolved", "rejected"].includes(status)) query = query.eq("status", status);
    if (q) query = query.ilike("subject", `%${q.replace(/[%_]/g, " ")}%`);
    const from = (page - 1) * PAGE_SIZE;
    const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) return serverError();
    const rows = (data ?? []) as unknown as Row[];
    return NextResponse.json({ page, pageSize: PAGE_SIZE, total: count ?? rows.length,
      disputes: rows.map((r) => ({ id: r.id, bookingCode: r.bookings?.booking_code ?? "-",
        vendorName: r.vendors?.business_name ?? "-", subject: r.subject, category: r.category,
        status: r.status, bookingStatus: r.bookings?.status ?? "-",
        eventDate: r.bookings?.event_date ?? "", totalPkr: r.bookings?.total_pkr ?? 0,
        resolution: r.resolution, openedAt: r.created_at, resolvedAt: r.resolved_at,
        createdAt: r.created_at })) });
  } catch { return serverError(); }
}
