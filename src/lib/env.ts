export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const requireNic = process.env.REQUIRE_NIC_VERIFICATION !== "false";
export function serverEnv(name: string): string {
  if (typeof window !== "undefined") throw new Error(`${name} is server-only`);
  return process.env[name] ?? "";
}
