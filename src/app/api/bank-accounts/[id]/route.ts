import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { vendorContext } from "@/lib/vendor-auth";
import { auditLog as audit } from "@/lib/audit";
import { encryptBankAccount, maskedBankAccount, type BankAccountRow } from "@/lib/bank";
import { dbErrorResponse } from "../../payments/_server";

/** Edit / set-default / activate-deactivate / delete own bank account. */
const patchSchema = z.object({
  bankName: z.string().trim().min(2).max(80).optional(),
  holderName: z.string().trim().min(2).max(120).optional(),
  // Blank/omitted IBAN = keep existing encrypted value (never echoed back).
  iban: z.string().trim().max(40).optional().default(""),
  accountNumber: z.string().trim().max(40).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

const COLUMNS = "id,vendor_id,bank_name,holder_name,account_masked,iban_masked,last4,is_default,is_active,created_at";

async function ownAccount(admin: Awaited<ReturnType<typeof import("../../payments/_server").adminClient>>,
  userId: string, id: string) {
  const { data, error } = await admin.from("vendor_bank_accounts")
    .select(COLUMNS).eq("id", id).eq("owner_id", userId).maybeSingle();
  return { account: data, error };
}

export async function PATCH(request: Request,
  { params }: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const ctx = await vendorContext();
  if ("error" in ctx) return unauthorized();
  const { user, admin } = ctx;
  if (!(await rateLimitAsync(`bank-accounts:${user.id}`, 20, 60_000))) return tooMany();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Account not found");
  const parsed = patchSchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check bank account details");
  const input = parsed.data;
  try {
    const { account, error } = await ownAccount(admin, user.id, id);
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (!account) return badRequest("Account not found");
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.bankName) update.bank_name = input.bankName;
    if (input.holderName) update.holder_name = input.holderName;
    if (input.iban) {
      try {
        const fields = encryptBankAccount({
          bankName: input.bankName ?? account.bank_name,
          holderName: input.holderName ?? account.holder_name,
          iban: input.iban, accountNumber: input.accountNumber ?? "",
        });
        Object.assign(update, fields);
      } catch (e) {
        const code = e instanceof Error ? e.message : "";
        if (code.startsWith("invalid_iban"))
          return NextResponse.json({ error: "That IBAN is not valid — check the 24 characters and checksum.", code: "invalid_iban" }, { status: 400 });
        if (code.startsWith("invalid_account"))
          return NextResponse.json({ error: "That account number does not look right.", code: "invalid_account" }, { status: 400 });
        return NextResponse.json({ error: "Payment setup is not finished yet — encryption key missing on server.", code: "encryption_not_configured" }, { status: 503 });
      }
    }
    if (input.isActive !== undefined) update.is_active = input.isActive;
    if (input.isDefault) {
      // One default per vendor: clear others first (unique partial index).
      await admin.from("vendor_bank_accounts").update({ is_default: false })
        .eq("vendor_id", account.vendor_id).eq("is_default", true).neq("id", id);
      update.is_default = true;
      update.is_active = true;
    } else if (input.isDefault === false) {
      update.is_default = false;
    }
    if (input.isActive === false) update.is_default = false;
    const { data, error: updError } = await admin.from("vendor_bank_accounts")
      .update(update).eq("id", id).eq("owner_id", user.id)
      .select(COLUMNS).single();
    const mig2 = dbErrorResponse(updError);
    if (mig2) return mig2;
    if (updError || !data) return serverError();
    await audit(user.id, "vendor_bank_account.update", "vendor_bank_account", id,
      { vendorId: account.vendor_id, last4: data.last4 });
    return NextResponse.json({ ok: true, account: {
      ...maskedBankAccount(data as BankAccountRow), vendorId: data.vendor_id } });
  } catch { return serverError(); }
}

export async function DELETE(request: Request,
  { params }: { params: Promise<{ id: string }> }) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const ctx = await vendorContext();
  if ("error" in ctx) return unauthorized();
  const { user, admin } = ctx;
  if (!(await rateLimitAsync(`bank-accounts:${user.id}`, 20, 60_000))) return tooMany();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return badRequest("Account not found");
  try {
    // Past submissions keep history; their FK is ON DELETE SET NULL.
    const { data, error } = await admin.from("vendor_bank_accounts")
      .delete().eq("id", id).eq("owner_id", user.id).select("id,vendor_id");
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (error) return serverError();
    if (!data?.length) return badRequest("Account not found");
    await audit(user.id, "vendor_bank_account.delete", "vendor_bank_account", id,
      { vendorId: data[0].vendor_id });
    return NextResponse.json({ ok: true });
  } catch { return serverError(); }
}
