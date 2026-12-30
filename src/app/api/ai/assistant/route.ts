import { NextResponse } from "next/server";
import { aiAssistantSchema } from "@/lib/validation";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { assistantAnswer } from "@/lib/ai/logic";
import { aiComplete, AI_SYSTEM } from "@/lib/ai/server";
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  if (!(await rateLimitAsync(`ai-assistant:${clientIp(request)}`, 20, 60_000))) return tooMany();
  const parsed = aiAssistantSchema.safeParse(await readJson(request, 4096));
  if (!parsed.success) return badRequest();
  const fallback = assistantAnswer(parsed.data.message);
  const ai = await aiComplete(AI_SYSTEM, parsed.data.message, 300);
  return NextResponse.json({ answer: ai ?? fallback.answer, lang: fallback.lang, source: ai ? "ai" : "rules" });
}
