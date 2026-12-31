import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import {
  assertSameOrigin, badRequest, unauthorized, tooMany, serverError,
} from "@/lib/security";
import { rateLimitAsync } from "@/lib/rate-limit";
import { getSessionUser } from "@/lib/auth-guards";
import { auditLog as audit } from "@/lib/audit";
import { paymentDestination, type BankAccountRow } from "@/lib/bank";
import {
  amountMatches, normalizeTxnReference, paymentExpiresAt,
  pickDestinationAccount, validateTxnReference,
} from "@/lib/bank-logic.mjs";
import { sniffImageType } from "@/lib/chat-logic.mjs";
import {
  adminClient, dbErrorResponse, SUBMISSION_COLUMNS, type Admin,
} from "./_server";

/**
 * Phase 6 manual payment submission.
 *
 * GET  ?bookingId=… | ?premiumRequestId=… — payment-stage destination:
 *      the vendor's chosen/default bank account is revealed ONLY to that
 *      booking's customer (booking token) or the platform account ONLY to
 *      the vendor who owns the premium request. Amount is server-derived.
 * POST multipart — submit transaction reference (required) + optional
 *      screenshot (private bucket payment-temp, deleted on decision).
 *      Status stays pending until an admin manually verifies.
 */
const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const ACCOUNT_COLUMNS = "id,bank_name,holder_name,account_number_encrypted,iban_encrypted,account_masked,iban_masked,last4,is_default,is_active";

interface PaymentContext {
  kind: "booking" | "premium";
  amountPkr: number;
  vendorName: string | null;
  payeeVendorId: string | null;
  accounts: BankAccountRow[];
  accountKind: "vendor" | "platform";
  instructions: string | null;
  alreadyVerified: boolean;
}

async function loadContext(admin: Admin, userId: string,
  bookingId: string | null, premiumRequestId: string | null,
): Promise<{ ctx: PaymentContext } | { error: NextResponse }> {
  if (bookingId) {
    const { data: booking, error } = await admin.from("bookings")
      .select("id,booking_code,customer_id,vendor_id,token_pkr,status,vendors(business_name,owner_id)")
      .eq("id", bookingId).maybeSingle();
    if (error) return { error: serverError() };
    if (!booking || booking.customer_id !== userId)
      return { error: NextResponse.json({ error: "Booking not found" }, { status: 404 }) };
    const vendor = booking.vendors as unknown as
      { business_name: string; owner_id: string } | null;
    if (vendor?.owner_id === userId)
      return { error: NextResponse.json(
        { error: "This is your own vendor listing, so you cannot book it yourself.",
          code: "self_booking" }, { status: 403 }) };
    const { data: accounts, error: acctError } = await admin
      .from("vendor_bank_accounts").select(ACCOUNT_COLUMNS)
      .eq("vendor_id", booking.vendor_id).eq("is_active", true)
      .order("is_default", { ascending: false }).order("created_at");
    const migration = dbErrorResponse(acctError);
    if (migration) return { error: migration };
    if (acctError) return { error: serverError() };
    return { ctx: {
      kind: "booking", amountPkr: booking.token_pkr,
      vendorName: vendor?.business_name ?? null,
      payeeVendorId: booking.vendor_id,
      accounts: (accounts ?? []) as BankAccountRow[],
      accountKind: "vendor", instructions: null,
      alreadyVerified: ["token_paid", "confirmed", "completed"].includes(booking.status),
    } };
  }
  const { data: req, error } = await admin.from("premium_requests")
    .select("id,vendor_id,owner_id,plan_code,amount_pkr,status,vendors(business_name)")
    .eq("id", premiumRequestId as string).maybeSingle();
  const migration = dbErrorResponse(error);
  if (migration) return { error: migration };
  if (error) return { error: serverError() };
  if (!req || req.owner_id !== userId)
    return { error: NextResponse.json({ error: "Plan request not found" }, { status: 404 }) };
  if (req.status !== "pending")
    return { error: badRequest(`This plan request is ${req.status}`) };
  const { data: accounts, error: acctError } = await admin
    .from("platform_payment_accounts")
    .select(`${ACCOUNT_COLUMNS},instructions`)
    .eq("is_active", true)
    .order("is_default", { ascending: false }).order("created_at");
  const mig2 = dbErrorResponse(acctError);
  if (mig2) return { error: mig2 };
  if (acctError) return { error: serverError() };
  const chosen = pickDestinationAccount(accounts ?? []) as
    (BankAccountRow & { instructions?: string | null }) | null;
  const vendor = req.vendors as unknown as { business_name: string } | null;
  return { ctx: {
    kind: "premium", amountPkr: req.amount_pkr,
    vendorName: vendor?.business_name ?? null,
    payeeVendorId: null,
    accounts: (accounts ?? []) as BankAccountRow[],
    accountKind: "platform",
    instructions: chosen?.instructions ?? null,
    alreadyVerified: false,
  } };
}

