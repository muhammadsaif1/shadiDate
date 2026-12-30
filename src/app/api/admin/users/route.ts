import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";

/**
 * Admin user management: list profiles + roles + NIC status (service
 * role, admin only, server-paginated, searchable) and grant/revoke the
 * vendor/admin roles. Every role change is audit-logged. An admin can
 * never remove their own admin role, and the last admin cannot be
 * removed at all (lockout protection).
 */
const PAGE_SIZE = 20;

const roleChangeSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["vendor", "admin"]),
  action: z.enum(["grant", "revoke"]),
});

export async function GET(request: Request) {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
    const role = url.searchParams.get("role") ?? "";
    const nic = url.searchParams.get("nic") ?? "";
    const page = Math.max(1, Math.floor(Number(url.searchParams.get("page"))) || 1);

    // Optional id filters from role / NIC status / email search.
    let idFilter: Set<string> | null = null as Set<string> | null;
    const intersect = (ids: string[]) => {
      idFilter = idFilter === null ? new Set(ids)
        : new Set(ids.filter((id) => idFilter!.has(id)));
    };
    if (["customer", "vendor", "admin"].includes(role)) {
      const { data } = await admin.from("user_roles").select("user_id")
        .eq("role", role).limit(5000);
      intersect((data ?? []).map((r: { user_id: string }) => r.user_id));
    }
    if (["not_started", "pending", "verified", "rejected"].includes(nic)) {
      const { data } = await admin.from("nic_verifications").select("user_id")
        .eq("status", nic).limit(5000);
      intersect((data ?? []).map((r: { user_id: string }) => r.user_id));
    }
    if (q.includes("@")) {
      // Email lives in auth.users, not profiles: scan the auth list.
      const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      intersect((data?.users ?? [])
        .filter((u) => (u.email ?? "").toLowerCase().includes(q.toLowerCase()))
        .map((u) => u.id));
    }
    if (idFilter !== null && idFilter.size === 0)
      return NextResponse.json({ users: [], page, pageSize: PAGE_SIZE, total: 0, me: adminUser.id });

    let query = admin.from("profiles")
      .select("id,full_name,phone,created_at", { count: "exact" })
      .order("created_at", { ascending: false });
    if (idFilter !== null) query = query.in("id", [...idFilter].slice(0, 5000));
    if (q && !q.includes("@")) {
      const safe = q.replace(/[%_,()]/g, " ");
      query = query.or(`full_name.ilike.%${safe}%,phone.ilike.%${safe}%`);
    }
    const from = (page - 1) * PAGE_SIZE;
    const { data: profiles, count, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) return serverError();
    const rows = profiles ?? [];
    const ids = rows.map((p: { id: string }) => p.id);

    const [roles, nics, emails] = await Promise.all([
      ids.length ? admin.from("user_roles").select("user_id,role").in("user_id", ids)
        : Promise.resolve({ data: [] as { user_id: string; role: string }[] }),
      ids.length ? admin.from("nic_verifications").select("user_id,status").in("user_id", ids)
        : Promise.resolve({ data: [] as { user_id: string; status: string }[] }),
      Promise.all(ids.map(async (id: string) => {
        try {
          const { data } = await admin.auth.admin.getUserById(id);
          return [id, data?.user?.email ?? null] as const;
        } catch { return [id, null] as const; }
      })),
    ]);
    const roleMap = new Map<string, string[]>();
    for (const r of roles.data ?? [])
      roleMap.set(r.user_id, [...(roleMap.get(r.user_id) ?? []), r.role]);
    const nicMap = new Map((nics.data ?? []).map((n) => [n.user_id, n.status]));
    const emailMap = new Map(emails);

    return NextResponse.json({
      page, pageSize: PAGE_SIZE, total: count ?? rows.length, me: adminUser.id,
      users: rows.map((p: { id: string; full_name: string | null; phone: string | null; created_at: string }) => ({
        id: p.id, fullName: p.full_name, phone: p.phone, createdAt: p.created_at,
        email: emailMap.get(p.id) ?? null,
        roles: roleMap.get(p.id) ?? [],
        nicStatus: nicMap.get(p.id) ?? "not_started",
      })),
    });
  } catch { return serverError(); }
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-users:${adminUser.id}`, 30, 60_000))) return tooMany();
  const parsed = roleChangeSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check the role change request");
  const { userId, role, action } = parsed.data;
  if (action === "revoke" && role === "admin" && userId === adminUser.id)
    return badRequest("You cannot remove your own admin role");
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    if (action === "revoke" && role === "admin") {
      const { count } = await admin.from("user_roles")
        .select("user_id", { count: "exact", head: true }).eq("role", "admin");
      if ((count ?? 0) <= 1) return badRequest("Cannot remove the last admin");
    }
    if (action === "grant") {
      const { error } = await admin.from("user_roles")
        .upsert({ user_id: userId, role }, { onConflict: "user_id,role" });
      if (error) return badRequest("Could not grant role — user may not exist");
    } else {
      const { error } = await admin.from("user_roles").delete()
        .eq("user_id", userId).eq("role", role);
      if (error) return serverError();
    }
    await audit(adminUser.id, `user.role_${action}`, "user", userId, { role });
    return NextResponse.json({ ok: true, userId, role, action });
  } catch { return serverError(); }
}
