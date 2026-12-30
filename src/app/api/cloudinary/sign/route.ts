import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/lib/security";
import { v2 as cloudinary } from "cloudinary";
import { createClient } from "@/lib/supabase/server";
import { serverEnv } from "@/lib/env";
import { rateLimitAsync } from "@/lib/rate-limit";
/** Signed upload for PUBLIC vendor images only. NIC images must never use this. */
export async function POST(request: Request) {
  const __originError = assertSameOrigin(request); if (__originError) return __originError;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!(await rateLimitAsync(`cloudinary:${user.id}`, 20, 60_000))) return NextResponse.json({ error: "Too many uploads" }, { status: 429 });
  const cloudName = serverEnv("CLOUDINARY_CLOUD_NAME"), apiKey = serverEnv("CLOUDINARY_API_KEY"), apiSecret = serverEnv("CLOUDINARY_API_SECRET");
  if (!cloudName || !apiKey || !apiSecret) return NextResponse.json({ error: "Cloudinary not configured" }, { status: 501 });
  const timestamp = Math.round(Date.now() / 1000);
  const folder = `vendors/${user.id}`;
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, apiSecret);
  return NextResponse.json({ cloudName, apiKey, timestamp, folder, signature });
}
