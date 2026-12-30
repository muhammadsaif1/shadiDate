import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";

/**
 * Pre-login rate-limit gate (called by the login page before signIn).
 * Limits per IP+email and per IP so credential stuffing is slowed before
 * it reaches Supabase Auth (which applies its own limits too).
 * Response is generic and identical whether or not the account exists —
 * no user enumeration. No passwords or OTPs ever pass through here.
 */
const schema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const parsed = schema.safeParse(await readJson(request, 4096));
  if (!parsed.success) return badRequest("Enter a valid email address");
  const ip = clientIp(request);
  const { email } = parsed.data;
  const [perAccount, perIp] = await Promise.all([
    rateLimitAsync(`auth-login:${ip}:${email}`, 10, 10 * 60_000),
    rateLimitAsync(`auth-login-ip:${ip}`, 30, 10 * 60_000),
  ]);
  if (!perAccount || !perIp) return tooMany();
  return NextResponse.json({ ok: true });
}
