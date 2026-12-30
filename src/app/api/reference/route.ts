import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { CITIES, CATEGORIES } from "@/lib/reference";

/** Cities + categories for forms, from the database when configured.
 *  Before setup it returns the fixed reference names (the cities/categories
 *  ShadiDate serves) with live:false so forms still render honestly. */
export async function GET() {
  if (!isSupabaseConfigured) {
    return NextResponse.json({
      configured: false, live: false,
      cities: CITIES.map((name) => ({ id: name, name })),
      categories: CATEGORIES.map((name) => ({ id: name, name })),
    });
  }
  const supabase = await createClient();
  const [{ data: cities }, { data: categories }] = await Promise.all([
    supabase.from("cities").select("id,name,slug").eq("is_active", true).order("name"),
    supabase.from("categories").select("id,name,slug").order("sort_order"),
  ]);
  return NextResponse.json({ configured: true, live: true, cities: cities ?? [], categories: categories ?? [] });
}
