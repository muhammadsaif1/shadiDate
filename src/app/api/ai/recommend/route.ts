import { NextResponse } from "next/server";
import { z } from "zod";
import { assertSameOrigin, clientIp, readJson, badRequest, tooMany } from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { recommendVendors } from "@/lib/ai/logic";
import { listVendors } from "@/lib/vendors-repo";
const schema = z.object({
  city: z.string().max(60).optional(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  budgetPkr: z.number().int().min(0).max(100_000_000).optional(),
  guests: z.number().int().min(1).max(10000).optional(),
  categories: z.array(z.string().max(60)).max(6).optional(),
});
export async function POST(request: Request) {
  const o = assertSameOrigin(request); if (o) return o;
  if (!(await rateLimitAsync(`ai-recommend:${clientIp(request)}`, 20, 60_000))) return tooMany();
  const parsed = schema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest();
  const { vendors } = await listVendors();
  const results = recommendVendors(vendors, parsed.data)
    .map(({ vendor, score, reasons }) => ({ slug: vendor.slug, name: vendor.businessName,
      category: vendor.category, city: vendor.city, pricePkr: vendor.startingPricePkr, score, reasons }));
  return NextResponse.json({ results });
}
