import { NextResponse } from "next/server";
import { isMissingTableError } from "@/lib/bank-logic.mjs";
import { PAY_STRINGS } from "@/lib/i18n-payments";

/**
 * Shared server helpers for Phase 6 payment routes (private folder, not a
 * route). All access is service-role AFTER auth + ownership checks in the
 * route; RLS in migration 0007 is the backstop for direct client access.
 * Never log IBANs, account numbers, screenshot paths or signed URLs.
 */
export type Admin = ReturnType<typeof import("@/lib/supabase/admin").createAdminClient>;

export async function adminClient(): Promise<Admin> {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  return createAdminClient();
}

/**
 * Graceful pre-migration failure: Muhammad may deploy code before running
 * 0007 (or 0006). Return a clear EN/UR message + stable code so clients
 * can translate; never a raw DB error.
 */
export function migrationRequired() {
  return NextResponse.json({
    error: PAY_STRINGS.en.migrationRequired,
    errorUr: PAY_STRINGS.ur.migrationRequired,
    code: "migration_required",
  }, { status: 503 });
}

/** Map a Supabase error to migrationRequired() when 0007 tables are absent. */
export function dbErrorResponse(error: unknown): NextResponse | null {
  return isMissingTableError(error as { code?: string; message?: string })
    ? migrationRequired() : null;
}

export interface SubmissionRow {
  id: string;
  booking_id: string | null;
  premium_request_id: string | null;
  payer_id: string;
  payee_vendor_id: string | null;
  vendor_bank_account_id: string | null;
  platform_payment_account_id: string | null;
  method: string;
  txn_reference: string;
  amount_pkr: number;
  status: string;
  screenshot_path: string | null;
  screenshot_expires_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  rejection_reason: string | null;
  internal_notes: string | null;
  expires_at: string;
  created_at: string;
}

export const SUBMISSION_COLUMNS = "id,booking_id,premium_request_id,payer_id,payee_vendor_id,vendor_bank_account_id,platform_payment_account_id,method,txn_reference,amount_pkr,status,screenshot_path,screenshot_expires_at,reviewed_by,reviewed_at,rejection_reason,internal_notes,expires_at,created_at";

/**
 * Delete screenshot files from the private bucket AND null their paths.
 * Returns count deleted. On storage error paths are kept so the cleanup
 * cron retries — a path is never nulled while its file may still exist.
 */
export async function deleteScreenshots(
  admin: Admin,
  rows: { id: string; screenshot_path: string | null }[],
): Promise<number> {
  const withPath = rows.filter((r) => r.screenshot_path);
  if (!withPath.length) return 0;
  const { error } = await admin.storage.from("payment-temp")
    .remove(withPath.map((r) => r.screenshot_path as string));
  if (error) return 0;
  await admin.from("payment_submissions")
    .update({ screenshot_path: null, screenshot_expires_at: null })
    .in("id", withPath.map((r) => r.id));
  return withPath.length;
}

/**
 * Best-effort in-app notification with own EN/UR text (notify.ts templates
 * do not cover payment kinds). Never throws, never includes bank details,
 * transaction references or screenshot info — amount/status only.
 */
export async function notifyPayment(
  userId: string | null | undefined,
  titleEn: string, titleUr: string,
  bookingId?: string | null,
) {
  if (!userId) return;
  try {
    const admin = await adminClient();
    await admin.from("notifications").insert({
      user_id: userId, kind: "payment_update",
      title: titleEn.slice(0, 300), body: titleEn.slice(0, 300),
      body_ur: titleUr.slice(0, 300), booking_id: bookingId ?? null,
    });
  } catch { /* notifications table may predate migration; best-effort */ }
}
