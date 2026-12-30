import { NextResponse } from "next/server";
import { unauthorized } from "@/lib/security";
import { isSupabaseConfigured } from "@/lib/env";
import { payoutStatement } from "@/lib/phase3-logic.mjs";

/** Vendor earnings/payout statement for own vendors only. */
export async function GET() {
  if (!isSupabaseConfigured)
    return NextResponse.json({ live: false, vendors: [], statement: payoutStatement([]) }, { status: 503 });
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const { createClient } = await import("@/lib/supabase/server");
  const supabase = await createClient();
  const { data: mine } = await supabase.from("vendors").select("id,business_name").eq("owner_id", user.id);
  const ids = (mine ?? []).map((v: { id: string }) => v.id);
  if (!ids.length) return NextResponse.json({ live: true, vendors: [], statement: payoutStatement([]) });
  const { data } = await supabase.from("bookings")
    .select("booking_code,event_date,total_pkr,token_pkr,commission_pkr,status")
    .in("vendor_id", ids).order("event_date").limit(500);
  return NextResponse.json({ live: true, vendors: mine, statement: payoutStatement(data ?? []) });
}
