import { NextResponse } from "next/server";
import { plannerItemSchema } from "@/lib/validation";
import type { z } from "zod";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";

/** Wedding planner CRUD — database only, own rows via RLS.
 *  GET contract: { live, authenticated, plan, checklist, budget, guests }.
 *  Unconfigured -> live:false; signed out -> 401 with authenticated:false.
 *  The client shows a sign-in empty state for both; nothing is kept locally. */
async function ctx() {
  if (!isSupabaseConfigured) return null;
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser();
  if (!user) return null;
  const { createClient } = await import("@/lib/supabase/server");
  return { user, supabase: await createClient() };
}
export async function GET() {
  if (!isSupabaseConfigured)
    return NextResponse.json({ live: false, authenticated: false, plan: null, checklist: [], budget: [], guests: [] });
  const c = await ctx();
  if (!c) return NextResponse.json(
    { error: "Login required", live: true, authenticated: false, plan: null, checklist: [], budget: [], guests: [] },
    { status: 401 });
  const [plan, checklist, budget, guests] = await Promise.all([
    c.supabase.from("wedding_plans").select("*").eq("user_id", c.user.id).maybeSingle(),
    c.supabase.from("checklist_items").select("*").eq("user_id", c.user.id).order("sort_order").limit(200),
    c.supabase.from("budget_items").select("*").eq("user_id", c.user.id).limit(200),
    c.supabase.from("guest_groups").select("*").eq("user_id", c.user.id).limit(100),
  ]);
  return NextResponse.json({ live: true, authenticated: true, plan: plan.data, checklist: checklist.data ?? [],
    budget: budget.data ?? [], guests: guests.data ?? [] });
}
const TABLES = { checklist: "checklist_items", budget: "budget_items", guest: "guest_groups" } as const;
type PlannerInput = z.infer<typeof plannerItemSchema>;
type ChecklistRow = { user_id: string; title: string; done: boolean; due_on: string | null };
type BudgetRow = { user_id: string; category: string; planned_pkr: number; actual_pkr: number; booking_id: string | null };
type GuestRow = { user_id: string; name: string; invited: number; confirmed: number };
function rowFor(kind: "checklist" | "budget" | "guest", d: PlannerInput, userId: string) {
  if (kind === "checklist") return { user_id: userId, title: d.title ?? "", done: d.done ?? false, due_on: d.dueOn ?? null };
  if (kind === "budget") return { user_id: userId, category: d.category ?? "Other", planned_pkr: d.plannedPkr ?? 0,
    actual_pkr: d.actualPkr ?? 0, booking_id: d.bookingId ?? null };
  return { user_id: userId, name: d.name ?? "Guests", invited: d.invited ?? 0, confirmed: d.confirmed ?? 0 };
}
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  const c = await ctx(); if (!c) return unauthorized();
  if (!(await rateLimitAsync(`planner:${c.user.id}`, 60, 60_000))) return tooMany();
  const parsed = plannerItemSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check planner details");
  const d = parsed.data;
  try {
    if (d.kind === "plan") {
      const { data, error } = await c.supabase.from("wedding_plans").upsert(
        { user_id: c.user.id, event_date: d.eventDate ?? null, city: d.city ?? null,
          total_budget_pkr: d.totalBudgetPkr ?? null, updated_at: new Date().toISOString() },
        { onConflict: "user_id" }).select().single();
      if (error) return serverError();
      return NextResponse.json({ ok: true, plan: data });
    }
    // Explicit per-table calls keep each row shape type-checked (no casts).
    const table = TABLES[d.kind];
    const row = rowFor(d.kind, d, c.user.id);
    const query = d.kind === "checklist"
      ? (d.id ? c.supabase.from(table).update(row as ChecklistRow).eq("id", d.id).eq("user_id", c.user.id)
              : c.supabase.from(table).insert(row as ChecklistRow))
      : d.kind === "budget"
      ? (d.id ? c.supabase.from(table).update(row as BudgetRow).eq("id", d.id).eq("user_id", c.user.id)
              : c.supabase.from(table).insert(row as BudgetRow))
      : (d.id ? c.supabase.from(table).update(row as GuestRow).eq("id", d.id).eq("user_id", c.user.id)
              : c.supabase.from(table).insert(row as GuestRow));
    const { data, error } = await query.select().single();
    if (error) return d.id ? badRequest("Item not found") : serverError();
    return NextResponse.json({ ok: true, item: data });
  } catch { return serverError(); }
}
export async function DELETE(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  const c = await ctx(); if (!c) return unauthorized();
  if (!(await rateLimitAsync(`planner-del:${c.user.id}`, 60, 60_000))) return tooMany();
  const parsed = plannerItemSchema.safeParse(await readJson(request));
  if (!parsed.success || !parsed.data.id || parsed.data.kind === "plan") return badRequest();
  const { error } = await c.supabase.from(TABLES[parsed.data.kind]).delete()
    .eq("id", parsed.data.id).eq("user_id", c.user.id);
  if (error) return serverError();
  return NextResponse.json({ ok: true });
}
