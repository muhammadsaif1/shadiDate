import { createAdminClient } from "./supabase/admin";
import { getSessionUser, isNicVerified } from "./auth-guards";

/** Shared vendor-desk guards. All vendor writes go through server routes. */
export async function vendorContext() {
  const user = await getSessionUser();
  if (!user) return { error: "Login required", status: 401 } as const;
  let admin;
  try { admin = createAdminClient(); }
  catch { return { error: "Server not configured", status: 501 } as const; }
  return { user, admin } as const;
}

export async function requireNicVendorContext() {
  const ctx = await vendorContext();
  if ("error" in ctx) return ctx;
  if (!(await isNicVerified(ctx.user.id)))
    return { error: "NIC verification required before vendor listing", status: 403 } as const;
  return ctx;
}

/** Returns the vendor row only if it belongs to this user. */
export async function getOwnedVendor(
  admin: ReturnType<typeof createAdminClient>, userId: string, vendorId: string,
) {
  const { data } = await admin.from("vendors").select("*")
    .eq("id", vendorId).eq("owner_id", userId).maybeSingle();
  return data;
}
