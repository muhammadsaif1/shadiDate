import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { serverEnv } from "./env";
import {
  formatIban, maskAccountNumber, maskIban, normalizeAccountNumber,
  normalizeIban, validateAccountNumber, validatePkIban,
} from "./bank-logic.mjs";

/**
 * Server-only bank-account encryption (Phase 6).
 *
 * AES-256-GCM, same pattern as cnic-crypto.ts: ciphertext is
 * "iv.tag.data" base64. Key: BANK_ENCRYPTION_KEY (base64, 32 bytes).
 * If BANK_ENCRYPTION_KEY is unset we fall back to CNIC_ENCRYPTION_KEY so
 * the feature works with the key Muhammad already configured — set a
 * dedicated BANK_ENCRYPTION_KEY before launch so the two data classes can
 * be rotated independently. WARNING: once accounts are stored under one
 * key, changing/removing that key makes them undecryptable; re-enter the
 * accounts after any key change. Keys live in server env only, never in
 * git/chat, and plaintext account numbers/IBANs are never logged.
 */
function bankKey(): Buffer {
  const keyB64 = serverEnv("BANK_ENCRYPTION_KEY")
    || serverEnv("CNIC_ENCRYPTION_KEY");
  if (!keyB64)
    throw new Error("BANK_ENCRYPTION_KEY (or CNIC_ENCRYPTION_KEY) not configured");
  const key = Buffer.from(keyB64, "base64");
  if (key.length !== 32)
    throw new Error("BANK_ENCRYPTION_KEY must decode to 32 bytes");
  return key;
}

export function encryptBankValue(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", bankKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"),
    enc.toString("base64")].join(".");
}

/** Returns null (never throws) on missing/corrupt ciphertext or key. */
export function decryptBankValue(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  try {
    const [ivB64, tagB64, dataB64] = ciphertext.split(".");
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = createDecipheriv("aes-256-gcm", bankKey(),
      Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")), decipher.final(),
    ]).toString("utf8");
  } catch { return null; }
}

export interface BankAccountInput {
  bankName: string;
  holderName: string;
  iban?: string;
  accountNumber?: string;
}

export interface EncryptedBankFields {
  bank_name: string;
  holder_name: string;
  account_number_encrypted: string | null;
  iban_encrypted: string | null;
  account_masked: string | null;
  iban_masked: string | null;
  last4: string | null;
}

/**
 * Validate + encrypt a bank account for storage. A valid PK IBAN
 * (mod-97 checksum) is required — it is what payers transfer to; a plain
 * account number is optional extra detail. Throws Error with a stable
 * code message ("invalid_iban:checksum" etc.) for the API to translate.
 */
export function encryptBankAccount(input: BankAccountInput): EncryptedBankFields {
  const ibanCheck = validatePkIban(input.iban ?? "");
  if (!ibanCheck.ok) throw new Error(`invalid_iban:${ibanCheck.reason}`);
  const iban = ibanCheck.iban as string;
  let account: string | null = null;
  if (input.accountNumber?.trim()) {
    const acctCheck = validateAccountNumber(input.accountNumber);
    if (!acctCheck.ok) throw new Error(`invalid_account:${acctCheck.reason}`);
    account = acctCheck.value as string;
  }
  return {
    bank_name: input.bankName.trim(),
    holder_name: input.holderName.trim(),
    account_number_encrypted: account ? encryptBankValue(account) : null,
    iban_encrypted: encryptBankValue(iban),
    account_masked: account ? maskAccountNumber(account) : null,
    iban_masked: maskIban(iban),
    last4: (account ?? iban).slice(-4),
  };
}

export interface BankAccountRow {
  id: string;
  bank_name: string;
  holder_name: string;
  account_number_encrypted?: string | null;
  iban_encrypted?: string | null;
  account_masked: string | null;
  iban_masked: string | null;
  last4: string | null;
  is_default: boolean;
  is_active: boolean;
  [key: string]: unknown;
}

/** Masked list shape — safe for owner/admin lists, never contains secrets. */
export function maskedBankAccount(row: BankAccountRow) {
  return {
    id: row.id,
    bankName: row.bank_name,
    holderName: row.holder_name,
    accountMasked: row.account_masked,
    ibanMasked: row.iban_masked,
    last4: row.last4,
    isDefault: row.is_default,
    isActive: row.is_active,
  };
}

/**
 * Full destination details for ONE authorised payer at payment stage
 * (booking customer / premium vendor). Caller MUST have verified the
 * payer's right to see this account before calling. Returns null when
 * the stored ciphertext cannot be decrypted (key changed/missing).
 */
export function paymentDestination(row: BankAccountRow) {
  const iban = decryptBankValue(row.iban_encrypted);
  const account = decryptBankValue(row.account_number_encrypted);
  if (!iban && !account) return null;
  return {
    accountId: row.id,
    bankName: row.bank_name,
    holderName: row.holder_name,
    iban: iban ? formatIban(iban) : null,
    ibanRaw: iban ? normalizeIban(iban) : null,
    accountNumber: account ? normalizeAccountNumber(account) : null,
  };
}
