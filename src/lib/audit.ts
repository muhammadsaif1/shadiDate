import { createAdminClient } from "./supabase/admin";
/** Never pass CNIC numbers, tokens or secrets in metadata. */
export async function auditLog(actorId: string | null, action: string, entity: string, entityId?: string, metadata: Record<string, unknown> = {}) {
  try { await createAdminClient().from("audit_logs").insert({ actor_id: actorId, action, entity, entity_id: entityId ?? null, metadata }); }
  catch { /* audit must not break the request; monitor via logs */ }
}
