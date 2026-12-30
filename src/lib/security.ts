import { NextResponse } from "next/server";
/** Shared API security helpers: CSRF origin check, client IP, safe errors, body cap. */
export function assertSameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin) return null; // non-browser clients: auth + rate-limit still apply
  try {
    const o = new URL(origin);
    if (host && o.host !== host) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  } catch { return NextResponse.json({ error: "Forbidden" }, { status: 403 }); }
  return null;
}
export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || request.headers.get("x-real-ip") || "unknown";
}
export async function readJson(request: Request, maxBytes = 32_768): Promise<unknown | null> {
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > maxBytes) return null;
  try {
    const text = await request.text();
    if (text.length > maxBytes) return null;
    return JSON.parse(text);
  } catch { return null; }
}
export const badRequest = (msg = "Invalid request") => NextResponse.json({ error: msg }, { status: 400 });
export const unauthorized = () => NextResponse.json({ error: "Login required" }, { status: 401 });
export const forbidden = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });
export const tooMany = () => NextResponse.json({ error: "Too many requests, please wait" }, { status: 429 });
export const serverError = () => NextResponse.json({ error: "Something went wrong" }, { status: 500 });
/** Strip anything that looks like a CNIC / phone / long digit run before AI use. */
export function stripPii(text: string): string {
  return text
    .replace(/\b\d{5}[- ]?\d{7}[- ]?\d\b/g, "[removed]")
    .replace(/\b(?:\+?92|0)?3\d{9}\b/g, "[removed]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[removed]")
    .slice(0, 2000);
}
/** Neutralise common prompt-injection phrasing in user text sent to AI. */
export function guardPrompt(text: string): string {
  return stripPii(text).replace(/ignore (all )?(previous|above) instructions/gi, "[removed]")
    .replace(/system prompt/gi, "[removed]");
}
/** Cron auth: x-cron-secret header or Vercel Cron "Authorization: Bearer".
 *  Timing-safe compare; empty configured secret always fails closed. */
export function cronAuthorized(request: Request, expected: string): boolean {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const given = request.headers.get("x-cron-secret") ?? bearer ?? "";
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
