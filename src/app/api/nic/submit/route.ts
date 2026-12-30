import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { nicConfirmSchema } from "@/lib/validation";
import { cnicHash, encryptCnic, maskCnic, validateCnicRules } from "@/lib/cnic-crypto";
import { NIC_AUTO_VERIFY_CONFIDENCE } from "@/lib/nic-ocr";
import { auditLog } from "@/lib/audit";
import { rateLimitAsync } from "@/lib/rate-limit";

export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!(await rateLimitAsync(`nic-submit:${user.id}`, 5, 60_000)))
    return NextResponse.json({ error: "Too many attempts" }, { status: 429 });
  const parsed = nicConfirmSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid data" }, { status: 400 });
  const d = parsed.data;
  if (!d.frontPath.startsWith(`${user.id}/`) || !d.backPath.startsWith(`${user.id}/`))
    return NextResponse.json({ error: "Invalid document path" }, { status: 403 });
  const ruleErrors = validateCnicRules(d.dateOfBirth, d.expiryDate);
  if (ruleErrors.length) return NextResponse.json({ error: ruleErrors[0] }, { status: 400 });

  let admin;
  try { admin = createAdminClient(); }
  catch { return NextResponse.json({ error: "Server not configured" }, { status: 501 }); }

  // Confidence comes from the server extraction record only. It counts only if
  // user, image paths and CNIC hash all match what the provider actually read,
  // so editing fields after extraction (or faking confidence) -> manual review.
  let confidence = 0;
  let provider = "manual";
  if (d.extractionId) {
    const { data: ext } = await admin.from("nic_extractions")
      .select("user_id,front_path,back_path,cnic_hash,confidence,provider,expires_at")
      .eq("id", d.extractionId).maybeSingle();
    if (ext && ext.user_id === user.id && ext.front_path === d.frontPath && ext.back_path === d.backPath
        && ext.cnic_hash === cnicHash(d.cnicNumber)
        && new Date(ext.expires_at).getTime() > Date.now()) {
      confidence = Number(ext.confidence) || 0;
      provider = ext.provider;
    }
  }
  const autoVerify = confidence >= NIC_AUTO_VERIFY_CONFIDENCE;

  const { error } = await admin.from("nic_verifications").upsert({
    user_id: user.id,
    status: autoVerify ? "verified" : "pending",
    full_name: d.fullName,
    cnic_encrypted: encryptCnic(d.cnicNumber),
    cnic_hash: cnicHash(d.cnicNumber),
    cnic_masked: maskCnic(d.cnicNumber),
    date_of_birth: d.dateOfBirth, expiry_date: d.expiryDate,
    front_path: d.frontPath, back_path: d.backPath,
    ocr_confidence: confidence, ocr_provider: provider,
    reviewed_by: null, reviewed_at: null, rejection_reason: null,
    image_delete_after: autoVerify ? new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() : null,
    images_deleted_at: null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id" });
  if (error) {
    return NextResponse.json(
      { error: "Could not save verification. This CNIC may already be verified on another account." },
      { status: 409 },
    );
  }
  await auditLog(user.id, autoVerify ? "nic.auto_verified" : "nic.submitted_pending",
    "nic_verifications", user.id, { confidence, provider });
  return NextResponse.json({ status: autoVerify ? "verified" : "pending", cnicMasked: maskCnic(d.cnicNumber) });
}
