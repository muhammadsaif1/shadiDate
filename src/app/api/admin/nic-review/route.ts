import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { z } from "zod";
import { getAdminUser } from "@/lib/auth-guards";
import { createAdminClient } from "@/lib/supabase/admin";

import { auditLog } from "@/lib/audit";
import { rateLimitAsync } from "@/lib/rate-limit";

/**
 * Admin NIC review queue.
 * GET  -> pending verifications (lowest OCR confidence first) + duplicate warning.
 * POST {action:"image-urls", id} -> short-lived signed URLs (audit-logged).
 * POST {action:"decision", id, decision, reason?} -> approve/reject (pending only).
 * POST {action:"retention"} -> delete images past image_delete_after.
 * Full CNIC is never returned; masked only.
 */
const actionSchema = z.union([
  z.object({ action: z.literal("image-urls"), id: z.string().uuid() }),
  z.object({ action: z.literal("retention") }),
  z.object({
    action: z.literal("decision"), id: z.string().uuid(),
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().min(3).max(500).optional(),
  }),
]);

async function guard() {
  const adminUser = await getAdminUser();
  if (!adminUser) return null;
  try { return { adminUser, admin: createAdminClient() }; }
  catch { return null; }
}

export async function GET() {
  const ctx = await guard();
  if (!ctx) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { admin } = ctx;
  const { data: pending, error } = await admin.from("nic_verifications")
    .select("id,user_id,status,full_name,cnic_masked,cnic_hash,date_of_birth,expiry_date,ocr_confidence,ocr_provider,front_path,back_path,created_at,updated_at")
    .eq("status", "pending")
    .order("ocr_confidence", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) return NextResponse.json({ error: "Could not load queue" }, { status: 500 });

  // Duplicate warning: same CNIC hash on another account (any status).
  const hashes = [...new Set((pending ?? []).map((p) => p.cnic_hash).filter(Boolean))];
  const duplicateHashes = new Set<string>();
  if (hashes.length) {
    const { data: others } = await admin.from("nic_verifications")
      .select("user_id,cnic_hash,status").in("cnic_hash", hashes);
    for (const p of pending ?? []) {
      if (p.cnic_hash && (others ?? []).some((o) => o.cnic_hash === p.cnic_hash && o.user_id !== p.user_id))
        duplicateHashes.add(p.cnic_hash);
    }
  }
  const queue = (pending ?? []).map(({ cnic_hash, front_path, back_path, ...rest }) => ({
    ...rest,
    hasImages: Boolean(front_path && back_path),
    duplicateCnicWarning: Boolean(cnic_hash && duplicateHashes.has(cnic_hash)),
  }));
  const { count: retentionDue } = await admin.from("nic_verifications")
    .select("id", { count: "exact", head: true })
    .is("images_deleted_at", null)
    .lt("image_delete_after", new Date().toISOString());
  return NextResponse.json({ queue, retentionDue: retentionDue ?? 0 });
}

export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const ctx = await guard();
  if (!ctx) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { adminUser, admin } = ctx;
  if (!(await rateLimitAsync(`admin-nic:${adminUser.id}`, 60, 60_000)))
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request" }, { status: 400 });
  const body = parsed.data;

  if (body.action === "image-urls") {
    const { data: row } = await admin.from("nic_verifications")
      .select("id,user_id,front_path,back_path,images_deleted_at").eq("id", body.id).maybeSingle();
    if (!row || !row.front_path || !row.back_path || row.images_deleted_at)
      return NextResponse.json({ error: "Images not available" }, { status: 404 });
    const sign = async (path: string) => {
      const { data, error } = await admin.storage.from("nic-documents").createSignedUrl(path, 300);
      if (error || !data) throw new Error("sign failed");
      return data.signedUrl;
    };
    try {
      const [frontUrl, backUrl] = await Promise.all([sign(row.front_path), sign(row.back_path)]);
      await auditLog(adminUser.id, "nic.admin_viewed_images", "nic_verifications", row.id, {});
      return NextResponse.json({ frontUrl, backUrl, expiresInSeconds: 300 });
    } catch {
      return NextResponse.json({ error: "Could not open images" }, { status: 502 });
    }
  }

  if (body.action === "retention") {
    const { data: due } = await admin.from("nic_verifications")
      .select("id,front_path,back_path")
      .is("images_deleted_at", null)
      .lt("image_delete_after", new Date().toISOString())
      .limit(100);
    let deleted = 0;
    for (const row of due ?? []) {
      const paths = [row.front_path, row.back_path].filter(Boolean) as string[];
      if (paths.length) await admin.storage.from("nic-documents").remove(paths);
      const { error } = await admin.from("nic_verifications")
        .update({ images_deleted_at: new Date().toISOString(), front_path: null, back_path: null })
        .eq("id", row.id);
      if (!error) deleted++;
    }
    await auditLog(adminUser.id, "nic.retention_delete", "nic_verifications", undefined, { deleted });
    return NextResponse.json({ deleted });
  }

  if (body.decision === "reject" && !body.reason)
    return NextResponse.json({ error: "Rejection reason is required" }, { status: 400 });
  // decision: pending -> verified | rejected only (no re-deciding settled rows)
  const { data: row } = await admin.from("nic_verifications")
    .select("id,user_id,status,cnic_hash").eq("id", body.id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (row.status !== "pending")
    return NextResponse.json({ error: `Already ${row.status}` }, { status: 409 });

  if (body.decision === "approve" && row.cnic_hash) {
    const { data: clash } = await admin.from("nic_verifications")
      .select("id").eq("cnic_hash", row.cnic_hash).eq("status", "verified")
      .neq("user_id", row.user_id).maybeSingle();
    if (clash)
      return NextResponse.json({ error: "This CNIC is already verified on another account" }, { status: 409 });
  }

  const now = new Date();
  const update = body.decision === "approve"
    ? { status: "verified", reviewed_by: adminUser.id, reviewed_at: now.toISOString(),
        rejection_reason: null,
        image_delete_after: new Date(now.getTime() + 30 * 24 * 3600 * 1000).toISOString(),
        updated_at: now.toISOString() }
    : { status: "rejected", reviewed_by: adminUser.id, reviewed_at: now.toISOString(),
        rejection_reason: body.reason,
        // Rejected images are kept only briefly for dispute, then retention deletes.
        image_delete_after: new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString(),
        updated_at: now.toISOString() };
  const { error } = await admin.from("nic_verifications").update(update)
    .eq("id", body.id).eq("status", "pending");
  if (error) return NextResponse.json({ error: "Could not save decision" }, { status: 500 });
  await auditLog(adminUser.id, body.decision === "approve" ? "nic.admin_approved" : "nic.admin_rejected",
    "nic_verifications", body.id, body.decision === "reject" ? { reason: body.reason } : {});
  return NextResponse.json({ ok: true, status: update.status });
}
