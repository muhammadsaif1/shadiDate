import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertSameOrigin, readJson, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getAdminUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { encryptBankAccount, maskedBankAccount, type BankAccountRow } from "@/lib/bank";
import { dbErrorResponse } from "../../payments/_server";

/**
 * Admin: platform payment accounts (where vendors pay for premium).
 * Masked in every response; full IBAN revealed only to the paying vendor
 * at payment stage via /api/payments. Stored AES-256-GCM encrypted.
 */
const COLUMNS = "id,label,bank_name,holder_name,account_masked,iban_masked,last4,instructions,is_default,is_active,created_at";

const createSchema = z.object({
  action: z.literal("create"),
  label: z.string().trim().min(2).max(80),
  bankName: z.string().trim().min(2).max(80),
  holderName: z.string().trim().min(2).max(120),
  iban: z.string().trim().min(15).max(40),
  accountNumber: z.string().trim().max(40).optional().default(""),
  instructions: z.string().trim().max(500).optional().default(""),
  isDefault: z.boolean().optional().default(false),
});
const updateSchema = z.object({
  action: z.literal("update"),
  id: z.string().uuid(),
  label: z.string().trim().min(2).max(80).optional(),
  bankName: z.string().trim().min(2).max(80).optional(),
  holderName: z.string().trim().min(2).max(120).optional(),
  iban: z.string().trim().max(40).optional().default(""),
  accountNumber: z.string().trim().max(40).optional(),
  instructions: z.string().trim().max(500).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
const deleteSchema = z.object({
  action: z.literal("delete"), id: z.string().uuid(),
});
const bodySchema = z.discriminatedUnion("action",
  [createSchema, updateSchema, deleteSchema]);

function shape(row: Record<string, unknown>) {
  return {
    ...maskedBankAccount(row as BankAccountRow),
    label: row.label, instructions: row.instructions ?? null,
  };
}

function encryptOrError(input: { bankName: string; holderName: string;
  iban: string; accountNumber?: string }) {
  try { return { fields: encryptBankAccount(input) }; }
  catch (e) {
    const code = e instanceof Error ? e.message : "";
    if (code.startsWith("invalid_iban"))
      return { error: NextResponse.json({ error: "That IBAN is not valid — check the 24 characters and checksum.", code: "invalid_iban" }, { status: 400 }) };
    if (code.startsWith("invalid_account"))
      return { error: NextResponse.json({ error: "That account number does not look right.", code: "invalid_account" }, { status: 400 }) };
    return { error: NextResponse.json({ error: "Payment setup is not finished yet — encryption key missing on server.", code: "encryption_not_configured" }, { status: 503 }) };
  }
}

export async function GET() {
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const { data, error } = await admin.from("platform_payment_accounts")
      .select(COLUMNS)
      .order("is_default", { ascending: false }).order("created_at");
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    if (error) return serverError();
    return NextResponse.json({ accounts: (data ?? []).map(shape) });
  } catch { return serverError(); }
}

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const adminUser = await getAdminUser();
  if (!adminUser) return unauthorized();
  if (!(await rateLimitAsync(`admin-pay-accounts:${adminUser.id}`, 30, 60_000)))
    return tooMany();
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return badRequest("Check platform account details");
  const input = parsed.data;
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();

    if (input.action === "delete") {
      const { data, error } = await admin.from("platform_payment_accounts")
        .delete().eq("id", input.id).select("id");
      const migration = dbErrorResponse(error);
      if (migration) return migration;
      if (error) return serverError();
      if (!data?.length) return badRequest("Account not found");
      await audit(adminUser.id, "platform_account.delete",
        "platform_payment_account", input.id, {});
      return NextResponse.json({ ok: true });
    }

    if (input.action === "create") {
      const enc = encryptOrError(input);
      if ("error" in enc) return enc.error;
      const { data: existing, error: existError } = await admin
        .from("platform_payment_accounts").select("id")
        .eq("is_active", true).limit(1);
      const migration = dbErrorResponse(existError);
      if (migration) return migration;
      const makeDefault = input.isDefault || !(existing?.length);
      if (makeDefault)
        await admin.from("platform_payment_accounts")
          .update({ is_default: false }).eq("is_default", true);
      const { data, error } = await admin.from("platform_payment_accounts")
        .insert({ label: input.label, ...enc.fields,
          instructions: input.instructions || null,
          is_default: makeDefault, is_active: true, created_by: adminUser.id })
        .select(COLUMNS).single();
      const mig2 = dbErrorResponse(error);
      if (mig2) return mig2;
      if (error || !data) return serverError();
      await audit(adminUser.id, "platform_account.create",
        "platform_payment_account", data.id, { last4: enc.fields.last4 });
      return NextResponse.json({ ok: true, account: shape(data) });
    }

    // update
    const { data: current, error: curError } = await admin
      .from("platform_payment_accounts").select(COLUMNS)
      .eq("id", input.id).maybeSingle();
    const migration = dbErrorResponse(curError);
    if (migration) return migration;
    if (!current) return badRequest("Account not found");
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.label) update.label = input.label;
    if (input.bankName) update.bank_name = input.bankName;
    if (input.holderName) update.holder_name = input.holderName;
    if (input.instructions !== undefined)
      update.instructions = input.instructions || null;
    if (input.iban) {
      const enc = encryptOrError({
        bankName: input.bankName ?? current.bank_name,
        holderName: input.holderName ?? current.holder_name,
        iban: input.iban, accountNumber: input.accountNumber ?? "",
      });
      if ("error" in enc) return enc.error;
      Object.assign(update, enc.fields);
    }
    if (input.isActive !== undefined) update.is_active = input.isActive;
    if (input.isDefault) {
      await admin.from("platform_payment_accounts")
        .update({ is_default: false }).eq("is_default", true).neq("id", input.id);
      update.is_default = true;
      update.is_active = true;
    } else if (input.isDefault === false) update.is_default = false;
    if (input.isActive === false) update.is_default = false;
    const { data, error } = await admin.from("platform_payment_accounts")
      .update(update).eq("id", input.id).select(COLUMNS).single();
    const mig2 = dbErrorResponse(error);
    if (mig2) return mig2;
    if (error || !data) return serverError();
    await audit(adminUser.id, "platform_account.update",
      "platform_payment_account", input.id, { last4: data.last4 });
    return NextResponse.json({ ok: true, account: shape(data) });
  } catch { return serverError(); }
}
