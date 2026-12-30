import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getNicOcrProvider } from "@/lib/nic-ocr";
import { cnicHash } from "@/lib/cnic-crypto";
import { rateLimitAsync } from "@/lib/rate-limit";
import type { ExtractedNic } from "@/lib/types";

const bodySchema = z.object({ frontPath: z.string().min(1), backPath: z.string().min(1) });
const MANUAL: ExtractedNic = {
  fullName: "", nameUrdu: "", cnicNumber: "", dateOfBirth: "", expiryDate: "",
  confidence: 0, provider: "manual", warnings: ["manual_review"],
};

export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!(await rateLimitAsync(`nic-extract:${user.id}`, 5, 60_000)))
    return NextResponse.json({ error: "Too many attempts, wait a minute" }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { frontPath, backPath } = parsed.data;
  // Paths must belong to this user — prevents reading someone else's NIC.
  if (!frontPath.startsWith(`${user.id}/`) || !backPath.startsWith(`${user.id}/`))
    return NextResponse.json({ error: "Invalid document path" }, { status: 403 });

  let admin;
  try { admin = createAdminClient(); }
  catch { return NextResponse.json({ error: "Server not configured" }, { status: 501 }); }

  const sign = async (path: string) => {
    const { data, error } = await admin.storage.from("nic-documents").createSignedUrl(path, 300);
    if (error || !data) throw new Error("sign failed");
    return data.signedUrl;
  };

  let extracted: ExtractedNic;
  try {
    const [frontSignedUrl, backSignedUrl] = await Promise.all([sign(frontPath), sign(backPath)]);
    extracted = await getNicOcrProvider().extract({ frontSignedUrl, backSignedUrl });
  } catch {
    // Provider/storage failure must not block the user: manual entry + admin review.
    // Never log the error detail here — it may contain signed URLs.
    extracted = MANUAL;
  }

  // Record extraction server-side; submit trusts ONLY this confidence.
  let extractionId: string | null = null;
  try {
    const { data } = await admin.from("nic_extractions").insert({
      user_id: user.id, front_path: frontPath, back_path: backPath,
      cnic_hash: extracted.cnicNumber ? cnicHash(extracted.cnicNumber) : null,
      confidence: extracted.confidence, provider: extracted.provider ?? "stub",
      warnings: extracted.warnings ?? [],
    }).select("id").single();
    extractionId = data?.id ?? null;
  } catch { /* migration 0002 not run yet -> confidence 0 path, manual review */ }

  return NextResponse.json({ extracted, extractionId });
}
