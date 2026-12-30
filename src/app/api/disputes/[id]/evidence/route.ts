import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, forbidden, serverError } from "@/lib/security";
import {
  sniffEvidenceType, validateUploadSize, isOpenDispute, MAX_EVIDENCE_BYTES,
} from "@/lib/chat-logic.mjs";
import { auditLog } from "@/lib/audit";
import {
  guardMutation, requireApiUser, adminClient, readUpload, signedUrl,
  notFound, conflict,
} from "../../../chat/_server";
import { getDispute, isDisputeParty, isAdminUser } from "../../_server";

type Ctx = { params: Promise<{ id: string }> };
const MAX_EVIDENCE_FILES = 10;

/** Attach evidence (JPG/PNG/WebP/PDF <=5MB, magic-byte checked) to the
 *  private dispute-evidence bucket. Only the path is stored. */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound("Dispute not found");
  const auth = await requireApiUser("dispute-evidence", 10);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const dispute = await getDispute(admin, id);
    if (!dispute) return notFound("Dispute not found");
    const adminUser = await isAdminUser(auth.user.id);
    if (!adminUser && !isDisputeParty(dispute, auth.user.id)) return forbidden();
    if (!isOpenDispute(dispute.status)) return conflict("This dispute is closed");
    if ((dispute.evidence_paths ?? []).length >= MAX_EVIDENCE_FILES)
      return badRequest(`At most ${MAX_EVIDENCE_FILES} evidence files per dispute`);
    const up = await readUpload(request, MAX_EVIDENCE_BYTES);
    if ("error" in up) return badRequest(up.error);
    const sizeError = validateUploadSize(up.buffer.length, MAX_EVIDENCE_BYTES);
    if (sizeError) return badRequest(sizeError);
    const sniffed = sniffEvidenceType(up.buffer);
    if (!sniffed)
      return badRequest("Evidence must be a JPG, PNG, WebP image or PDF");
    const path = `${id}/${crypto.randomUUID()}.${sniffed.ext}`;
    const { error: upErr } = await admin.storage.from("dispute-evidence")
      .upload(path, up.buffer, { contentType: sniffed.contentType, upsert: false });
    if (upErr) return serverError();
    const { error } = await admin.from("disputes").update({
      evidence_paths: [...(dispute.evidence_paths ?? []), path],
      updated_at: new Date().toISOString(),
    }).eq("id", id);
    if (error) {
      await admin.storage.from("dispute-evidence").remove([path]);
      return serverError();
    }
    await auditLog(auth.user.id, "dispute.evidence", "dispute", id, {});
    return NextResponse.json({ ok: true, evidence: {
      name: path.split("/").pop(),
      url: await signedUrl(admin, "dispute-evidence", path),
    } }, { status: 201 });
  } catch { return serverError(); }
}
