import { NextResponse } from "next/server";
import { listVendors } from "@/lib/vendors-repo";
/** Public vendor list. Contact fields are stripped (anti-bypass). */
export async function GET() {
  const { vendors, live } = await listVendors();
  const safe = vendors.map(({ contactPhone, whatsapp, ...v }) => v);
  return NextResponse.json({ vendors: safe, live },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}
