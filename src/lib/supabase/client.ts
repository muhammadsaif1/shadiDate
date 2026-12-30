import { createBrowserClient } from "@supabase/ssr";
import { supabaseUrl, supabaseAnonKey } from "@/lib/env";
export function createClient() {
  if (!supabaseUrl || !supabaseAnonKey) throw new Error("Supabase env not configured. Copy .env.example to .env.local");
  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}
