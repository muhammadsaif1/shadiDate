import { NextResponse } from "next/server";
import { isSupabaseConfigured, serverEnv } from "@/lib/env";
/** Health/monitoring: booleans only — never secret values or account data. */
export async function GET() {
  return NextResponse.json({
    ok: true, service: "shadidate", version: "phase5",
    time: new Date().toISOString(),
    configured: {
      supabase: isSupabaseConfigured,
      serviceRole: Boolean(serverEnv("SUPABASE_SERVICE_ROLE_KEY")),
      cloudinary: Boolean(serverEnv("CLOUDINARY_CLOUD_NAME")),
      ai: Boolean(serverEnv("AI_API_KEY")),
      ocr: serverEnv("NIC_OCR_PROVIDER") !== "" && serverEnv("NIC_OCR_PROVIDER") !== "stub",
      cron: Boolean(serverEnv("CRON_SECRET")),
    },
  }, { headers: { "Cache-Control": "no-store" } });
}
