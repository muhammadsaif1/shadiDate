import { NextResponse } from "next/server";
import { assertSameOrigin, unauthorized } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { isSupabaseConfigured } from "@/lib/env";
import { SIGNED_URL_SECONDS } from "@/lib/chat-logic.mjs";

/**
 * Shared server helpers for Phase 5 chat/dispute routes (private folder,
 * not a route). All data access is service-role AFTER auth + participant
 * checks here/in the route; RLS in migration 0006 is the backstop for any
 * direct client access. Errors are generic — no stack/secret leakage.
 */
export type Admin = ReturnType<typeof import("@/lib/supabase/admin").createAdminClient>;

export const notConfigured = () =>
  NextResponse.json({ error: "This feature is not available yet" }, { status: 503 });
export const notFound = (what = "Not found") =>
  NextResponse.json({ error: what }, { status: 404 });
export const conflict = (msg: string) =>
  NextResponse.json({ error: msg }, { status: 409 });

/** Same-origin CSRF check for mutations (mirrors existing routes). */
export function guardMutation(request: Request): NextResponse | null {
  return assertSameOrigin(request);
}

/** Authenticated user or an error response. Rate-limits per user+bucket. */
export async function requireApiUser(
  rateKey: string, limit = 60, windowMs = 60_000,
): Promise<{ user: { id: string } } | { error: NextResponse }> {
  if (!isSupabaseConfigured) return { error: notConfigured() };
  const { getSessionUser } = await import("@/lib/auth-guards");
  const user = await getSessionUser().catch(() => null);
  if (!user) return { error: unauthorized() };
  if (!(await rateLimitAsync(`${rateKey}:${user.id}`, limit, windowMs)))
    return { error: NextResponse.json(
      { error: "Too many requests, please wait" }, { status: 429 }) };
  return { user };
}

export async function adminClient(): Promise<Admin> {
  const { createAdminClient } = await import("@/lib/supabase/admin");
  return createAdminClient();
}

export interface ConversationRow {
  id: string; customer_id: string; vendor_id: string; vendor_owner_id: string;
  status: string; last_message_at: string | null; created_at: string;
  vendors?: { business_name: string; slug: string } | null;
}
export async function getConversation(admin: Admin, id: string) {
  const { data } = await admin.from("conversations")
    .select("id,customer_id,vendor_id,vendor_owner_id,status,last_message_at,created_at,vendors(business_name,slug)")
    .eq("id", id).maybeSingle();
  return (data ?? null) as ConversationRow | null;
}
export const isConvParticipant = (c: ConversationRow, userId: string) =>
  c.customer_id === userId || c.vendor_owner_id === userId;

/** Display names from profiles (never phone/email). */
export async function profileNames(admin: Admin, ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  const names = new Map<string, string>();
  if (!unique.length) return names;
  const { data } = await admin.from("profiles")
    .select("id,full_name").in("id", unique);
  for (const p of data ?? []) if (p.full_name) names.set(p.id, p.full_name);
  return names;
}

/** 5-minute signed URL for a private-bucket path; null on any failure. */
export async function signedUrl(admin: Admin, bucket: string, path: string) {
  const { data, error } = await admin.storage.from(bucket)
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  return error ? null : data?.signedUrl ?? null;
}

/**
 * Read one multipart file field with a hard size cap. Rejects oversized
 * bodies before parsing when content-length is present.
 */
export async function readUpload(request: Request, maxBytes: number) {
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > maxBytes + 65_536) return { error: "File must be 5 MB or smaller" };
  let form: FormData;
  try { form = await request.formData(); }
  catch { return { error: "Invalid upload" }; }
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Choose a file to upload" };
  if (file.size <= 0) return { error: "File is empty" };
  if (file.size > maxBytes) return { error: "File must be 5 MB or smaller" };
  const caption = form.get("body");
  return { file, buffer: Buffer.from(await file.arrayBuffer()),
    caption: typeof caption === "string" ? caption : "" };
}

/** Delete temp-photo files + null their paths. Returns deleted count. */
export async function deleteTempPhotos(
  admin: Admin, rows: { id: string; temp_photo_path: string | null }[],
) {
  const withPath = rows.filter((r) => r.temp_photo_path);
  if (!withPath.length) return 0;
  const paths = withPath.map((r) => r.temp_photo_path as string);
  const { error } = await admin.storage.from("chat-temp").remove(paths);
  if (error) return 0; // keep paths so the cron sweep retries
  await admin.from("chat_messages")
    .update({ temp_photo_path: null, expires_at: null })
    .in("id", withPath.map((r) => r.id));
  return withPath.length;
}
