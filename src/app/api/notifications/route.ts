import { NextResponse } from "next/server";
import { notificationReadSchema } from "@/lib/validation";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";

async function ctx() {
  if (!isSupabaseConfigured) return null;
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return null;
  const { createClient } = await import("@/lib/supabase/server");
  return { user, supabase: await createClient() };
}
/** Notifications — database only, own rows.
 *  GET contract: { live, authenticated, notifications, unread }.
 *  Unconfigured -> live:false; signed out -> 401 with authenticated:false. */
export async function GET() {
  if (!isSupabaseConfigured)
    return NextResponse.json({ live: false, authenticated: false, notifications: [], unread: 0 });
  const c = await ctx();
  if (!c) return NextResponse.json(
    { error: "Login required", live: true, authenticated: false, notifications: [], unread: 0 },
    { status: 401 });
  const { data } = await c.supabase.from("notifications")
    .select("id,kind,title,body_ur,booking_id,read_at,created_at")
    .eq("user_id", c.user.id).order("created_at", { ascending: false }).limit(100);
  const list = data ?? [];
  return NextResponse.json({ live: true, authenticated: true, notifications: list,
    unread: list.filter((n: { read_at: string | null }) => !n.read_at).length });
}
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  const c = await ctx(); if (!c) return unauthorized();
  if (!(await rateLimitAsync(`notif:${c.user.id}`, 60, 60_000))) return tooMany();
  const parsed = notificationReadSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    let q = admin.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("user_id", c.user.id).is("read_at", null);
    if (parsed.data.id && !parsed.data.all) q = q.eq("id", parsed.data.id);
    const { error } = await q;
    if (error) return serverError();
    return NextResponse.json({ ok: true });
  } catch { return serverError(); }
}
