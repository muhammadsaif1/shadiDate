import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { vendorContext, getOwnedVendor } from "@/lib/vendor-auth";
import { auditLog as audit } from "@/lib/audit";
import { encryptBankAccount, maskedBankAccount, type BankAccountRow } from "@/lib/bank";
import { dbErrorResponse } from "../payments/_server";

/**
 * Vendor bank accounts (Phase 6). Owner-only, masked in every response;
 * full IBAN is revealed only by /api/payments to a booking customer at
 * payment stage. Account numbers stored AES-256-GCM encrypted.
 */
const createSchema = z.object({
  vendorId: z.string().uuid(),
  bankName: z.string().trim().min(2).max(80),
  holderName: z.string().trim().min(2).max(120),
  iban: z.string().trim().min(15).max(40),
  accountNumber: z.string().trim().max(40).optional().default(""),
  isDefault: z.boolean().optional().default(false),
});

const COLUMNS = "id,vendor_id,bank_name,holder_name,account_masked,iban_masked,last4,is_default,is_active,created_at";

export async function GET() {
  const ctx = await vendorContext();
  if ("error" in ctx) return NextResponse.json({ error: ctx.error }, { status: ctx.status });
  const { user, admin } = ctx;
  const { data: vendors } = await admin.from("vendors")
    .select("id,business_name,status").eq("owner_id", user.id).order("business_name");
  const { data, error } = await admin.from("vendor_bank_accounts")
    .select(COLUMNS).eq("owner_id", user.id)
    .order("is_default", { ascending: false }).order("created_at");
  const migration = dbErrorResponse(error);
  if (migration) return migration;
  if (error) return serverError();
  return NextResponse.json({
    vendors: vendors ?? [],
    accounts: (data ?? []).map((row) => ({
      ...maskedBankAccount(row as BankAccountRow),
      vendorId: (row as { vendor_id: string }).vendor_id,
    })),
  });
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const ctx = await vendorContext();
  if ("error" in ctx) return unauthorized();
  const { user, admin } = ctx;
  if (!(await rateLimitAsync(`bank-accounts:${user.id}`, 20, 60_000))) return tooMany();
  const parsed = createSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check bank account details");
  const input = parsed.data;
  try {
    const vendor = await getOwnedVendor(admin, user.id, input.vendorId);
    if (!vendor) return badRequest("Vendor not found");
    let fields;
    try {
      fields = encryptBankAccount(input);
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      if (code.startsWith("invalid_iban"))
        return NextResponse.json({ error: "That IBAN is not valid — check the 24 characters and checksum.", code: "invalid_iban" }, { status: 400 });
      if (code.startsWith("invalid_account"))
        return NextResponse.json({ error: "That account number does not look right.", code: "invalid_account" }, { status: 400 });
      return NextResponse.json({ error: "Payment setup is not finished yet — encryption key missing on server.", code: "encryption_not_configured" }, { status: 503 });
    }
    // First account for a vendor becomes default automatically.
    const { data: existing, error: existError } = await admin
      .from("vendor_bank_accounts").select("id")
      .eq("vendor_id", input.vendorId).eq("is_active", true).limit(1);
    const migration = dbErrorResponse(existError);
    if (migration) return migration;
    const makeDefault = input.isDefault || !(existing?.length);
    if (makeDefault) {
      await admin.from("vendor_bank_accounts").update({ is_default: false })
        .eq("vendor_id", input.vendorId).eq("is_default", true);
    }
    const { data, error } = await admin.from("vendor_bank_accounts").insert({
      vendor_id: input.vendorId, owner_id: user.id, ...fields,
      is_default: makeDefault, is_active: true,
    }).select(COLUMNS).single();
    const mig2 = dbErrorResponse(error);
    if (mig2) return mig2;
    if (error || !data) return serverError();
    await audit(user.id, "vendor_bank_account.create", "vendor_bank_account",
      data.id, { vendorId: input.vendorId, last4: fields.last4 });
    return NextResponse.json({ ok: true, account: {
      ...maskedBankAccount(data as BankAccountRow), vendorId: input.vendorId } });
  } catch { return serverError(); }
}
