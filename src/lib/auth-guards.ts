import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { isSupabaseConfigured, requireNic } from "./env";
import type { Role } from "./types";
export async function getSessionUser() {
  if (!isSupabaseConfigured) return null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}
export async function requireUser(next = "/dashboard") {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}
export async function getUserRoles(userId: string): Promise<Role[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).map((r: { role: Role }) => r.role);
}
export async function requireRole(role: Role) {
  const user = await requireUser(role === "admin" ? "/admin" : "/vendor");
  const roles = await getUserRoles(user.id);
  if (!roles.includes(role) && !roles.includes("admin")) redirect("/dashboard?error=forbidden");
  return user;
}
/** API-route admin guard: returns the admin user or null (caller sends 401/403). */
export async function getAdminUser() {
  const user = await getSessionUser();
  if (!user) return null;
  const roles = await getUserRoles(user.id);
  return roles.includes("admin") ? user : null;
}
export async function isNicVerified(userId: string): Promise<boolean> {
  if (!requireNic) return true;
  const supabase = await createClient();
  const { data } = await supabase.from("nic_verifications").select("status").eq("user_id", userId).maybeSingle();
  return data?.status === "verified";
}
/** NIC gate: browsing is open; booking / vendor listing require verified NIC. */
export async function requireNicVerified() {
  const user = await requireUser("/verify-nic");
  if (!requireNic) return user;
  const supabase = await createClient();
  const { data } = await supabase.from("nic_verifications").select("status").eq("user_id", user.id).maybeSingle();
  if (data?.status !== "verified") redirect("/verify-nic?required=1");
  return user;
}
