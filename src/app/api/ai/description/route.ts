import { NextResponse } from "next/server";
import { aiDescriptionSchema } from "@/lib/validation";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { generateDescription } from "@/lib/ai/logic";
import { aiComplete, AI_SYSTEM } from "@/lib/ai/server";
/** Vendor package/profile description generator (template fallback, AI polish if key set). */
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  if (!(await rateLimitAsync(`ai-desc:${clientIp(request)}`, 10, 60_000))) return tooMany();
  const parsed = aiDescriptionSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest();
  const base = generateDescription(parsed.data);
  const ai = await aiComplete(AI_SYSTEM,
    `Rewrite this wedding vendor description professionally in 3 sentences, keep facts only: ${base}`, 250);
  return NextResponse.json({ description: ai ?? base, source: ai ? "ai" : "template" });
}