function destinationPayload(ctx: PaymentContext, accountId?: string | null) {
  const chosen = (accountId
    ? ctx.accounts.find((a) => a.id === accountId)
    : null) ?? pickDestinationAccount(ctx.accounts);
  return {
    kind: ctx.kind,
    amountPkr: ctx.amountPkr,
    vendorName: ctx.vendorName,
    alreadyVerified: ctx.alreadyVerified,
    instructions: ctx.instructions,
    // Chooser list is masked; only the chosen account is revealed in full.
    accountOptions: ctx.accounts.map((a) => ({
      id: a.id, bankName: a.bank_name, holderName: a.holder_name,
      ibanMasked: a.iban_masked, isDefault: a.is_default,
    })),
    destination: chosen ? paymentDestination(chosen) : null,
  };
}

export async function GET(request: Request) {
  const user = await getSessionUser().catch(() => null);
  if (!user) return unauthorized();
  if (!(await rateLimitAsync(`payments-get:${user.id}`, 30, 60_000))) return tooMany();
  const url = new URL(request.url);
  const bookingId = url.searchParams.get("bookingId");
  const premiumRequestId = url.searchParams.get("premiumRequestId");
  const accountId = url.searchParams.get("accountId");
  if (Boolean(bookingId) === Boolean(premiumRequestId))
    return badRequest("Provide bookingId or premiumRequestId");
  if ((bookingId && !z.string().uuid().safeParse(bookingId).success)
    || (premiumRequestId && !z.string().uuid().safeParse(premiumRequestId).success))
    return badRequest("Invalid payment reference");
  try {
    const admin = await adminClient();
    const loaded = await loadContext(admin, user.id, bookingId, premiumRequestId);
    if ("error" in loaded) return loaded.error;
    const { data: submissions, error } = await admin.from("payment_submissions")
      .select("id,status,txn_reference,amount_pkr,method,rejection_reason,created_at,reviewed_at")
      .eq("payer_id", user.id)
      .eq(bookingId ? "booking_id" : "premium_request_id",
        (bookingId ?? premiumRequestId) as string)
      .order("created_at", { ascending: false }).limit(10);
    const migration = dbErrorResponse(error);
    if (migration) return migration;
    return NextResponse.json({
      ...destinationPayload(loaded.ctx, accountId),
      submissions: submissions ?? [],
    });
  } catch { return serverError(); }
}

const submitSchema = z.object({
  bookingId: z.string().uuid().optional(),
  premiumRequestId: z.string().uuid().optional(),
  accountId: z.string().uuid().optional(),
  method: z.enum(["bank", "easypaisa", "jazzcash", "other"]).default("bank"),
  txnReference: z.string().trim().min(3).max(80),
  amountPkr: z.coerce.number().int().positive().optional(),
}).refine((d) => Boolean(d.bookingId) !== Boolean(d.premiumRequestId),
  { message: "bookingId XOR premiumRequestId" });

