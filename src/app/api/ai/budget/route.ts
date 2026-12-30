import { NextResponse } from "next/server";
import { aiBudgetSchema } from "@/lib/validation";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { planBudget, recommendVendors } from "@/lib/ai/logic";
import { aiComplete, AI_SYSTEM } from "@/lib/ai/server";
import { listVendors } from "@/lib/vendors-repo";
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  if (!(await rateLimitAsync(`ai-budget:${clientIp(request)}`, 10, 60_000))) return tooMany();
  const parsed = aiBudgetSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Enter a valid budget, guests and city");
  const input = parsed.data;
  const plan = planBudget(input);
  const { vendors } = await listVendors();
  const recommendations = recommendVendors(vendors,
    { city: input.city, date: input.date, budgetPkr: Math.round(input.totalPkr * 0.4), guests: input.guests })
    .map(({ vendor, reasons }) => ({ slug: vendor.slug, name: vendor.businessName,
      category: vendor.category, pricePkr: vendor.startingPricePkr, reasons }));
  const aiNote = await aiComplete(AI_SYSTEM,
    `Give 2 short money-saving tips for a wedding in ${input.city}, budget Rs ${input.totalPkr}, ${input.guests} guests, events: ${input.events.join(", ")}. No prices invented.`, 200);
  return NextResponse.json({ ...plan, aiNote: aiNote ?? undefined, recommendations });
}
