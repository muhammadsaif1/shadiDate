import { NextResponse } from "next/server";
import { unauthorized, serverError } from "@/lib/security";
import { getAdminUser } from "@/lib/auth-guards";
import {
  adminStatusFilter, escapeIlike, normalizeDisputeStatus,
} from "@/lib/dispute-logic.mjs";
import { setupMissingResponse } from "../../disputes/_server";
import { profileNames } from "../../chat/_server";

/**
 * Admin dispute queue (migration 0006 table; Phase 6 statuses included).
 * ?status=live (default, all live) | open | all | <any of the 7 statuses>
 * ?q= searches subject, booking code, vendor name and customer/opener
 * name. Detail/resolve: /disputes/[id] + PATCH /api/disputes/[id].
 * Missing table (0006 not run) -> coded setup 503, not a bare 500.
 */
const PAGE_SIZE = 20;
interface Row {
  id: string; subject: string; category: string; status: string;
  resolution: string | null; opened_by: string;
  evidence_paths: string[] | null;
  created_at: string; updated_at: string; resolved_at: string | null;
  bookings: {
    booking_code: string; event_date: string; total_pkr: number;
    token_pkr: number; status: string; customer_id: string;
  } | null;
  vendors: { business_name: string; slug: string } | null;
}
export async function GET(request: Request) {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").replace(/[,()]/g, " ").trim().slice(0, 120);
    const filter = adminStatusFilter(url.searchParams.get("status") ?? "live");
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page"))) || 1);
    let query = admin.from("disputes")
      .select("id,subject,category,status,resolution,opened_by,evidence_paths,created_at,updated_at,resolved_at,bookings(booking_code,event_date,total_pkr,token_pkr,status,customer_id),vendors(business_name,slug)", { count: "exact" })
      .order("created_at", { ascending: false });
    if (filter.kind !== "all") query = query.in("status", filter.statuses);
    if (q) {
      const like = `%${escapeIlike(q)}%`;
      const [byCode, byVendor, byProfile] = await Promise.all([
        admin.from("bookings").select("id,customer_id")
          .ilike("booking_code", like).limit(100),
        admin.from("vendors").select("id")
          .ilike("business_name", like).limit(100),
        admin.from("profiles").select("id")
          .ilike("full_name", like).limit(100),
      ]);
      const profileIds = (byProfile.data ?? []).map((p) => p.id);
      let customerBookingIds: string[] = [];
      if (profileIds.length) {
        const { data } = await admin.from("bookings").select("id")
          .in("customer_id", profileIds).limit(200);
        customerBookingIds = (data ?? []).map((b) => b.id);
      }
      const bookingIds = [...new Set([
        ...(byCode.data ?? []).map((b) => b.id), ...customerBookingIds])];
      const vendorIds = (byVendor.data ?? []).map((v) => v.id);
      const clauses = [`subject.ilike.${like}`];
      if (bookingIds.length) clauses.push(`booking_id.in.(${bookingIds.join(",")})`);
      if (vendorIds.length) clauses.push(`vendor_id.in.(${vendorIds.join(",")})`);
      if (profileIds.length) clauses.push(`opened_by.in.(${profileIds.join(",")})`);
      query = query.or(clauses.join(","));
    }
    const from = (page - 1) * PAGE_SIZE;
    const { data, count, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) return setupMissingResponse(error) ?? serverError();
    const rows = (data ?? []) as unknown as Row[];
    const names = await profileNames(admin, rows.flatMap(
      (r) => [r.opened_by, r.bookings?.customer_id ?? ""]));
    return NextResponse.json({ page, pageSize: PAGE_SIZE, total: count ?? rows.length,
      disputes: rows.map((r) => ({ id: r.id, bookingCode: r.bookings?.booking_code ?? "-",
        vendorName: r.vendors?.business_name ?? "-", vendorSlug: r.vendors?.slug ?? null,
        customerName: names.get(r.bookings?.customer_id ?? "") ?? "Customer",
        openedByName: names.get(r.opened_by) ?? "Party",
        subject: r.subject, category: r.category,
        status: normalizeDisputeStatus(r.status),
        bookingStatus: r.bookings?.status ?? "-",
        eventDate: r.bookings?.event_date ?? "", totalPkr: r.bookings?.total_pkr ?? 0,
        tokenPkr: r.bookings?.token_pkr ?? 0,
        evidenceCount: r.evidence_paths?.length ?? 0,
        resolution: r.resolution, openedAt: r.created_at,
        updatedAt: r.updated_at, resolvedAt: r.resolved_at,
        createdAt: r.created_at })) });
  } catch { return serverError(); }
}
