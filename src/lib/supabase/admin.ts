if (typeof window !== "undefined") throw new Error("admin client is server-only");
import { createClient } from "@supabase/supabase-js";
import { supabaseUrl, serverEnv } from "@/lib/env";
/** Service-role client. Bypasses RLS — server routes only, after auth+role checks. */
export function createAdminClient() {
  const key = serverEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY not configured (server env only)");
  return createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
