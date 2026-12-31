import { NextResponse } from "next/server";
import { z } from "zod";
import { badRequest, forbidden, serverError } from "@/lib/security";
import {
  sniffEvidenceType, validateUploadSize, MAX_EVIDENCE_BYTES,
} from "@/lib/chat-logic.mjs";
import { isLiveDispute } from "@/lib/dispute-logic.mjs";
import { auditLog } from "@/lib/audit";
import {
  guardMutation, requireApiUser, adminClient, readUpload, signedUrl, conflict,
} from "../../../chat/_server";
import {
  getDispute, isDisputeParty, isAdminUser, setupMissingResponse,
  notifyDisputeParties,
} from "../../_server";

type Ctx = { params: Promise<{ id: string }> };
const MAX_EVIDENCE_FILES = 10;
const codedNotFound = () => NextResponse.json(
  { error: "Dispute not found", code: "not_found" }, { status: 404 });

/**
 * Attach evidence (JPG/PNG/WebP/PDF <=5MB, magic-byte checked) to the
 * private dispute-evidence bucket. Only the path is stored. The
 * evidence_paths append is optimistic-concurrency retried so two parties
 * uploading at once cannot silently overwrite each other's file list;
 * a missing bucket (0006 not run) returns the coded setup 503 and the
 * uploaded object is cleaned up on any failure.
 */
export async function POST(request: Request, { params }: Ctx) {
  const o = guardMutation(request); if (o) return o;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return codedNotFound();
  const auth = await requireApiUser("dispute-evidence", 10);
  if ("error" in auth) return auth.error;
  try {
    const admin = await adminClient();
    const { dispute, error: getError } = await getDispute(admin, id);
    if (getError) return setupMissingResponse(getError) ?? serverError();
    if (!dispute) return codedNotFound();
    const adminUser = await isAdminUser(auth.user.id);
    if (!adminUser && !isDisputeParty(dispute, auth.user.id)) return forbidden();
    if (!isLiveDispute(dispute.status))
      return conflict("This dispute is finished");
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
    if (upErr) return setupMissingResponse(upErr) ?? serverError();
    let paths = dispute.evidence_paths ?? [];
    let seenUpdatedAt = dispute.updated_at;
    let saved = false;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      if (paths.length >= MAX_EVIDENCE_FILES) break;
      const { data, error } = await admin.from("disputes").update({
        evidence_paths: [...paths, path],
        updated_at: new Date().toISOString(),
      }).eq("id", id).eq("updated_at", seenUpdatedAt).select("id");
      if (error) {
        await admin.storage.from("dispute-evidence").remove([path]);
        return setupMissingResponse(error) ?? serverError();
      }
      if ((data ?? []).length > 0) { saved = true; break; }
      const fresh = await getDispute(admin, id); // someone else appended
      if (!fresh.dispute) break;
      paths = fresh.dispute.evidence_paths ?? [];
      seenUpdatedAt = fresh.dispute.updated_at;
    }
    if (!saved) {
      await admin.storage.from("dispute-evidence").remove([path]);
      return conflict("Evidence changed while uploading — please try again");
    }
    await auditLog(auth.user.id, "dispute.evidence", "dispute", id,
      { files: paths.length + 1 });
    await notifyDisputeParties(dispute, auth.user.id);
    return NextResponse.json({ ok: true, evidence: {
      name: path.split("/").pop(),
      url: await signedUrl(admin, "dispute-evidence", path),
    } }, { status: 201 });
  } catch { return serverError(); }
}