export async function POST(request: Request) {
  const originError = assertSameOrigin(request); if (originError) return originError;
  const user = await getSessionUser().catch(() => null);
  if (!user) return unauthorized();
  if (!(await rateLimitAsync(`payments-submit:${user.id}`, 10, 60_000))) return tooMany();
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_SCREENSHOT_BYTES + 65_536)
    return badRequest("Screenshot must be 5 MB or smaller");
  let form: FormData;
  try { form = await request.formData(); }
  catch { return badRequest("Invalid submission"); }
  const field = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" && v ? v : undefined;
  };
  const parsed = submitSchema.safeParse({
    bookingId: field("bookingId"),
    premiumRequestId: field("premiumRequestId"),
    accountId: field("accountId"),
    method: field("method") ?? "bank",
    txnReference: field("txnReference") ?? "",
    amountPkr: field("amountPkr"),
  });
  if (!parsed.success) return badRequest("Check payment details — transaction ID is required");
  const input = parsed.data;
  const txn = validateTxnReference(input.txnReference);
  if (!txn.ok) return badRequest("Enter a valid transaction ID from your payment receipt");

  // Optional screenshot: sniff real image type, never trust the filename.
  const file = form.get("screenshot");
  let screenshot: { buffer: Buffer; ext: string; contentType: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_SCREENSHOT_BYTES)
      return badRequest("Screenshot must be 5 MB or smaller");
    const buffer = Buffer.from(await file.arrayBuffer());
    const sniffed = sniffImageType(buffer) as
      { ext: string; contentType: string } | null;
    if (!sniffed) return badRequest("Screenshot must be a JPG, PNG or WebP image");
    screenshot = { buffer, ...sniffed };
  }

  try {
    const admin = await adminClient();
    const loaded = await loadContext(admin, user.id,
      input.bookingId ?? null, input.premiumRequestId ?? null);
    if ("error" in loaded) return loaded.error;
    const ctx = loaded.ctx;
    if (ctx.alreadyVerified) return badRequest("This payment is already verified");
    if (input.amountPkr !== undefined && !amountMatches(input.amountPkr, ctx.amountPkr))
      return NextResponse.json({
        error: "The amount does not match the amount due.",
        code: "amount_mismatch", amountPkr: ctx.amountPkr }, { status: 400 });
    const chosen = (input.accountId
      ? ctx.accounts.find((a) => a.id === input.accountId)
      : null) ?? pickDestinationAccount(ctx.accounts);
    if (input.accountId && !chosen) return badRequest("That payment account is not available");
    if (!chosen)
      return NextResponse.json({
        error: "Payment account details are not available yet — please do not pay anyone yet.",
        code: "no_destination" }, { status: 409 });

    const normalized = normalizeTxnReference(txn.value);
    const { data: duplicate } = await admin.from("payment_submissions")
      .select("id").eq("txn_reference_normalized", normalized)
      .in("status", ["pending", "verified"]).limit(1);
    if (duplicate?.length)
      return NextResponse.json({
        error: "This transaction reference has already been submitted.",
        code: "duplicate_txn" }, { status: 409 });

    const submissionId = randomUUID();
    let screenshotPath: string | null = null;
    if (screenshot) {
      screenshotPath = `${user.id}/${submissionId}.${screenshot.ext}`;
      const { error: uploadError } = await admin.storage.from("payment-temp")
        .upload(screenshotPath, screenshot.buffer,
          { contentType: screenshot.contentType, upsert: false });
      if (uploadError) {
        const migration = dbErrorResponse(uploadError);
        if (migration) return migration;
        return serverError();
      }
    }
    const now = new Date().toISOString();
    const { data, error } = await admin.from("payment_submissions").insert({
      id: submissionId,
      booking_id: input.bookingId ?? null,
      premium_request_id: input.premiumRequestId ?? null,
      payer_id: user.id,
      payee_vendor_id: ctx.payeeVendorId,
      vendor_bank_account_id: ctx.accountKind === "vendor" ? chosen.id : null,
      platform_payment_account_id: ctx.accountKind === "platform" ? chosen.id : null,
      method: input.method,
      txn_reference: txn.value,
      txn_reference_normalized: normalized,
      amount_pkr: ctx.amountPkr,
      status: "pending",
      screenshot_path: screenshotPath,
      screenshot_expires_at: screenshotPath ? paymentExpiresAt(now) : null,
      expires_at: paymentExpiresAt(now),
    }).select(SUBMISSION_COLUMNS).single();
    if (error || !data) {
      // Never leave an orphaned screenshot behind a failed submission.
      if (screenshotPath)
        await admin.storage.from("payment-temp").remove([screenshotPath]);
      const migration = dbErrorResponse(error);
      if (migration) return migration;
      if (String(error?.code) === "23505")
        return NextResponse.json({
          error: "A payment for this is already pending verification, or this transaction reference was already used.",
          code: "duplicate_txn" }, { status: 409 });
      return serverError();
    }
    await audit(user.id, "payment_submission.create", "payment_submission",
      submissionId, { kind: ctx.kind, amountPkr: ctx.amountPkr,
        method: input.method, hasScreenshot: Boolean(screenshotPath) });
    return NextResponse.json({ ok: true, status: "pending", submission: {
      id: data.id, status: data.status, amountPkr: data.amount_pkr,
      txnReference: data.txn_reference, createdAt: data.created_at } });
  } catch { return serverError(); }
}
