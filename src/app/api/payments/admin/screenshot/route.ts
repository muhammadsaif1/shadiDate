import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { adminClient, dbErrorResponse } from "../../_server";

/**
 * Admin-only screenshot view: mints a 5-minute signed URL for the private
 * payment-temp bucket. The storage path itself is never returned, the
 * signed URL is never stored or logged, and every view is audit-logged.
 * POST (not GET) so the URL never lands in browser history/logs via link.
 */
const schema = z.object({ submissionId: z.string().uuid() });
const SIGNED_URL_SECONDS = 300;

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-screenshot:${adminUser.id}`, 30, 60_000)))
    return tooMany();
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Invalid payment reference");
  try {
    const admin = await adminClient();
    const { data, error } = await admin.from("payment_submissions")
      .select("id,screenshot_path,status")
      .eq("id", parsed.data.submissionId).maybeSingle();
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (!data) return badRequest("Payment not found");
    if (!data.screenshot_path)
      return NextResponse.json(
        { error: "No screenshot (none uploaded, or already deleted).",
          code: "no_screenshot" }, { status: 404 });
    const { data: signed, error: signError } = await admin.storage
      .from("payment-temp").createSignedUrl(data.screenshot_path, SIGNED_URL_SECONDS);
    if (signError || !signed?.signedUrl) return serverError();
    await audit(adminUser.id, "payment_submission.screenshot_view",
      "payment_submission", data.id, { status: data.status });
    return NextResponse.json({
      signedUrl: signed.signedUrl, expiresInSeconds: SIGNED_URL_SECONDS });
  } catch { return serverError(); }
}
