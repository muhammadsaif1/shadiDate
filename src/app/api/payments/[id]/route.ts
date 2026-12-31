import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getSessionUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { canTransitionPayment } from "@/lib/bank-logic.mjs";
import {
  adminClient, dbErrorResponse, deleteScreenshots, SUBMISSION_COLUMNS,
  type SubmissionRow,
} from "../_server";

/** Payer cancels their own pending submission (screenshot deleted). */
const schema = z.object({ action: z.literal("cancel") });

export async function PATCH(request: Request,
  { params }: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await getSessionUser().catch(() => null);
  if (!user) return unauthorized();
  if (!(await rateLimitAsync(`payments-cancel:${user.id}`, 10, 60_000))) return tooMany();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Payment not found");
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Unknown action");
  try {
    const admin = await adminClient();
    const { data, error } = await admin.from("payment_submissions")
      .select(SUBMISSION_COLUMNS).eq("id", id).eq("payer_id", user.id).maybeSingle();
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (!data) return badRequest("Payment not found");
    const submission = data as SubmissionRow;
    if (!canTransitionPayment(submission.status, "cancelled")
      || submission.status !== "pending")
      return badRequest("Only a pending payment can be cancelled");
    const { error: updError } = await admin.from("payment_submissions")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", id).eq("status", "pending");
    if (updError) return serverError();
    await deleteScreenshots(admin, [submission]);
    await audit(user.id, "payment_submission.cancel", "payment_submission", id, {});
    return NextResponse.json({ ok: true, status: "cancelled" });
  } catch { return serverError(); }
}
