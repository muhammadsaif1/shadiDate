import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";

/**
 * Pre-signup / OTP-resend rate-limit gate (called by the register page
 * before supabase.auth.signUp and before supabase.auth.resend).
 * Supabase Auth owns the OTP itself: codes are hashed server-side,
 * expire, and are single-use — we store no OTPs of our own. This gate
 * only caps how often signup/resend emails can be triggered per IP and
 * per email. Generic responses; nothing here reveals whether an
 * account already exists.
 */
const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  action: z.enum(["signup", "resend"]).optional().default("signup"),
});

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const parsed = schema.safeParse(await readJson(request, 4096));
  if (!parsed.success) return badRequest("Enter a valid email address");
  const ip = clientIp(request);
  const { email, action } = parsed.data;
  const checks = action === "resend"
    ? [
        rateLimitAsync(`auth-otp-resend:${email}`, 3, 10 * 60_000),
        rateLimitAsync(`auth-otp-resend-ip:${ip}`, 10, 10 * 60_000),
      ]
    : [
        rateLimitAsync(`auth-signup:${email}`, 3, 60 * 60_000),
        rateLimitAsync(`auth-signup-ip:${ip}`, 10, 60 * 60_000),
      ];
  const results = await Promise.all(checks);
  if (results.some((ok) => !ok)) return tooMany();
  return NextResponse.json({ ok: true });
}
